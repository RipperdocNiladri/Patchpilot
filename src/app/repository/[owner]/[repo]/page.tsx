"use client";

import { useCallback, useEffect, useState, use } from "react";
import Link from "next/link";
import { RepositoryMeta, FileNode } from "@/types";
import { fetchRepositoryOverview, fetchRepositoryTree, ApiError } from "@/lib/api";
import { formatReadmeExcerpt } from "@/lib/text/readme";

export default function RepoOverviewPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const decodedOwner = decodeURIComponent(owner);
  const decodedRepo = decodeURIComponent(repo);
  const repoBase = `/repository/${encodeURIComponent(decodedOwner)}/${encodeURIComponent(decodedRepo)}`;

  const [meta, setMeta] = useState<RepositoryMeta | null>(null);
  const [tree, setTree] = useState<FileNode[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [retryingTree, setRetryingTree] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setTreeError(null);

    try {
      const [metaData, treeResult] = await Promise.all([
        fetchRepositoryOverview(decodedOwner, decodedRepo),
        fetchRepositoryTree(decodedOwner, decodedRepo)
          .then((nodes) => ({ nodes, err: null as string | null }))
          .catch((err: unknown) => ({
            nodes: [] as FileNode[],
            err:
              err instanceof ApiError
                ? err.detail
                : err instanceof Error
                  ? err.message
                  : "Failed to load repository file tree.",
          })),
      ]);
      setMeta(metaData);
      setTree(treeResult.nodes);
      setTreeError(treeResult.err);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else if (err instanceof Error) {
        setError(err.message || "Failed to load repository overview.");
      } else {
        setError("An unknown error occurred while loading repository details.");
      }
    } finally {
      setLoading(false);
    }
  }, [decodedOwner, decodedRepo]);

  const retryTreeOnly = async () => {
    setRetryingTree(true);
    setTreeError(null);
    try {
      const nodes = await fetchRepositoryTree(decodedOwner, decodedRepo);
      setTree(nodes);
    } catch (err) {
      setTreeError(
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to load repository file tree."
      );
    } finally {
      setRetryingTree(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 flex flex-col items-center justify-center min-h-[50vh] gap-4">
        <div
          role="progressbar"
          aria-label="Loading repository overview"
          className="w-8 h-8 border-2 border-primary-container border-t-transparent rounded-full animate-spin"
        />
        <div className="text-sm font-mono text-on-surface-variant text-center">
          Analyzing repository{" "}
          <span className="font-bold text-on-surface">
            {decodedOwner}/{decodedRepo}
          </span>
          ...
        </div>
      </div>
    );
  }

  if (error || !meta) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div
          role="alert"
          className="bg-error-container/30 border border-error/30 rounded-2xl p-6 text-center"
        >
          <h1 className="text-error font-bold text-sm mb-2">
            Unable to load repository data
          </h1>
          <p className="text-xs text-on-surface-variant mb-6 max-w-md mx-auto break-words">
            {error}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 bg-primary-container text-white text-xs font-semibold rounded-xl hover:bg-primary transition-colors"
            >
              Retry Request
            </button>
            <Link
              href="/"
              className="px-4 py-2 bg-surface-container text-on-surface text-xs font-semibold rounded-xl hover:bg-surface-container-high transition-colors"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const topLevelNodes = tree.slice(0, 10);
  const topFolders = tree.filter((n) => n.type === "folder").slice(0, 4);
  const cleanReadmeExcerpt = meta.readme
    ? formatReadmeExcerpt(meta.readme, 750)
    : "";
  const githubRepoUrl = `https://github.com/${encodeURIComponent(decodedOwner)}/${encodeURIComponent(decodedRepo)}`;
  const fullReadmeUrl = meta.readmeUrl || `${githubRepoUrl}#readme`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      {/* Repository Fact Header */}
      <section className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-surface-container shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-1.5 text-lg sm:text-xl font-bold text-on-surface break-words">
              <span className="text-on-surface-variant font-mono">
                {decodedOwner}
              </span>
              <span className="text-outline-variant font-mono">/</span>
              <span className="text-primary font-mono">{decodedRepo}</span>
              {meta.isPublic && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-surface-container text-outline">
                  Public
                </span>
              )}
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-2 max-w-2xl leading-relaxed">
              {meta.description || "No description provided for this repository."}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={githubRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono px-3 py-2 rounded-xl border border-surface-container hover:bg-surface-container-low text-on-surface inline-flex items-center gap-1.5 transition-colors"
            >
              <span>View on GitHub</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>

        {/* Verified GitHub Repository Facts */}
        <div className="flex flex-wrap gap-2 mt-4 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            ⭐ {meta.stars.toLocaleString()} stars
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            🔱 {meta.forks.toLocaleString()} forks
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            🐛 {meta.openIssuesCount.toLocaleString()} open issues
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            💻 {meta.language}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            📄 License: {meta.license}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            🌿 Branch: {meta.defaultBranch}
          </span>
        </div>
      </section>

      {/* Recommended Next Step — Near the Top */}
      <section className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-primary/20 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-bold uppercase font-mono">
                Starter Guide
              </span>
              <span className="text-[11px] font-mono text-outline">
                Based on files detected in {meta.defaultBranch}
              </span>
            </div>
            <h2 className="text-base font-bold text-on-surface">
              Recommended Next Step
            </h2>
            <p className="text-xs text-on-surface-variant leading-relaxed max-w-3xl">
              {meta.readme
                ? "Start by reading the README summary below, then inspect "
                : "Inspect "}
              <Link
                href={`${repoBase}/code?file=${encodeURIComponent(meta.recommendedStartFile)}`}
                className="font-mono text-primary font-semibold underline-offset-2 hover:underline break-all"
              >
                {meta.recommendedStartFile}
              </Link>
              {meta.contributingFile ? (
                <>
                  {" "}
                  or review the contribution guide at{" "}
                  <Link
                    href={`${repoBase}/code?file=${encodeURIComponent(meta.contributingFile)}`}
                    className="font-mono text-primary font-semibold underline-offset-2 hover:underline break-all"
                  >
                    {meta.contributingFile}
                  </Link>
                  .
                </>
              ) : topFolders.length > 0 ? (
                <>
                  {" "}
                  and browse key folders like{" "}
                  <span className="font-mono text-on-surface font-semibold">
                    {topFolders.map((f) => `${f.name}/`).join(", ")}
                  </span>
                  .
                </>
              ) : (
                "."
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <Link
              href={`${repoBase}/code`}
              className="px-4 py-2.5 bg-primary-container hover:bg-primary text-white text-center text-xs font-semibold rounded-xl transition-colors shadow-xs whitespace-nowrap"
            >
              Open in Code Explorer →
            </Link>
            <Link
              href={`${repoBase}/contributions`}
              className="px-4 py-2.5 bg-surface-container hover:bg-surface-container-high text-on-surface text-center text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
            >
              Browse Open Issues
            </Link>
          </div>
        </div>
      </section>

      {/* Main Content Grid: README Excerpt & Top-Level Structure */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* README Excerpt */}
        <section className="lg:col-span-7 bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-surface-container shadow-xs min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-on-surface">
              README Summary
            </h2>
            {meta.readme && (
              <a
                href={fullReadmeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-mono text-primary hover:underline inline-flex items-center gap-1"
              >
                <span>Read full README on GitHub</span>
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>

          {cleanReadmeExcerpt ? (
            <div className="text-xs sm:text-sm text-on-surface-variant bg-surface-container-low p-4 rounded-xl max-h-80 overflow-y-auto whitespace-pre-line leading-relaxed break-words">
              {cleanReadmeExcerpt}
            </div>
          ) : (
            <div className="p-5 bg-surface-container-low rounded-xl border border-dashed border-outline-variant text-xs text-on-surface-variant space-y-2">
              <div className="font-semibold text-on-surface">
                No README available
              </div>
              <p className="leading-relaxed">
                This repository does not include a readable README at the root.
                Use the Repository Structure list or{" "}
                <Link
                  href={`${repoBase}/code`}
                  className="text-primary font-semibold hover:underline"
                >
                  open Code Explorer
                </Link>{" "}
                to inspect source files directly.
              </p>
            </div>
          )}
        </section>

        {/* Repository Blueprint & Top-Level Modules */}
        <section className="lg:col-span-5 bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-surface-container shadow-xs min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-on-surface">
              Repository Blueprint
            </h2>
            <span className="text-[11px] font-mono text-outline">
              {meta.totalFiles > 0
                ? `${meta.totalFiles.toLocaleString()} files${meta.treeTruncated ? " (truncated)" : ""}`
                : "Tree summary unavailable"}
            </span>
          </div>

          {treeError ? (
            <div className="p-4 bg-error-container/20 border border-error/20 rounded-xl text-xs space-y-3">
              <p className="text-on-surface-variant">
                Could not load the file list ({treeError}). Repository overview
                details above are still available.
              </p>
              <button
                type="button"
                onClick={retryTreeOnly}
                disabled={retryingTree}
                className="px-3 py-1.5 bg-primary-container text-white text-xs font-semibold rounded-lg hover:bg-primary disabled:opacity-50"
              >
                {retryingTree ? "Retrying..." : "Retry File List"}
              </button>
            </div>
          ) : (
            <div className="bg-surface-container-low p-4 rounded-xl font-mono text-xs space-y-1.5 max-h-80 overflow-y-auto">
              {topLevelNodes.length > 0 ? (
                topLevelNodes.map((node) => {
                  const isRecommended = node.path === meta.recommendedStartFile;
                  return (
                    <div
                      key={node.path}
                      className="flex items-center justify-between gap-2 py-0.5 min-w-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span aria-hidden="true">
                          {node.type === "folder" ? "📁" : "📄"}
                        </span>
                        {node.type === "file" ? (
                          <Link
                            href={`${repoBase}/code?file=${encodeURIComponent(node.path)}`}
                            className={`truncate hover:underline ${
                              isRecommended
                                ? "text-primary font-semibold"
                                : "text-on-surface"
                            }`}
                          >
                            {node.name}
                          </Link>
                        ) : (
                          <span className="text-on-surface font-medium truncate">
                            {node.name}/
                          </span>
                        )}
                      </div>
                      {isRecommended && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-primary-fixed text-primary font-semibold shrink-0">
                          Start Here
                        </span>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-on-surface-variant italic">
                  No top-level files returned. Open Code Explorer to browse
                  available files.
                </div>
              )}
            </div>
          )}

          {/* Evidence checklist */}
          <div className="mt-4 pt-3 border-t border-surface-container flex flex-wrap gap-2 text-[11px] font-mono text-on-surface-variant">
            <span className="px-2 py-0.5 rounded bg-surface-container-low">
              {meta.readme ? "✓ README present" : "— No README"}
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container-low">
              {meta.contributingFile
                ? `✓ ${meta.contributingFile}`
                : "— No CONTRIBUTING file detected"}
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container-low">
              {meta.hasLicense ? `✓ ${meta.license} license` : "— No license metadata"}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
