import {
  CodeExplanation,
  ContributionOpportunity,
} from "@/types";
import type {
  AskQuestionResponse,
  ContributionPlanResponse,
} from "@/lib/api";
import {
  DEMO_CODE_EXPLANATION,
  DEMO_FILES,
  DEMO_OPPORTUNITIES,
  isDemoRepo,
} from "@/data/demo-repository";
import { GemmaClient } from "@/lib/ai/gemma";
import {
  buildAskQuestionPrompt,
  buildContributionPlanPrompt,
  buildExplainCodePrompt,
} from "@/lib/ai/prompts";
import {
  ContributionService,
  validateCandidatesAgainstTree,
} from "@/lib/contributions/analyzer";
import { GitHubClient, GitHubTreeResult } from "@/lib/github/client";
import {
  ContributionPlanRequestPayload,
  HttpError,
  validateFilePath,
  validateIdentifier,
} from "@/lib/validation";

const MAX_PROMPT_CHARS = 12_000;

export class AnalysisService {
  private readonly github: GitHubClient;
  private readonly gemma: GemmaClient;

  constructor(githubClient?: GitHubClient, gemmaClient?: GemmaClient) {
    this.github = githubClient ?? new GitHubClient();
    this.gemma = gemmaClient ?? new GemmaClient();
  }

  async explainFile(
    owner: string,
    repo: string,
    path: string
  ): Promise<CodeExplanation> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");
    const cleanPath = validateFilePath(path);

    if (isDemoRepo(cleanOwner, cleanRepo) && !this.gemma.isConfigured) {
      if (cleanPath in DEMO_FILES && cleanPath === "app/routers/tasks.py") {
        return DEMO_CODE_EXPLANATION;
      }
    }

    let rawCode = "";
    let isBinary = false;

    if (isDemoRepo(cleanOwner, cleanRepo) && cleanPath in DEMO_FILES) {
      rawCode = DEMO_FILES[cleanPath].content;
      isBinary = DEMO_FILES[cleanPath].isBinary;
    } else {
      const fileData = await this.github.getFileContent(
        cleanOwner,
        cleanRepo,
        cleanPath
      );
      rawCode = fileData.content;
      isBinary = fileData.isBinary;
    }

    if (isBinary) {
      return {
        filePath: cleanPath,
        linesRange: "N/A",
        rawCode: "[Binary file: cannot be analyzed or displayed]",
        summary:
          "This is a binary file (such as an image, executable, or compiled asset) and cannot be explained as source code.",
        focusLines: [],
        howItWorks: [],
        keyBuildingBlocks: [],
        jargonTerms: [],
        evidenceReferences: [
          "Binary file detected by extension or byte header",
        ],
      };
    }

    const totalLines = rawCode ? rawCode.split(/\r?\n/).length : 0;
    const linesRange = totalLines > 0 ? `lines 1-${totalLines}` : "empty file";

    if (!this.gemma.isConfigured) {
      throw new HttpError(
        503,
        "Gemma AI is not configured. Please configure GEMMA_API_KEY in .env.local (or Vercel Environment Variables) to enable AI code explanations."
      );
    }

    let promptCode = rawCode.slice(0, MAX_PROMPT_CHARS);
    if (rawCode.length > MAX_PROMPT_CHARS) {
      promptCode +=
        "\n... [Remaining lines truncated for model prompt context]";
    }

    const prompt = buildExplainCodePrompt({
      owner: cleanOwner,
      repo: cleanRepo,
      path: cleanPath,
      code: promptCode,
    });

    const data = await this.gemma.generateJson(prompt);

    const summary =
      typeof data.summary === "string" && data.summary.trim()
        ? data.summary.trim()
        : `Source file ${cleanPath} in ${cleanOwner}/${cleanRepo}.`;

    const focusLines = Array.isArray(data.focusLines)
      ? data.focusLines
          .filter((n): n is number => typeof n === "number" && Number.isFinite(n))
          .map((n) => Math.trunc(n))
      : [];

