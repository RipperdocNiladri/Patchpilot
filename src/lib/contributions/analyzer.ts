import {
  ContributionOpportunity,
  ContributionReference,
  ContributionTargetFile,
  UnconfirmedTargetHint,
} from "@/types";
import { DEMO_OPPORTUNITIES, isDemoRepo } from "@/data/demo-repository";
import {
  GitHubClient,
  GitHubIssueItem,
  GitHubTreeResult,
} from "@/lib/github/client";
import { validateFilePath, validateIdentifier } from "@/lib/validation";

const SCANNABLE_EXTENSIONS = [".py", ".ts", ".tsx", ".js", ".jsx", ".md"];
const SKIP_PATH_TERMS = ["node_modules", "vendor", ".min.", "dist/"];
const BEGINNER_TERMS = [
  "good first issue",
  "beginner",
  "easy",
  "documentation",
  "docs",
  "starter",
  "help wanted",
];
const DOC_TERMS = ["doc", "docs", "documentation", "readme", "typo", "guide", "link", "hosting"];
const TEST_TERMS = ["test", "tests", "coverage", "unit", "pytest", "vitest", "jest"];

const COMMON_FILE_EXTENSIONS =
  "py|rst|md|mdx|ts|tsx|js|jsx|mjs|cjs|json|yaml|yml|toml|cfg|ini|txt|html|css|scss|sh|go|rs|java|c|cpp|h|hpp|rb|php|sql";

export interface ExtractedUrlAndText {
  references: ContributionReference[];
  textWithoutUrls: string;
}

/**
 * Extract HTTP/HTTPS external references and return a sanitized text copy
 * with all URLs (including protocol-relative //host paths) replaced so URL
 * substrings such as `//developers.cloudflare.com` are never misread as file paths.
 */
