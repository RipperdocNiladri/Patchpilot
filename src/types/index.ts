export interface RepositoryMeta {
  owner: string;
  name: string;
  fullName: string;
  description: string;
  isPublic: boolean;
  language: string;
  license: string;
  stars: number;
  forks: number;
  openIssuesCount: number;
  defaultBranch: string;
  totalFiles: number;
  coreModulesCount: number;
  accessibilityScore: number;
  estimatedOnboardingMinutes: number;
  recommendedStartFile: string;
  readme?: string;
  readmeUrl?: string;
  contributingFile?: string;
  hasLicense?: boolean;
  analyzedRef?: string;
  treeTruncated?: boolean;
  topics?: string[];
}

export interface FileNode {
  name: string;
  path: string;
  type: "file" | "folder";
  badge?: string;
  children?: FileNode[];
  size?: number;
}

export interface CodeExplanation {
  filePath: string;
  linesRange: string;
  rawCode: string;
  summary: string;
  focusLines: number[];
  howItWorks: Array<{
    step: number;
    title: string;
    description: string;
    lineRef: string;
  }>;
  keyBuildingBlocks: Array<{
    name: string;
    description: string;
    type: string;
  }>;
  jargonTerms: Array<{
    term: string;
    definition: string;
  }>;
  evidenceReferences?: string[];
}

export interface ContributionTargetFile {
  path: string;
  lines: string;
  githubUrl?: string;
  confirmed?: boolean;
}

export interface UnconfirmedTargetHint {
  candidate: string;
  reason: "ambiguous" | "not_found" | "tree_unavailable" | "tree_incomplete";
  matchesCount?: number;
  note: string;
}

export interface ContributionReference {
  label: string;
  url: string;
}

export interface ContributionOpportunity {
  id: string;
  title: string;
  description: string;
  difficulty: "beginner" | "intermediate";
  type: "documentation" | "unit-test" | "code-fix";
  estimatedMinutes: number;
  sourceBadge: {
    label: string;
  };
  whyItMatters: string;
  targetFiles: ContributionTargetFile[];
  steps: Array<{
    stepNumber: number;
    instruction: string;
    command?: string;
  }>;
  maintainerTip: string;
  safetyRating: number;
  suggestedBranchName: string;
  issueUrl?: string;
  issueNumber?: number;
  issueState?: string;
  githubLabels?: string[];
  isGoodFirstIssue?: boolean;
  analyzedRef?: string;
  treeStatus?: "complete" | "incomplete" | "unavailable";
  references?: ContributionReference[];
  unconfirmedPaths?: UnconfirmedTargetHint[];
  whyBeginner?: string;
  planSource?: "ai" | "fallback" | "repo-scan";
  fallbackReason?: string;
  difficultySource?: "github-label" | "ai-suggestion" | "heuristic";
  gitCommands?: {
    cloneCommand: string;
    branchCommand: string;
    commitCommand: string;
  };
  bodyExcerpt?: string;
}
