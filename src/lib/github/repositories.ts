import { FileNode, RepositoryMeta } from "@/types";
import type { FileContentResponse } from "@/lib/api";
import {
  DEMO_FILES,
  DEMO_FILE_TREE,
  DEMO_REPOSITORY,
  isDemoRepo,
} from "@/data/demo-repository";
import {
  GitHubClient,
  GitHubTreeItem,
  GitHubTreeResult,
} from "@/lib/github/client";
import {
  HttpError,
  validateFilePath,
  validateIdentifier,
} from "@/lib/validation";

const IGNORED_PREFIXES = [
  ".git/",
  "node_modules/",
  "vendor/",
  "__pycache__/",
  ".venv/",
  "dist/",
  "build/",
];

const PRIORITY_START_FILES = [
  "src/index.ts",
  "src/index.js",
  "src/main.ts",
  "src/main.py",
  "app/main.py",
  "main.py",
  "app.py",
  "index.js",
  "server.js",
  "src/App.tsx",
  "src/App.jsx",
  "README.md",
];

const CONTRIBUTING_CANDIDATES = [
  "contributing.md",
  ".github/contributing.md",
  "docs/contributing.md",
  "docs/contributing.rst",
  "contributing.rst",
];

interface InternalTreeNode {
  name: string;
  path: string;
  type: "file" | "folder";
  size?: number;
  badge?: string;
  children?: Record<string, InternalTreeNode>;
}

export class RepositoryService {
  private readonly github: GitHubClient;

  constructor(githubClient?: GitHubClient) {
    this.github = githubClient ?? new GitHubClient();
  }

  async getOverview(owner: string, repo: string): Promise<RepositoryMeta> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");

    if (isDemoRepo(cleanOwner, cleanRepo)) {
      return DEMO_REPOSITORY;
    }

    const repoData = await this.github.getRepository(cleanOwner, cleanRepo);
    const defaultBranch = repoData.default_branch || "main";

    const [readmeData, treeResult] = await Promise.all([
      this.github.getReadme(cleanOwner, cleanRepo),
      this.github
        .getTreeWithMeta(cleanOwner, cleanRepo, defaultBranch)
        .catch(
          (): GitHubTreeResult => ({
            branch: defaultBranch,
            tree: [],
            truncated: false,
          })
        ),
    ]);

    const treeItems = treeResult.tree;
    const filePaths = treeItems
      .filter((item) => item.type === "blob" && item.path)
      .map((item) => item.path as string);
    const totalFiles = filePaths.length > 0 ? filePaths.length : 0;

    const topDirs = new Set<string>();
    for (const p of filePaths) {
      if (
        p.includes("/") &&
        !p.startsWith(".") &&
        !p.startsWith("node_modules") &&
        !p.startsWith("vendor")
      ) {
        topDirs.add(p.split("/")[0]);
      }
    }
    const coreModulesCount = topDirs.size > 0 ? topDirs.size : 1;

    const recommendedStartFile = this.findRecommendedStart(
      filePaths,
      readmeData?.path
    );
    const contributingFile = this.findContributingFile(filePaths);

    const hasReadme = Boolean(readmeData?.content);
    const hasLicense = Boolean(repoData.license);
    const hasIssuesEnabled = repoData.has_issues ?? true;

    let score = 60;
    if (hasReadme) score += 20;
    if (hasLicense) score += 10;
    if (hasIssuesEnabled && (repoData.open_issues_count ?? 0) > 0) score += 10;
    score = Math.min(score, 98);

    const minutes = Math.max(
      15,
      Math.min(60, Math.floor((totalFiles || 1) / 2) + 10)
    );

    let licenseName = "None";
    if (repoData.license && typeof repoData.license === "object") {
      licenseName =
        repoData.license.spdx_id || repoData.license.name || "Custom";
    }

    const readmeText = readmeData?.content || "";
    const readmeUrl = readmeData?.html_url
      ? readmeData.html_url
      : readmeText
        ? `https://github.com/${cleanOwner}/${cleanRepo}#readme`
        : undefined;