export function extractExternalReferences(text: string): ExtractedUrlAndText {
  if (!text) {
    return { references: [], textWithoutUrls: "" };
  }

  const references: ContributionReference[] = [];
  const seenUrls = new Set<string>();

  const cleanTrailingPunctuation = (rawUrl: string): string => {
    let u = rawUrl;
    while (/[.,;:!?'"`>\]}]+$/.test(u)) {
      u = u.slice(0, -1);
    }
    // Balance trailing ')' if there's no matching '(' inside URL
    while (u.endsWith(")")) {
      const openCount = (u.match(/\(/g) || []).length;
      const closeCount = (u.match(/\)/g) || []).length;
      if (closeCount > openCount) {
        u = u.slice(0, -1);
      } else {
        break;
      }
    }
    return u;
  };

  let stripped = text.replace(/https?:\/\/[^\s<>"'`]+/gi, (match) => {
    const cleaned = cleanTrailingPunctuation(match);
    if (cleaned && !seenUrls.has(cleaned)) {
      seenUrls.add(cleaned);
      try {
        const parsed = new URL(cleaned);
        const pathPreview =
          parsed.pathname && parsed.pathname !== "/"
            ? parsed.pathname.length > 48
              ? `${parsed.pathname.slice(0, 45)}...`
              : parsed.pathname
            : "";
        references.push({
          label: `${parsed.hostname}${pathPreview}`,
          url: cleaned,
        });
      } catch {
        references.push({
          label: cleaned.slice(0, 60),
          url: cleaned,
        });
      }
    }
    return " ";
  });

  // Also strip protocol-relative URLs (//example.com/...) and bare www. links
  stripped = stripped.replace(/(^|\s)\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s<>"'`]*/g, " ");
  stripped = stripped.replace(/\bwww\.[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s<>"'`]*/gi, " ");

  return { references, textWithoutUrls: stripped };
}

/**
 * Extract candidate file paths from non-URL issue text.
 * Supports explicit relative paths (`docs/deploying/index.rst`) and standalone
 * filenames (`index.rst`, `app.py`) while avoiding domain names or version numbers.
 */
export function extractCandidatePaths(textWithoutUrls: string): string[] {
  if (!textWithoutUrls) return [];

  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushCandidate = (raw: string) => {
    const trimmed = raw
      .trim()
      .replace(/^['"`(]+|['"`),.:;]+$/g, "")
      .replace(/\\/g, "/")
      .replace(/^\.\//, "")
      .replace(/^\/+/, "");
    if (!trimmed || trimmed.length < 3 || trimmed.includes("..")) return;
    // Reject obvious version strings like v1.2 or 3.11
    if (/^v?\d+(\.\d+)+$/i.test(trimmed)) return;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      candidates.push(trimmed);
    }
  };

  // 1. Paths containing a slash and an extension (e.g., docs/deploying/index.rst)
  const slashPathRegex =
    /(?:^|[\s`"'(])([a-zA-Z0-9_.\-]+(?:\/[a-zA-Z0-9_.\-]+)+\.[a-zA-Z0-9]{1,10})(?=$|[\s`"'),.:;!?])/g;
  for (const m of textWithoutUrls.matchAll(slashPathRegex)) {
    if (m[1]) pushCandidate(m[1]);
  }

  // 2. Standalone filenames with common code/docs extensions (e.g., index.rst, tasks.py)
  const bareFileRegex = new RegExp(
    `(?:^|[\\s\`"'(])([a-zA-Z0-9_.\\-]+\\.(?:${COMMON_FILE_EXTENSIONS}))(?=$|[\\s\`"'),.:;!?])`,
    "gi"
  );
  for (const m of textWithoutUrls.matchAll(bareFileRegex)) {
    if (m[1]) pushCandidate(m[1]);
  }

  return candidates;
}

export function buildGitHubBlobUrl(
  owner: string,
  repo: string,
  ref: string,
  filePath: string
): string {
  const encodedPath = filePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodeURIComponent(ref)}/${encodedPath}`;
}

export interface TreeValidationResult {
  targetFiles: ContributionTargetFile[];
  unconfirmedPaths: UnconfirmedTargetHint[];
}

/**
 * Validate candidate file paths against the GitHub repository tree blobs.
 * Only confirms files that uniquely resolve to an existing file on the analyzed ref.
 */
export function validateCandidatesAgainstTree(params: {
  candidates: string[];
  treeBlobs: string[];
  treeStatus: "complete" | "incomplete" | "unavailable";
  owner: string;
  repo: string;
  ref: string;
  lineLabel?: string;
}): TreeValidationResult {
  const {
    candidates,
    treeBlobs,
    treeStatus,
    owner,
    repo,
    ref,
    lineLabel = `Confirmed on '${ref}'`,
  } = params;

  const targetFiles: ContributionTargetFile[] = [];
  const unconfirmedPaths: UnconfirmedTargetHint[] = [];
  const seenConfirmed = new Set<string>();
  const seenUnconfirmed = new Set<string>();

  if (candidates.length === 0) {
    return { targetFiles, unconfirmedPaths };
  }

  if (treeStatus === "unavailable") {
    for (const candidate of candidates) {
      if (seenUnconfirmed.has(candidate)) continue;
      seenUnconfirmed.add(candidate);
      unconfirmedPaths.push({
        candidate,
        reason: "tree_unavailable",
        note: `Repository tree is unavailable; could not verify '${candidate}'.`,
      });
    }
    return { targetFiles, unconfirmedPaths };
  }

  const exactSet = new Set(treeBlobs);
  const lowerMap = new Map<string, string>();
  const basenameMap = new Map<string, string[]>();

  for (const blobPath of treeBlobs) {
    lowerMap.set(blobPath.toLowerCase(), blobPath);
    const base = (blobPath.split("/").pop() || blobPath).toLowerCase();
    const list = basenameMap.get(base) || [];
    list.push(blobPath);
    basenameMap.set(base, list);
  }

  for (const rawCandidate of candidates) {
    let cleanCandidate: string;
    try {
      cleanCandidate = validateFilePath(rawCandidate);
    } catch {
      continue;
    }

    if (cleanCandidate.includes("/")) {
      let matched: string | undefined;
      if (exactSet.has(cleanCandidate)) {
        matched = cleanCandidate;
      } else {
        matched = lowerMap.get(cleanCandidate.toLowerCase());
      }

      if (matched) {
        if (!seenConfirmed.has(matched)) {
          seenConfirmed.add(matched);
          targetFiles.push({
            path: matched,
            lines: lineLabel,
            githubUrl: buildGitHubBlobUrl(owner, repo, ref, matched),
            confirmed: true,
          });
        }
        continue;
      }

      // Check unambiguous suffix match (e.g. "deploying/index.rst" -> "docs/deploying/index.rst")
      const lowerSuffix = `/${cleanCandidate.toLowerCase()}`;
      const suffixMatches = treeBlobs.filter((b) =>
        b.toLowerCase().endsWith(lowerSuffix)
      );

      if (suffixMatches.length === 1 && treeStatus === "complete") {
        const hit = suffixMatches[0];
        if (!seenConfirmed.has(hit)) {
          seenConfirmed.add(hit);
          targetFiles.push({
            path: hit,
            lines: lineLabel,
            githubUrl: buildGitHubBlobUrl(owner, repo, ref, hit),
            confirmed: true,
          });
        }
      } else if (suffixMatches.length > 1) {
        if (!seenUnconfirmed.has(cleanCandidate)) {
          seenUnconfirmed.add(cleanCandidate);
          unconfirmedPaths.push({
            candidate: cleanCandidate,
            reason: "ambiguous",
            matchesCount: suffixMatches.length,
            note: `Multiple paths end with '${cleanCandidate}' (${suffixMatches.length} matches); left unconfirmed.`,
          });
        }
      } else {
        if (!seenUnconfirmed.has(cleanCandidate)) {
          seenUnconfirmed.add(cleanCandidate);
          unconfirmedPaths.push({
            candidate: cleanCandidate,
            reason: treeStatus === "incomplete" ? "tree_incomplete" : "not_found",
            note:
              treeStatus === "incomplete"
                ? `Repository tree is truncated; '${cleanCandidate}' could not be confirmed.`
                : `'${cleanCandidate}' was not found on branch '${ref}'.`,
          });
        }
      }
    } else {
      // Bare filename (no slash)
      const matches = basenameMap.get(cleanCandidate.toLowerCase()) || [];
      if (matches.length === 1 && treeStatus === "complete") {
        const hit = matches[0];
        if (!seenConfirmed.has(hit)) {
          seenConfirmed.add(hit);
          targetFiles.push({
            path: hit,
            lines: lineLabel,
            githubUrl: buildGitHubBlobUrl(owner, repo, ref, hit),
            confirmed: true,
          });
        }
      } else if (matches.length > 1) {
        if (!seenUnconfirmed.has(cleanCandidate)) {
          seenUnconfirmed.add(cleanCandidate);
          unconfirmedPaths.push({
            candidate: cleanCandidate,
            reason: "ambiguous",
            matchesCount: matches.length,
            note: `Multiple files named '${cleanCandidate}' exist (${matches.length} matches); left unconfirmed.`,
          });
        }
      } else {
        if (!seenUnconfirmed.has(cleanCandidate)) {
          seenUnconfirmed.add(cleanCandidate);
          unconfirmedPaths.push({
            candidate: cleanCandidate,
            reason: treeStatus === "incomplete" ? "tree_incomplete" : "not_found",
            note:
              treeStatus === "incomplete"
                ? `Repository tree is truncated; filename '${cleanCandidate}' could not be confirmed.`
                : `No file named '${cleanCandidate}' matched on branch '${ref}'.`,
          });
        }
      }
    }
  }

  return { targetFiles, unconfirmedPaths };
}

function extractQuotedPhrase(text: string): string | null {
  const doubleQuoted = text.match(/"([^"\n]{3,50})"/);
  if (doubleQuoted && doubleQuoted[1]) return doubleQuoted[1].trim();
  const singleQuoted = text.match(/'([^'\n]{3,50})'/);
  if (singleQuoted && singleQuoted[1]) return singleQuoted[1].trim();
  return null;
}

function detectDocsHintDirectory(treeBlobs: string[]): string | null {
  if (treeBlobs.some((p) => p.startsWith("docs/"))) return "docs/";
  if (treeBlobs.some((p) => p.startsWith("doc/"))) return "doc/";
  if (treeBlobs.some((p) => p.toLowerCase() === "readme.md")) return "README.md";
  return null;
}

function buildSearchKeywords(title: string): string {
  const stopWords = new Set([
    "the",
    "and",
    "for",
    "with",
    "from",
    "that",
    "this",
    "into",
    "when",
    "add",
    "fix",
    "update",
    "make",
    "use",
    "docs",
    "issue",
  ]);
  const words = title
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()));
  return words.slice(0, 3).join(" ") || title.slice(0, 40);
}

export class ContributionService {
  private readonly github: GitHubClient;

  constructor(githubClient?: GitHubClient) {
    this.github = githubClient ?? new GitHubClient();
  }

  async getOpportunities(
    owner: string,
    repo: string
  ): Promise<ContributionOpportunity[]> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");

    if (isDemoRepo(cleanOwner, cleanRepo)) {
      return DEMO_OPPORTUNITIES;
    }

    const opportunities: ContributionOpportunity[] = [];

    // 1. Fetch real open GitHub issues
    const issues = await this.github.getIssues(cleanOwner, cleanRepo, "open", 30);

    // 2. Fetch repository tree with metadata for the analyzed ref
    let analyzedRef = "main";
    let treeStatus: "complete" | "incomplete" | "unavailable" = "unavailable";
    let treeBlobs: string[] = [];

    try {
      const repoData = await this.github.getRepository(cleanOwner, cleanRepo);
      analyzedRef = repoData.default_branch || "main";
    } catch {
      analyzedRef = "main";
    }

    try {
      const treeResult: GitHubTreeResult = await this.github.getTreeWithMeta(
        cleanOwner,
        cleanRepo,
        analyzedRef
      );
      analyzedRef = treeResult.branch || analyzedRef;
      treeBlobs = treeResult.tree
        .filter((item) => item.type === "blob" && item.path)
        .map((item) => item.path as string);
      treeStatus = treeResult.truncated ? "incomplete" : "complete";
    } catch {
      treeStatus = "unavailable";
      treeBlobs = [];
    }

    for (const issue of issues) {
      const opp = this.issueToOpportunity(cleanOwner, cleanRepo, issue, {
        treeBlobs,
        treeStatus,
        analyzedRef,
      });
      if (opp) {
        opportunities.push(opp);
      }
    }

    // 3. Scan up to 5 repository source/doc files for real TODO / FIXME items
    const codeFiles = treeBlobs.filter((p) =>
      SCANNABLE_EXTENSIONS.some((ext) => p.endsWith(ext))
    );

    let scannedCount = 0;
    for (const path of codeFiles) {
      if (scannedCount >= 5) break;
      const lower = path.toLowerCase();
      if (SKIP_PATH_TERMS.some((term) => lower.includes(term))) {
        continue;
      }

      try {
        const fileInfo = await this.github.getFileContent(
          cleanOwner,
          cleanRepo,
          path,
          analyzedRef
        );
        if (fileInfo.isBinary) continue;
        const todoOpps = this.scanContentForTodos(
          cleanOwner,
          cleanRepo,
          path,
          fileInfo.content,
          analyzedRef
        );
        opportunities.push(...todoOpps);
        scannedCount += 1;
      } catch {
        continue;
      }
    }

    // Sort: GitHub good first issue / beginner-labeled first, then open issues, then repo scans
    opportunities.sort((a, b) => {
      const aGfi = a.isGoodFirstIssue ? 0 : 1;
      const bGfi = b.isGoodFirstIssue ? 0 : 1;
      if (aGfi !== bGfi) return aGfi - bGfi;

      const aIssue = a.issueUrl ? 0 : 1;
      const bIssue = b.issueUrl ? 0 : 1;
      if (aIssue !== bIssue) return aIssue - bIssue;

      const aDiff = a.difficulty === "beginner" ? 0 : 1;
      const bDiff = b.difficulty === "beginner" ? 0 : 1;
      return aDiff - bDiff;
    });

    return opportunities;
  }

  issueToOpportunity(
    owner: string,
    repo: string,
    issue: GitHubIssueItem,
    treeContext?: {
      treeBlobs: string[];
      treeStatus: "complete" | "incomplete" | "unavailable";
      analyzedRef: string;
    }
  ): ContributionOpportunity | null {
    const number = issue.number;
    const title = (issue.title || "").trim();
    if (!number || !title) return null;

    const body = issue.body || "";
    const issueState = (issue.state || "open").toLowerCase();
    const htmlUrl =
      issue.html_url || `https://github.com/${owner}/${repo}/issues/${number}`;

    const githubLabels = (issue.labels || [])
      .map((lbl) => (typeof lbl === "string" ? lbl : lbl?.name || "").trim())
      .filter((name) => name.length > 0);
    const labelsLower = githubLabels.map((l) => l.toLowerCase());
    const labelsStr = labelsLower.join(" ");
    const titleLower = title.toLowerCase();
    const combinedLower = `${titleLower} ${body.toLowerCase()}`;

    const isGoodFirstIssue = labelsLower.some(
      (l) => l === "good first issue" || l === "good-first-issue"
    );
    const hasBeginnerLabel = labelsLower.some((l) =>
      ["good first issue", "good-first-issue", "beginner", "easy", "starter"].includes(l)
    );
    const isBeginner = BEGINNER_TERMS.some(
      (term) => labelsStr.includes(term) || titleLower.includes(term)
    );
    const difficulty: ContributionOpportunity["difficulty"] = isBeginner
      ? "beginner"
      : "intermediate";
    const difficultySource: ContributionOpportunity["difficultySource"] =
      hasBeginnerLabel ? "github-label" : "heuristic";

    let taskType: ContributionOpportunity["type"] = "code-fix";
    let estMinutes = 45;
    let commitPrefix = "fix";

    if (
      DOC_TERMS.some(
        (term) => labelsStr.includes(term) || combinedLower.includes(term)
      )
    ) {
      taskType = "documentation";
      estMinutes = 20;
      commitPrefix = "docs";
    } else if (
      TEST_TERMS.some(
        (term) => labelsStr.includes(term) || combinedLower.includes(term)
      )
    ) {
      taskType = "unit-test";
      estMinutes = 30;
      commitPrefix = "test";
    }

    // 1. Extract external HTTP(S) URLs and strip them before looking for file paths
    const { references, textWithoutUrls } = extractExternalReferences(body);
    const { textWithoutUrls: cleanTitle } = extractExternalReferences(title);
    const candidatePaths = extractCandidatePaths(
      `${cleanTitle}\n${textWithoutUrls}`
    );

    const analyzedRef = treeContext?.analyzedRef || "main";
    const treeStatus = treeContext?.treeStatus ?? "unavailable";
    const treeBlobs = treeContext?.treeBlobs ?? [];

    const { targetFiles, unconfirmedPaths } = validateCandidatesAgainstTree({
      candidates: candidatePaths,
      treeBlobs,
      treeStatus,
      owner,
      repo,
      ref: analyzedRef,
      lineLabel: `Mentioned in #${number} · exists on '${analyzedRef}'`,
    });

    const slugSlice = titleLower
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const cleanSlug =
      slugSlice.length <= 32
        ? slugSlice
        : (slugSlice.slice(0, 32).replace(/-[^-]*$/, "") ||
            slugSlice.slice(0, 32)).replace(/-+$/g, "");
    const branchName = `${taskType}/issue-${number}-${cleanSlug || "update"}`;

    let description = body
      ? body.slice(0, 280).trim()
      : `Open GitHub issue #${number}: ${title}`;
    if (body.length > 280) {
      description += "...";
    }

    // 2. Build 2-4 concrete, issue-specific fallback steps (keeping Git secondary)
    const steps = this.buildIssueSpecificFallbackSteps({
      issueNumber: number,
      title,
      body,
      taskType,
      targetFiles,
      references,
      treeBlobs,
    });

    const commitCommand = `git commit -m "${commitPrefix}: address #${number} (${(cleanSlug || titleLower.slice(0, 24)).replace(/-/g, " ")})"`;

    const whyBeginner = this.buildFallbackWhyBeginner({
      isGoodFirstIssue,
      githubLabels,
      taskType,
      targetFiles,
      references,
    });

    return {
      id: `github-issue-${number}`,
      title,
      description,
      difficulty,
      type: taskType,
      estimatedMinutes: estMinutes,
      sourceBadge: { label: `GitHub #${number}` },
      whyItMatters: whyBeginner,
      whyBeginner,
      targetFiles,
      unconfirmedPaths,
      references,
      analyzedRef,
      treeStatus,
      steps,
      maintainerTip: `Reference #${number} in your pull request description (e.g. 'Closes #${number}') and keep the diff focused on this single issue.`,
      safetyRating: isBeginner ? 95 : 85,
      suggestedBranchName: branchName,
      issueUrl: htmlUrl,
      issueNumber: number,
      issueState,
      githubLabels,
      isGoodFirstIssue,
      planSource: "fallback",
      difficultySource,
      gitCommands: {
        cloneCommand: `git clone https://github.com/your-username/${repo}.git`,
        branchCommand: `git checkout -b ${branchName}`,
        commitCommand,
      },
      bodyExcerpt: body.slice(0, 3000),
    };
  }

  private buildIssueSpecificFallbackSteps(params: {
    issueNumber: number;
    title: string;
    body: string;
    taskType: ContributionOpportunity["type"];
    targetFiles: ContributionTargetFile[];
    references: ContributionReference[];
    treeBlobs: string[];
  }): ContributionOpportunity["steps"] {
    const {
      issueNumber,
      title,
      body,
      taskType,
      targetFiles,
      references,
      treeBlobs,
    } = params;

    const quotedSection = extractQuotedPhrase(body) || extractQuotedPhrase(title);
    const docsDir = detectDocsHintDirectory(treeBlobs);
    const searchKeywords = buildSearchKeywords(title);

    if (taskType === "documentation") {
      const targetSubject = quotedSection || searchKeywords;
      const step1Instruction =
        targetFiles.length > 0
          ? `Open ${targetFiles[0].path} and read the section related to "${targetSubject}" to see how existing entries are structured.`
          : quotedSection
            ? `Find the "${quotedSection}" section${docsDir ? ` (check ${docsDir} in Code Explorer)` : ""} and read the surrounding entries to see how existing items are listed.`
            : `Search the repository documentation${docsDir ? ` (starting in ${docsDir})` : ""} for "${searchKeywords}" to locate the exact section without guessing the file path.`;

      const step2Instruction =
        references.length > 0
          ? `Draft the update for #${issueNumber} incorporating the reference link (${references[0].url}) and matching the markup and tone of nearby entries.`
          : `Write a concise documentation update addressing "${title}" while matching surrounding headings and formatting.`;

      const step3Instruction =
        "Check the change by verifying external links, checking Markdown/reStructuredText syntax or running the local docs build, and reviewing the diff.";

      return [
        { stepNumber: 1, instruction: step1Instruction },
        { stepNumber: 2, instruction: step2Instruction },
        { stepNumber: 3, instruction: step3Instruction },
      ];
    }

    if (taskType === "unit-test") {
      const step1Instruction =
        targetFiles.length > 0
          ? `Open ${targetFiles[0].path} and review existing test cases or functions related to "${searchKeywords}".`
          : `Locate the test suite directory and search for "${searchKeywords}" to see existing assertions and fixtures.`;

      const step2Instruction = `Add a focused test case covering the scenario in #${issueNumber} (${title}).`;
      const step3Instruction =
        "Check the change by running the repository test suite locally and verifying the new test fails before and passes with your change.";

      return [
        { stepNumber: 1, instruction: step1Instruction },
        { stepNumber: 2, instruction: step2Instruction },
        { stepNumber: 3, instruction: step3Instruction },
      ];
    }

    const step1Instruction =
      targetFiles.length > 0
        ? `Open ${targetFiles[0].path} in Code Explorer and inspect the logic connected to "${searchKeywords}".`
        : `Search the repository source files for "${searchKeywords}" to locate where this behavior is implemented (no single file path was confirmed from the issue text).`;

    const step2Instruction =
      references.length > 0
        ? `Review the referenced link (${references[0].url}) and reproduce the issue behavior described in #${issueNumber} before editing.`
        : `Reproduce or trace the issue scenario described in #${issueNumber} ("${title}") and make the minimal targeted change.`;

    const step3Instruction =
      "Check the change by running the existing test suite or adding a regression check to ensure no existing behavior breaks.";

    return [
      { stepNumber: 1, instruction: step1Instruction },
      { stepNumber: 2, instruction: step2Instruction },
      { stepNumber: 3, instruction: step3Instruction },
    ];
  }

  private buildFallbackWhyBeginner(params: {
    isGoodFirstIssue: boolean;
    githubLabels: string[];
    taskType: ContributionOpportunity["type"];
    targetFiles: ContributionTargetFile[];
    references: ContributionReference[];
  }): string {
    const {
      isGoodFirstIssue,
      githubLabels,
      taskType,
      targetFiles,
      references,
    } = params;

    if (isGoodFirstIssue) {
      return "Maintainers explicitly tagged this issue with 'good first issue' on GitHub.";
    }
    if (taskType === "documentation") {
      if (references.length > 0) {
        return "Heuristic assessment: appears scoped to documentation with an external reference link provided in the issue, though maintainers have not added a 'good first issue' label.";
      }
      return "Heuristic assessment: appears scoped to documentation rather than core runtime logic; check maintainer comments before starting.";
    }
    if (targetFiles.length > 0) {
      return `Heuristic assessment: references existing repository file '${targetFiles[0].path}', making it easier to inspect context in Code Explorer${githubLabels.length ? "" : " (not explicitly labeled as beginner on GitHub)"}.`;
    }
    return "Heuristic assessment from GitHub issue text (no 'good first issue' label present); read the issue thread to confirm scope with maintainers.";
  }

  scanContentForTodos(
    owner: string,
    repo: string,
    path: string,
    content: string,
    ref = "main"
  ): ContributionOpportunity[] {
    const opportunities: ContributionOpportunity[] = [];
    const lines = content.split(/\r?\n/);

    for (let idx = 1; idx <= lines.length; idx++) {
      if (opportunities.length >= 2) break;
      const line = lines[idx - 1];
      const match = line.match(
        /(?:#|\/\/|\/\*|<!--)\s*(TODO|FIXME)\s*[:\-]?\s*(.+)/i
      );
      if (match) {
        const todoType = match[1].toUpperCase();
        const text = match[2]
          .trim()
          .replace(/(\*\/|-->)+\s*$/, "")
          .trim();

        if (text.length < 5 || text.includes("http")) {
          continue;
        }

        const slug = text
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 25)
          .replace(/^-+|-+$/g, "");
        const branchName = `refactor/${slug || "todo"}`;

        opportunities.push({
          id: `todo-${path.replace(/\//g, "-")}-L${idx}`,
          title: `${todoType} in ${path}: ${text.slice(0, 50)}`,
          description: `Line ${idx} in ${path} contains a source comment: '${text}'.`,
          difficulty: "beginner",
          type: "code-fix",
          estimatedMinutes: 25,
          sourceBadge: { label: "Source TODO" },
          whyItMatters:
            "Heuristic candidate found directly inside a repository source file.",
          whyBeginner: `Heuristic candidate from a ${todoType} comment on line ${idx} of ${path}; confirm with maintainers whether it is still needed before opening a PR.`,
          targetFiles: [
            {
              path,
              lines: `Line ${idx}`,
              githubUrl: `${buildGitHubBlobUrl(owner, repo, ref, path)}#L${idx}`,
              confirmed: true,
            },
          ],
          unconfirmedPaths: [],
          references: [],
          analyzedRef: ref,
          treeStatus: "complete",
          steps: [
            {
              stepNumber: 1,
              instruction: `Open ${path} around line ${idx} in Code Explorer to read the surrounding implementation and context.`,
            },
            {
              stepNumber: 2,
              instruction: `Confirm whether the ${todoType} ("${text.slice(0, 60)}") is still active, then implement the focused improvement.`,
            },
            {
              stepNumber: 3,
              instruction:
                "Check the change by running tests or linters and removing or updating the stale comment.",
            },
          ],
          maintainerTip:
            "Open a quick check with maintainers or inspect git blame before refactoring an inline TODO.",
          safetyRating: 90,
          suggestedBranchName: branchName,
          githubLabels: [],
          isGoodFirstIssue: false,
          planSource: "repo-scan",
          difficultySource: "heuristic",
          gitCommands: {
            cloneCommand: `git clone https://github.com/your-username/${repo}.git`,
            branchCommand: `git checkout -b ${branchName}`,
            commitCommand: `git commit -m "fix: resolve ${todoType.toLowerCase()} in ${path}"`,
          },
        });
      }
    }

    return opportunities;
  }
}
