import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { GET as getContributions } from "@/app/api/contributions/[owner]/[repo]/route";
import { POST as postContributionPlan } from "@/app/api/contributions/plan/route";
import {
  extractCandidatePaths,
  extractExternalReferences,
  validateCandidatesAgainstTree,
} from "@/lib/contributions/analyzer";

describe("Contribution Discovery, Tree Validation & Planning", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("Regression: Flask #6146 puts Cloudflare URL in References and never in Target Files, without inventing a file path", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/repos/pallets/flask/issues")) {
        return new Response(
          JSON.stringify([
            {
              number: 6146,
              state: "open",
              title: "Add Cloudflare to Flask Hosting Platforms docs?",
              body: "Cloudflare workers supports deploying Flask applications. We have the following short guide for deploying Flask workers:\nhttps://developers.cloudflare.com/workers/languages/python/packages/flask/\n\nCould we add a link to this page to the \"Hosting Platforms\" section of the docs?",
              html_url: "https://github.com/pallets/flask/issues/6146",
              labels: [],
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/repos/pallets/flask")) {
        return new Response(JSON.stringify({ default_branch: "main" }), {
          status: 200,
        });
      }
      if (url.includes("/git/trees/main")) {
        return new Response(
          JSON.stringify({
            truncated: false,
            tree: [
              { path: "README.md", type: "blob", size: 500 },
              { path: "docs/deploying/index.rst", type: "blob", size: 800 },
              { path: "docs/index.rst", type: "blob", size: 400 },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/contents/")) {
        return new Response(
          JSON.stringify({
            size: 10,
            encoding: "base64",
            content: Buffer.from("clean text").toString("base64"),
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await getContributions(
      new Request("http://localhost:3000/api/contributions/pallets/flask"),
      { params: Promise.resolve({ owner: "pallets", repo: "flask" }) }
    );

    expect(res.status).toBe(200);
    const opps = await res.json();
    expect(opps).toHaveLength(1);

    const flask6146 = opps[0];
    expect(flask6146.issueNumber).toBe(6146);
    expect(flask6146.issueState).toBe("open");
    expect(flask6146.githubLabels).toEqual([]);
    expect(flask6146.isGoodFirstIssue).toBe(false);

    // URL must be in references and NEVER in targetFiles
    expect(flask6146.targetFiles).toEqual([]);
    expect(flask6146.references).toEqual([
      {
        label: "developers.cloudflare.com/workers/languages/python/packages/flask/",
        url: "https://developers.cloudflare.com/workers/languages/python/packages/flask/",
      },
    ]);

    // Step 1 must specifically mention Hosting Platforms without inventing a file path
    expect(flask6146.steps[0].instruction).toContain("Hosting Platforms");
    expect(flask6146.steps[0].instruction).not.toContain("docs/deploying/index.rst");
    expect(flask6146.gitCommands.commitCommand).toContain("docs:");
  });

  it("Validates target files against repo tree: confirms unique matches, leaves ambiguous filenames unconfirmed, rejects URLs", () => {
    const body =
      "Check https://developers.cloudflare.com/workers/languages/python/packages/flask/ and also look at index.rst and docs/deploying/index.rst and missing/file.py";
    const { references, textWithoutUrls } = extractExternalReferences(body);

    expect(references).toHaveLength(1);
    expect(references[0].url).toBe(
      "https://developers.cloudflare.com/workers/languages/python/packages/flask/"
    );

    const candidates = extractCandidatePaths(textWithoutUrls);
    expect(candidates).not.toContain("//developers.cloudflare.com");
    expect(candidates).toContain("index.rst");
    expect(candidates).toContain("docs/deploying/index.rst");
    expect(candidates).toContain("missing/file.py");

    const validation = validateCandidatesAgainstTree({
      candidates,
      treeBlobs: ["docs/index.rst", "docs/deploying/index.rst", "src/flask/app.py"],
      treeStatus: "complete",
      owner: "pallets",
      repo: "flask",
      ref: "main",
    });

    // Unique path confirmed and linked to exact analyzed ref
    expect(validation.targetFiles).toEqual([
      {
        path: "docs/deploying/index.rst",
        lines: "Confirmed on 'main'",
        githubUrl: "https://github.com/pallets/flask/blob/main/docs/deploying/index.rst",
        confirmed: true,
      },
    ]);

    // Ambiguous bare filename (`index.rst` matches 2 files) and missing path remain unconfirmed
    expect(validation.unconfirmedPaths).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          candidate: "index.rst",
          reason: "ambiguous",
          matchesCount: 2,
        }),
        expect.objectContaining({
          candidate: "missing/file.py",
          reason: "not_found",
        }),
      ])
    );
  });

  it("Handles tree unavailable / incomplete status without confirming unresolved paths", () => {
    const unavailable = validateCandidatesAgainstTree({
      candidates: ["docs/deploying/index.rst"],
      treeBlobs: [],
      treeStatus: "unavailable",
      owner: "pallets",
      repo: "flask",
      ref: "main",
    });
    expect(unavailable.targetFiles).toEqual([]);
    expect(unavailable.unconfirmedPaths[0].reason).toBe("tree_unavailable");
  });

  it("Two different issues produce meaningfully different first steps and aligned commit prefixes", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/repos/acme/project/issues")) {
        return new Response(
          JSON.stringify([
            {
              number: 12,
              state: "open",
              title: "Update installation guide in docs/setup.md",
              body: "Please update docs/setup.md to clarify Node.js 20+ requirement.",
              html_url: "https://github.com/acme/project/issues/12",
              labels: [{ name: "good first issue" }, { name: "documentation" }],
            },
            {
              number: 13,
              state: "open",
              title: "Bump dependencies PR",
              pull_request: { url: "https://api.github.com/repos/acme/project/pulls/13" },
            },
            {
              number: 14,
              state: "open",
              title: "Fix crash in src/utils.ts when input is null",
              body: "Calling formatName(null) throws TypeError in src/utils.ts.",
              html_url: "https://github.com/acme/project/issues/14",
              labels: [{ name: "bug" }],
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/repos/acme/project")) {
        return new Response(JSON.stringify({ default_branch: "main" }), {
          status: 200,
        });
      }
      if (url.includes("/git/trees/main")) {
        return new Response(
          JSON.stringify({
            truncated: false,
            tree: [
              { path: "docs/setup.md", type: "blob", size: 80 },
              { path: "src/utils.ts", type: "blob", size: 120 },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/contents/src/utils.ts")) {
        const content = [
          "export function formatName(name: string) {",
          "  // TODO: Handle empty and whitespace-only strings gracefully",
          "  return name.trim();",
          "}",
        ].join("\n");
        return new Response(
          JSON.stringify({
            size: content.length,
            encoding: "base64",
            content: Buffer.from(content).toString("base64"),
          }),
          { status: 200 }
        );
      }
      if (url.includes("/contents/docs/setup.md")) {
        return new Response(
          JSON.stringify({
            size: 12,
            encoding: "base64",
            content: Buffer.from("# Setup Guide").toString("base64"),
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await getContributions(
      new Request("http://localhost:3000/api/contributions/acme/project"),
      { params: Promise.resolve({ owner: "acme", repo: "project" }) }
    );

    expect(res.status).toBe(200);
    const opps = await res.json();
    expect(opps).toHaveLength(3);

    const docsIssue = opps.find((o: { id: string }) => o.id === "github-issue-12");
    const bugIssue = opps.find((o: { id: string }) => o.id === "github-issue-14");
    const todoItem = opps.find((o: { id: string }) => o.id === "todo-src-utils.ts-L2");

    expect(docsIssue.isGoodFirstIssue).toBe(true);
    expect(docsIssue.githubLabels).toEqual(["good first issue", "documentation"]);
    expect(docsIssue.targetFiles[0].path).toBe("docs/setup.md");
    expect(docsIssue.targetFiles[0].githubUrl).toBe(
      "https://github.com/acme/project/blob/main/docs/setup.md"
    );
    expect(docsIssue.gitCommands.commitCommand).toContain("docs:");

    expect(bugIssue.isGoodFirstIssue).toBe(false);
    expect(bugIssue.targetFiles[0].path).toBe("src/utils.ts");
    expect(bugIssue.gitCommands.commitCommand).toContain("fix:");

    // Meaningfully different first steps
    expect(docsIssue.steps[0].instruction).not.toBe(bugIssue.steps[0].instruction);
    expect(docsIssue.steps[0].instruction).toContain("docs/setup.md");
    expect(bugIssue.steps[0].instruction).toContain("src/utils.ts");

    expect(todoItem.sourceBadge.label).toBe("Source TODO");
  });

  it("POST /api/contributions/plan validates AI-suggested paths against tree and falls back cleanly on AI failure", async () => {
    process.env.GEMMA_API_KEY = "test-gemma-key";

    // Case A: AI returns both a valid path and a hallucinated path
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/repos/pallets/flask")) {
        return new Response(JSON.stringify({ default_branch: "main" }), {
          status: 200,
        });
      }
      if (url.includes("/git/trees/main")) {
        return new Response(
          JSON.stringify({
            truncated: false,
            tree: [
              { path: "docs/deploying/index.rst", type: "blob", size: 400 },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        whyBeginner: "Focused documentation link update with no code changes.",
                        difficulty: "beginner",
                        taskType: "documentation",
                        suggestedPaths: ["docs/deploying/index.rst", "docs/hallucinated.rst"],
                        steps: [
                          {
                            stepNumber: 1,
                            instruction:
                              "Find the Hosting Platforms section and read surrounding entries to match formatting.",
                          },
                          {
                            stepNumber: 2,
                            instruction:
                              "Add the Cloudflare Flask Workers guide link under Hosting Platforms.",
                          },
                          {
                            stepNumber: 3,
                            instruction:
                              "Build or preview the Sphinx docs locally and verify the link renders cleanly.",
                          },
                        ],
                        commitMessage: "docs: add Cloudflare guide to Hosting Platforms (#6146)",
                        maintainerTip: "Keep the PR scoped to the Hosting Platforms list.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const aiRes = await postContributionPlan(
      new Request("http://localhost:3000/api/contributions/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: "pallets",
          repo: "flask",
          issueNumber: 6146,
          title: "Add Cloudflare to Flask Hosting Platforms docs?",
          body: 'Add https://developers.cloudflare.com/workers/languages/python/packages/flask/ to "Hosting Platforms".',
          labels: [],
          issueState: "open",
          issueUrl: "https://github.com/pallets/flask/issues/6146",
        }),
      })
    );

    expect(aiRes.status).toBe(200);
    const aiPayload = await aiRes.json();
    expect(aiPayload.planSource).toBe("ai");
    expect(aiPayload.opportunity.steps[0].instruction).toContain("Hosting Platforms");
    // Confirmed only the real path; hallucinated path rejected to unconfirmedPaths
    expect(aiPayload.opportunity.targetFiles.map((f: { path: string }) => f.path)).toEqual([
      "docs/deploying/index.rst",
    ]);
    expect(
      aiPayload.opportunity.unconfirmedPaths.some(
        (u: { candidate: string; reason: string }) =>
          u.candidate === "docs/hallucinated.rst" && u.reason === "not_found"
      )
    ).toBe(true);

    // Case B: Gemma returns 500 error -> falls back cleanly while preserving issue
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/repos/pallets/flask")) {
        return new Response(JSON.stringify({ default_branch: "main" }), { status: 200 });
      }
      if (url.includes("/git/trees/main")) {
        return new Response(JSON.stringify({ truncated: false, tree: [] }), { status: 200 });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("upstream failure", { status: 500 });
      }
      return new Response("Not Found", { status: 404 });
    });

    const fallbackRes = await postContributionPlan(
      new Request("http://localhost:3000/api/contributions/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: "pallets",
          repo: "flask",
          issueNumber: 6146,
          title: "Add Cloudflare to Flask Hosting Platforms docs?",
          body: 'Add https://developers.cloudflare.com/workers/languages/python/packages/flask/ to "Hosting Platforms".',
          labels: [],
          issueState: "open",
          issueUrl: "https://github.com/pallets/flask/issues/6146",
        }),
      })
    );

    expect(fallbackRes.status).toBe(200);
    const fbPayload = await fallbackRes.json();
    expect(fbPayload.planSource).toBe("fallback");
    expect(fbPayload.fallbackReason).toContain("Gemma AI is temporarily unavailable");
    expect(fbPayload.opportunity.issueNumber).toBe(6146);
    expect(fbPayload.opportunity.steps[0].instruction).toContain("Hosting Platforms");
  });
});