    return {
      owner: repoData.owner?.login || cleanOwner,
      name: repoData.name || cleanRepo,
      fullName: repoData.full_name || `${cleanOwner}/${cleanRepo}`,
      description: repoData.description || "No description provided.",
      isPublic: !repoData.private,
      language: repoData.language || "Other",
      license: licenseName,
      stars: repoData.stargazers_count ?? 0,
      forks: repoData.forks_count ?? 0,
      openIssuesCount: repoData.open_issues_count ?? 0,
      defaultBranch,
      totalFiles,
      coreModulesCount,
      accessibilityScore: score,
      estimatedOnboardingMinutes: minutes,
      recommendedStartFile,
      readme: readmeText ? readmeText.slice(0, 5000) : undefined,
      readmeUrl,
      contributingFile,
      hasLicense: licenseName !== "None",
      analyzedRef: defaultBranch,
      treeTruncated: treeResult.truncated,
      topics: Array.isArray(repoData.topics) ? repoData.topics : [],
    };
  }

  async getTree(owner: string, repo: string): Promise<FileNode[]> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");

    if (isDemoRepo(cleanOwner, cleanRepo)) {
      return DEMO_FILE_TREE;
    }

    const repoData = await this.github.getRepository(cleanOwner, cleanRepo);
    const branch = repoData.default_branch || "main";
    const treeItems = await this.github.getTree(cleanOwner, cleanRepo, branch);

    if (!treeItems || treeItems.length === 0) {
      return [];
    }

    const filtered = treeItems.filter((item) => {
      const p = item.path || "";
      return (
        p.length > 0 &&
        !IGNORED_PREFIXES.some((prefix) => p.startsWith(prefix))
      );
    });

    const filePaths = filtered
      .filter((item) => item.type === "blob" && item.path)
      .map((item) => item.path as string);
    const recommendedStart = this.findRecommendedStart(filePaths);

    return this.buildNestedTree(filtered, recommendedStart);
  }

  async getFileContent(
    owner: string,
    repo: string,
    path: string
  ): Promise<FileContentResponse> {
    const cleanOwner = validateIdentifier(owner, "owner");
    const cleanRepo = validateIdentifier(repo, "repo");
    const cleanPath = validateFilePath(path);

    if (isDemoRepo(cleanOwner, cleanRepo)) {
      if (cleanPath in DEMO_FILES) {
        return DEMO_FILES[cleanPath];
      }
      throw new HttpError(404, `File '${cleanPath}' not found on GitHub.`);
    }

    return this.github.getFileContent(cleanOwner, cleanRepo, cleanPath);
  }

  findContributingFile(filePaths: string[]): string | undefined {
    const lowerMap = new Map<string, string>();
    for (const fp of filePaths) {
      lowerMap.set(fp.toLowerCase(), fp);
    }
    for (const candidate of CONTRIBUTING_CANDIDATES) {
      const hit = lowerMap.get(candidate);
      if (hit) return hit;
    }
    return filePaths.find((fp) =>
      fp.toLowerCase().includes("contributing.")
    );
  }

  findRecommendedStart(filePaths: string[], readmePath?: string): string {
    for (const candidate of PRIORITY_START_FILES) {
      if (candidate === "README.md" && readmePath && filePaths.includes(readmePath)) {
        return readmePath;
      }
      if (filePaths.includes(candidate)) {
        return candidate;
      }
    }

    // Prefer source entrypoint over arbitrary test or config files
    for (const path of filePaths) {
      const lower = path.toLowerCase();
      if (
        (lower.startsWith("src/") || lower.startsWith("app/") || !lower.includes("/")) &&
        (lower.includes("main.") ||
          lower.includes("index.") ||
          lower.includes("app.") ||
          lower.includes("router"))
      ) {
        return path;
      }
    }

    if (readmePath && filePaths.includes(readmePath)) {
      return readmePath;
    }

    return filePaths[0] || "README.md";
  }

  buildNestedTree(
    items: GitHubTreeItem[],
    recommendedPath: string
  ): FileNode[] {
    const rootMap: Record<string, InternalTreeNode> = {};

    for (const item of items) {
      const rawPath = item.path || "";
      if (!rawPath) continue;

      const itemType: "file" | "folder" =
        item.type === "tree" ? "folder" : "file";
      const parts = rawPath.split("/");

      let curr = rootMap;
      let currPath = "";

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        currPath = currPath ? `${currPath}/${part}` : part;
        const isLast = i === parts.length - 1;

        if (!(part in curr)) {
          curr[part] = {
            name: part,
            path: currPath,
            type: isLast ? itemType : "folder",
            size: isLast ? item.size : undefined,
            badge:
              isLast && currPath === recommendedPath
                ? "Recommended Start"
                : undefined,
            children: !isLast || itemType === "folder" ? {} : undefined,
          };
        } else if (isLast && itemType === "file") {
          curr[part].type = "file";
          curr[part].size = item.size;
          if (currPath === recommendedPath) {
            curr[part].badge = "Recommended Start";
          }
        }

        if (!isLast) {
          if (!curr[part].children) {
            curr[part].children = {};
          }
          curr = curr[part].children!;
        }
      }
    }

    const dictToNodes = (map: Record<string, InternalTreeNode>): FileNode[] => {
      const nodes: FileNode[] = Object.values(map).map((val) => {
        const node: FileNode = {
          name: val.name,
          path: val.path,
          type: val.type,
        };
        if (val.badge) node.badge = val.badge;
        if (val.size !== undefined) node.size = val.size;
        if (val.children) {
          node.children = dictToNodes(val.children);
        }
        return node;
      });

      return nodes.sort((a, b) => {
        const aType = a.type === "folder" ? 0 : 1;
        const bType = b.type === "folder" ? 0 : 1;
        if (aType !== bType) return aType - bType;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });
    };

    return dictToNodes(rootMap);
  }
}