    const howItWorks: CodeExplanation["howItWorks"] = [];
    if (Array.isArray(data.howItWorks)) {
      for (const item of data.howItWorks) {
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          howItWorks.push({
            step:
              typeof obj.step === "number"
                ? Math.trunc(obj.step)
                : howItWorks.length + 1,
            title: String(obj.title ?? "Step"),
            description: String(obj.description ?? ""),
            lineRef: String(obj.lineRef ?? ""),
          });
        }
      }
    }

    const keyBuildingBlocks: CodeExplanation["keyBuildingBlocks"] = [];
    if (Array.isArray(data.keyBuildingBlocks)) {
      for (const item of data.keyBuildingBlocks) {
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          keyBuildingBlocks.push({
            name: String(obj.name ?? ""),
            description: String(obj.description ?? ""),
            type: String(obj.type ?? "Component"),
          });
        }
      }
    }

    const jargonTerms: CodeExplanation["jargonTerms"] = [];
    if (Array.isArray(data.jargonTerms)) {
      for (const item of data.jargonTerms) {
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          jargonTerms.push({
            term: String(obj.term ?? ""),
            definition: String(obj.definition ?? ""),
          });
        }
      }
    }

    const evidenceReferences = Array.isArray(data.evidenceReferences)
      ? data.evidenceReferences.map((e) => String(e))
      : [];

    return {
      filePath: cleanPath,
      linesRange,
      rawCode,
      summary,
      focusLines,
      howItWorks,
      keyBuildingBlocks,
      jargonTerms,
      evidenceReferences,
    };
  }

  async askQuestion(
    owner: string,
    repo: string,
    path: string,
    question: string
  ): Promise<AskQuestionResponse> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");
    const cleanPath = validateFilePath(path);
    const cleanQuestion = (question ?? "").trim();

    if (!cleanQuestion) {
      throw new HttpError(400, "Question cannot be empty.");
    }

    if (isDemoRepo(cleanOwner, cleanRepo) && !this.gemma.isConfigured) {
      return {
        answer: `PatchPilot Analysis (Demo Mode): In ${cleanPath}, async functions allow FastAPI to process other incoming HTTP requests concurrently while worker tasks are queued in the background.`,
        evidence: "Line 8: async def create_task(payload: TaskCreate)",
        filePath: cleanPath,
      };
    }

    let rawCode = "";
    let isBinary = false;

    if (isDemoRepo(cleanOwner, cleanRepo) && cleanPath in DEMO_FILES) {
      rawCode = DEMO_FILES[cleanPath].content;
      isBinary = DEMO_FILES[cleanPath].isBinary;
    } else {
      const fileData = await this.github.getFileContent(
        cleanOwner,
        cleanRepo,
        cleanPath
      );
      rawCode = fileData.content;
      isBinary = fileData.isBinary;
    }

    if (isBinary) {
      return {
        answer:
          "This file is binary and cannot be inspected for code questions.",
        evidence: "Binary file",
        filePath: cleanPath,
      };
    }

    if (!this.gemma.isConfigured) {
      throw new HttpError(
        503,
        "Gemma AI is not configured. Please configure GEMMA_API_KEY in .env.local (or Vercel Environment Variables) to ask questions about code."
      );
    }

    const promptCode = rawCode.slice(0, MAX_PROMPT_CHARS);
    const prompt = buildAskQuestionPrompt({
      owner: cleanOwner,
      repo: cleanRepo,
      path: cleanPath,
      code: promptCode,
      question: cleanQuestion,
    });

    const data = await this.gemma.generateJson(prompt);

    return {
      answer:
        typeof data.answer === "string" && data.answer.trim()
          ? data.answer.trim()
          : "No answer could be generated from the file context.",
      evidence:
        typeof data.evidence === "string" && data.evidence.trim()
          ? data.evidence.trim()
          : undefined,
      filePath: cleanPath,
    };
  }

  async generateContributionPlan(
    payload: ContributionPlanRequestPayload
  ): Promise<ContributionPlanResponse> {
    const {
      owner,
      repo,
      issueNumber,
      title,
      body,
      labels,
      issueState,
      issueUrl,
    } = payload;

    if (isDemoRepo(owner, repo)) {
      const demoMatch = DEMO_OPPORTUNITIES.find(
        (item) => item.issueNumber === issueNumber || item.title === title
      );
      if (demoMatch && !this.gemma.isConfigured) {
        return {
          planSource: "fallback",
          fallbackReason:
            "Gemma AI key is not configured; showing built-in demo steps.",
          opportunity: demoMatch,
        };
      }
    }

    let analyzedRef = "main";
    let treeStatus: "complete" | "incomplete" | "unavailable" = "unavailable";
    let treeBlobs: string[] = [];

    try {
      const repoData = await this.github.getRepository(owner, repo);
      analyzedRef = repoData.default_branch || "main";
      const treeResult: GitHubTreeResult = await this.github.getTreeWithMeta(
        owner,
        repo,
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

    const contribService = new ContributionService(this.github);
    const baseline = contribService.issueToOpportunity(
      owner,
      repo,
      {
        number: issueNumber ?? 0,
        state: issueState || "open",
        title,
        body,
        html_url: issueUrl,
        labels: labels.map((name) => ({ name })),
      },
      { treeBlobs, treeStatus, analyzedRef }
    );

    const fallbackOpp: ContributionOpportunity = baseline ?? {
      id: `github-issue-${issueNumber ?? "custom"}`,
      title,
      description: body.slice(0, 280) || title,
      difficulty: "intermediate",
      type: "documentation",
      estimatedMinutes: 30,
      sourceBadge: { label: issueNumber ? `GitHub #${issueNumber}` : "GitHub Issue" },
      whyItMatters: "Resolves an open GitHub issue.",
      whyBeginner:
        "Fallback guidance derived from GitHub issue title and description.",
      targetFiles: [],
      unconfirmedPaths: [],
      references: [],
      analyzedRef,
      treeStatus,
      steps: [
        {
          stepNumber: 1,
          instruction: `Search the repository for terms from "${title}" to locate the relevant section.`,
        },
        {
          stepNumber: 2,
          instruction: "Draft the targeted update and verify your change locally.",
        },
      ],
      maintainerTip: "Reference the GitHub issue number in your PR description.",
      safetyRating: 85,
      suggestedBranchName: `issue-${issueNumber ?? "update"}`,
      issueUrl,
      issueNumber,
      issueState: issueState || "open",
      githubLabels: labels,
      isGoodFirstIssue: labels.some(
        (l) => l.toLowerCase() === "good first issue"
      ),
      planSource: "fallback",
      difficultySource: "heuristic",
    };

    if (!this.gemma.isConfigured) {
      const reason =
        "Gemma AI is not configured — showing basic fallback steps from GitHub issue data.";
      return {
        planSource: "fallback",
        fallbackReason: reason,
        opportunity: {
          ...fallbackOpp,
          planSource: "fallback",
          fallbackReason: reason,
        },
      };
    }

    const topDirectories = Array.from(
      new Set(
        treeBlobs
          .filter((p) => p.includes("/"))
          .map((p) => `${p.split("/")[0]}/`)
      )
    ).slice(0, 15);

    const prompt = buildContributionPlanPrompt({
      owner,
      repo,
      analyzedRef,
      issueNumber,
      title,
      body,
      labels,
      confirmedFiles: fallbackOpp.targetFiles.map((tf) => tf.path),
      references: (fallbackOpp.references || []).map((r) => r.url),
      topDirectories,
    });

    try {
      const aiData = await this.gemma.generateJson(prompt);

      // Strictly validate any AI-suggested paths against the real GitHub tree
      const aiSuggestedRaw = Array.isArray(aiData.suggestedPaths)
        ? aiData.suggestedPaths.filter(
            (p): p is string => typeof p === "string" && p.trim().length > 0
          )
        : [];

      const aiTreeValidation = validateCandidatesAgainstTree({
        candidates: aiSuggestedRaw,
        treeBlobs,
        treeStatus,
        owner,
        repo,
        ref: analyzedRef,
        lineLabel: `AI-suggested · confirmed on '${analyzedRef}'`,
      });

      const mergedTargetFiles = [...fallbackOpp.targetFiles];
      const existingPaths = new Set(mergedTargetFiles.map((t) => t.path));
      for (const tf of aiTreeValidation.targetFiles) {
        if (!existingPaths.has(tf.path)) {
          existingPaths.add(tf.path);
          mergedTargetFiles.push(tf);
        }
      }

      const mergedUnconfirmed = [...(fallbackOpp.unconfirmedPaths || [])];
      const seenUnconfirmed = new Set(
        mergedUnconfirmed.map((u) => u.candidate)
      );
      for (const hint of aiTreeValidation.unconfirmedPaths) {
        if (!seenUnconfirmed.has(hint.candidate)) {
          seenUnconfirmed.add(hint.candidate);
          mergedUnconfirmed.push(hint);
        }
      }

      const parsedSteps: ContributionOpportunity["steps"] = [];
      if (Array.isArray(aiData.steps)) {
        for (const item of aiData.steps.slice(0, 4)) {
          if (item && typeof item === "object") {
            const obj = item as Record<string, unknown>;
            const instruction =
              typeof obj.instruction === "string" ? obj.instruction.trim() : "";
            if (instruction) {
              parsedSteps.push({
                stepNumber: parsedSteps.length + 1,
                instruction,
              });
            }
          }
        }
      }

      const aiTaskType =
        aiData.taskType === "documentation" ||
        aiData.taskType === "unit-test" ||
        aiData.taskType === "code-fix"
          ? aiData.taskType
          : fallbackOpp.type;

      const aiDifficulty =
        aiData.difficulty === "beginner" || aiData.difficulty === "intermediate"
          ? aiData.difficulty
          : fallbackOpp.difficulty;

      const commitMessage =
        typeof aiData.commitMessage === "string" && aiData.commitMessage.trim()
          ? aiData.commitMessage.trim().replace(/"/g, "'")
          : undefined;

      const updatedOpp: ContributionOpportunity = {
        ...fallbackOpp,
        type: aiTaskType,
        difficulty: fallbackOpp.isGoodFirstIssue ? "beginner" : aiDifficulty,
        difficultySource: fallbackOpp.isGoodFirstIssue
          ? "github-label"
          : "ai-suggestion",
        whyBeginner:
          typeof aiData.whyBeginner === "string" && aiData.whyBeginner.trim()
            ? aiData.whyBeginner.trim()
            : fallbackOpp.whyBeginner,
        whyItMatters:
          typeof aiData.whyBeginner === "string" && aiData.whyBeginner.trim()
            ? aiData.whyBeginner.trim()
            : fallbackOpp.whyItMatters,
        targetFiles: mergedTargetFiles,
        unconfirmedPaths: mergedUnconfirmed,
        steps: parsedSteps.length >= 2 ? parsedSteps : fallbackOpp.steps,
        maintainerTip:
          typeof aiData.maintainerTip === "string" && aiData.maintainerTip.trim()
            ? aiData.maintainerTip.trim()
            : fallbackOpp.maintainerTip,
        planSource: "ai",
        fallbackReason: undefined,
        gitCommands: fallbackOpp.gitCommands
          ? {
              ...fallbackOpp.gitCommands,
              commitCommand: commitMessage
                ? `git commit -m "${commitMessage}"`
                : fallbackOpp.gitCommands.commitCommand,
            }
          : undefined,
      };

      return {
        planSource: "ai",
        opportunity: updatedOpp,
      };
    } catch (error) {
      const reason =
        error instanceof HttpError
          ? error.detail
          : error instanceof Error
            ? error.message
            : "AI plan generation failed.";
      return {
        planSource: "fallback",
        fallbackReason: reason,
        opportunity: {
          ...fallbackOpp,
          planSource: "fallback",
          fallbackReason: reason,
        },
      };
    }
  }
}
