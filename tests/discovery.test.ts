import { test, expect } from "vitest";
import { classify, pick, excerpts } from "@/lib/discover";
import { GitHubClient } from "@/lib/github/client";
import { GemmaClient } from "@/lib/ai/gemma";
import { AnalysisService } from "@/lib/ai/analysis";
import { validateFilePath } from "@/lib/validation";
const client = new GitHubClient({}, async () =>
  Response.json([{ number: 1, pull_request: {} }, { number: 2 }]),
);
test("drops pull requests", async () =>
  expect(await client.getIssues("org", "project")).toEqual([{ number: 2 }]));
test("rate limit", async () =>
  expect(
    new GitHubClient(
      {},
      async () => new Response("", { status: 429 }),
    ).getRepository("org", "project"),
  ).rejects.toMatchObject({ status: 429 }));
test.each(["../secret", "%2e%2e/config", "a/../b"])("rejects %s", (p) =>
  expect(() => validateFilePath(p)).toThrow(),
);
test("recommends recent unassigned beginner issue only", () => {
  const item = {
    number: 1,
    title: "fix src/a.ts",
    labels: ["good first issue"],
    updated_at: new Date().toISOString(),
  };
  const c = (extra: object) =>
    classify({ ...item, ...extra }, "Go", new Set(["src/a.ts"]));
  expect(
    pick([
      c({ assignees: [{}] }),
      c({ updated_at: "2020-01-01" }),
      c({ labels: [] }),
    ]),
  ).toBeUndefined();
  expect(pick([c({})])?.mentions[0].exists).toBe(true);
});
test("links test line", () =>
  expect(excerpts("title\npytest")[0].rows[0].n).toBe(2));
test("provider outage returns fallback plan", async () => {
  const service = new AnalysisService(
    new GitHubClient({}, async () =>
      Response.json({ default_branch: "main", tree: [] }),
    ),
    new GemmaClient(
      { GEMMA_API_KEY: "test" },
      async () => new Response("", { status: 503 }),
    ),
  );
  expect(
    (
      await service.generateContributionPlan({
        owner: "org",
        repo: "project",
        issueNumber: 7,
        title: "Fix docs",
        body: "Update documentation",
        labels: [],
        issueState: "open",
        issueUrl: "https://github.com/org/project/issues/7",
      })
    ).planSource,
  ).toBe("fallback");
});
