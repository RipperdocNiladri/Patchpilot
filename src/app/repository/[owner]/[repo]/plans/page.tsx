"use client";

import { useCallback, useEffect, useRef, useState, use } from "react";
import Link from "next/link";
import { ContributionOpportunity } from "@/types";
import {
  fetchContributions,
  fetchContributionPlan,
  ApiError,
} from "@/lib/api";

export default function ContributionsPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const decodedOwner = decodeURIComponent(owner);
  const decodedRepo = decodeURIComponent(repo);
  const repoBase = `/repository/${encodeURIComponent(decodedOwner)}/${encodeURIComponent(decodedRepo)}`;

  const [opportunities, setOpportunities] = useState<ContributionOpportunity[]>(
    []
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [planLoadingId, setPlanLoadingId] = useState<string | null>(null);
  const [planBanner, setPlanBanner] = useState<string | null>(null);

  const planAbortRef = useRef<AbortController | null>(null);
  const planReqIdRef = useRef<number>(0);

  const selected =
    opportunities.find((o) => o.id === selectedId) ?? opportunities[0] ?? null;

  const enhanceIssuePlan = useCallback(
    async (op: ContributionOpportunity) => {
      if (!op.issueNumber) {
        setPlanLoadingId(null);
        setPlanBanner(null);
        return;
      }

      if (planAbortRef.current) planAbortRef.current.abort();
      const controller = new AbortController();
      planAbortRef.current = controller;
      const reqId = ++planReqIdRef.current;

      setPlanLoadingId(op.id);
      setPlanBanner(null);

      try {
        const res = await fetchContributionPlan(
          {
            owner: decodedOwner,
            repo: decodedRepo,
            issueNumber: op.issueNumber,
            title: op.title,
            body: op.bodyExcerpt ?? op.description,
            labels: op.githubLabels ?? [],
            issueState: op.issueState ?? "open",
            issueUrl: op.issueUrl,
          },
          controller.signal
        );
        if (planReqIdRef.current !== reqId) return;

        setOpportunities((prev) =>
          prev.map((item) =>
            item.id === op.id
              ? {
                  ...item,
                  ...res.opportunity,
                  id: item.id,
                  planSource: res.planSource,
                  fallbackReason: res.fallbackReason,
                }
              : item
          )
        );
        if (res.planSource === "fallback" && res.fallbackReason) {
          setPlanBanner(res.fallbackReason);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (planReqIdRef.current !== reqId) return;
        const msg =
          err instanceof ApiError
            ? err.detail
            : err instanceof Error
              ? err.message
              : "AI plan request failed.";
        setPlanBanner(
          `Personalized AI plan unavailable (${msg}). Showing basic fallback derived from GitHub issue data.`
        );
      } finally {
        if (planReqIdRef.current === reqId) {
          setPlanLoadingId(null);
        }
      }
    },
    [decodedOwner, decodedRepo]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setPlanBanner(null);
    try {
      const opps = await fetchContributions(decodedOwner, decodedRepo);
      setOpportunities(opps);
      if (opps.length > 0) {
        setSelectedId(opps[0].id);
        if (opps[0].issueNumber) {
          enhanceIssuePlan(opps[0]);
        }
      } else {
        setSelectedId(null);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else if (err instanceof Error) {
        setError(err.message || "Failed to load contribution opportunities.");
      } else {
        setError(
          "An unexpected error occurred while finding contribution opportunities."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [decodedOwner, decodedRepo, enhanceIssuePlan]);

  useEffect(() => {
    loadData();
    return () => {
      if (planAbortRef.current) planAbortRef.current.abort();
    };
  }, [loadData]);

  const handleSelectOpportunity = (op: ContributionOpportunity) => {
    setSelectedId(op.id);
    setPlanBanner(op.fallbackReason || null);
    if (op.issueNumber && op.planSource !== "ai") {
      enhanceIssuePlan(op);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col items-center justify-center min-h-[50vh] gap-4">
        <div
          role="progressbar"
          aria-label="Loading contribution opportunities"
          className="w-8 h-8 border-2 border-primary-container border-t-transparent rounded-full animate-spin"
        />
        <div className="text-sm font-mono text-on-surface-variant text-center">
          Inspecting open issues and repository tree for{" "}
          <span className="font-bold text-on-surface">
            {decodedOwner}/{decodedRepo}
          </span>
          ...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div
          role="alert"
          className="bg-error-container/30 border border-error/30 rounded-2xl p-6 text-center"
        >
          <h1 className="text-error font-bold text-sm mb-2">
            Unable to load GitHub issues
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
              href={repoBase}
              className="px-4 py-2 bg-surface-container text-on-surface text-xs font-semibold rounded-xl hover:bg-surface-container-high transition-colors"
            >
              Back to Overview
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (opportunities.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-surface-container-lowest p-8 rounded-2xl border border-surface-container shadow-xs">
          <div className="text-3xl mb-3" aria-hidden="true">
            🔍
          </div>
          <h1 className="text-lg font-bold text-on-surface mb-2">
            No Open Issues or Source Candidates Found
          </h1>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto mb-6 leading-relaxed">
            GitHub returned no open issues and our quick scan of top source
            files found no TODO/FIXME notes in {decodedOwner}/{decodedRepo}.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href={`${repoBase}/code`}
              className="px-4 py-2 bg-primary-container text-white text-xs font-semibold rounded-xl hover:bg-primary transition-colors"
            >
              Explore Code Instead →
            </Link>
            <a
              href={`https://github.com/${encodeURIComponent(decodedOwner)}/${encodeURIComponent(decodedRepo)}/issues`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 bg-surface-container text-on-surface text-xs font-semibold rounded-xl hover:bg-surface-container-high transition-colors"
            >
              View All GitHub Issues ↗
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Opportunities list on the left */}
      <div className="lg:col-span-6 flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-on-surface">
            Contribution Candidates
          </h1>
          <span className="text-xs font-mono text-outline">
            {opportunities.length} item{opportunities.length === 1 ? "" : "s"}{" "}
            found
          </span>
        </div>

        <p className="text-xs text-on-surface-variant">
          GitHub issue numbers, states, and labels reflect live repository data.
          Target files are only shown when confirmed in the repository tree.
        </p>

        <div className="space-y-3">
          {opportunities.map((op) => {
            const isSelected = selected?.id === op.id;
            const ghLabels = op.githubLabels || [];
            const issueStatus = op.issueState || (op.issueUrl ? "open" : "");

            return (
              <button
                key={op.id}
                type="button"
                onClick={() => handleSelectOpportunity(op)}
                aria-pressed={isSelected}
                className={`w-full text-left p-4 sm:p-5 rounded-2xl border transition-all shadow-xs min-w-0 ${
                  isSelected
                    ? "bg-surface-container-lowest ring-2 ring-primary-container border-transparent"
                    : "bg-surface-container-lowest border-surface-container hover:border-outline-variant"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono mb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface font-semibold">
                      {op.sourceBadge.label}
                    </span>
                    {issueStatus && (
                      <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold uppercase">
                        {issueStatus}
                      </span>
                    )}
                    {ghLabels.slice(0, 3).map((lbl) => (
                      <span
                        key={lbl}
                        className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-semibold"
                      >
                        {lbl}
                      </span>
                    ))}
                    {op.issueUrl && ghLabels.length === 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-surface-container-low text-outline">
                        No GitHub labels
                      </span>
                    )}
                  </div>
                  <span className="text-outline shrink-0">
                    {op.difficultySource === "github-label"
                      ? op.difficulty
                      : `${op.difficulty} (${op.difficultySource === "ai-suggestion" ? "AI" : "suggested"})`}
                  </span>
                </div>

                <h2 className="text-sm font-bold text-on-surface leading-snug break-words">
                  {op.title}
                </h2>
                <p className="text-xs text-on-surface-variant mt-1.5 line-clamp-2 leading-relaxed break-words">
                  {op.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Detail panel on the right */}
      <aside
        aria-label="Selected contribution blueprint"
        className="lg:col-span-6 bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-surface-container shadow-xs flex flex-col gap-5 lg:sticky lg:top-20 lg:max-h-[85vh] lg:overflow-y-auto min-w-0"
      >
        {selected ? (
          <>
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono text-outline uppercase font-semibold">
                    Contribution Plan
                  </span>
                  {selected.issueNumber && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface font-semibold">
                      GitHub #{selected.issueNumber}
                    </span>
                  )}
                  {selected.issueState && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container font-semibold uppercase">
                      {selected.issueState}
                    </span>
                  )}
                </div>

                {selected.issueUrl && (
                  <a
                    href={selected.issueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary font-mono hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>View Issue on GitHub</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                )}
              </div>

              <h2 className="text-base font-bold text-on-surface leading-snug break-words">
                {selected.title}
              </h2>

              {/* Exact GitHub labels + AI-assessed difficulty clearly separated */}
              <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-mono">
                {selected.githubLabels && selected.githubLabels.length > 0 ? (
                  selected.githubLabels.map((lbl) => (
                    <span
                      key={lbl}
                      className="px-2 py-0.5 rounded bg-primary-fixed text-primary font-semibold"
                    >
                      GitHub label: {lbl}
                    </span>
                  ))
                ) : (
                  <span className="px-2 py-0.5 rounded bg-surface-container-low text-outline">
                    GitHub labels: None
                  </span>
                )}

                <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
                  {selected.difficultySource === "github-label"
                    ? `Difficulty: ${selected.difficulty} (from GitHub label)`
                    : selected.difficultySource === "ai-suggestion"
                      ? `Suggested level: ${selected.difficulty} (AI guidance)`
                      : `Suggested level: ${selected.difficulty} (heuristic)`}
                </span>
              </div>
            </div>

            {/* Plan Source / AI Status Banner */}
            {planLoadingId === selected.id ? (
              <div className="p-3 bg-surface-container-low rounded-xl border border-surface-container flex items-center gap-2 text-xs font-mono text-primary">
                <div
                  role="progressbar"
                  aria-label="Generating personalized plan"
                  className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0"
                />
                <span>
                  Tailoring issue-specific plan for #{selected.issueNumber}...
                </span>
              </div>
            ) : planBanner || selected.fallbackReason ? (
              <div className="p-3 bg-tertiary-fixed/25 rounded-xl border border-tertiary-fixed text-xs text-on-surface flex flex-wrap items-center justify-between gap-2">
                <span className="break-words min-w-0">
                  {planBanner || selected.fallbackReason}
                </span>
                {selected.issueNumber && (
                  <button
                    type="button"
                    onClick={() => enhanceIssuePlan(selected)}
                    className="px-2.5 py-1 bg-surface-container-lowest border border-surface-container rounded-lg text-[11px] font-semibold text-primary hover:bg-surface-container shrink-0"
                  >
                    Retry AI Plan
                  </button>
                )}
              </div>
            ) : null}

            {/* Why this might suit a beginner */}
            <div className="p-3.5 bg-surface-container-low rounded-xl text-xs border border-surface-container/60 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-on-surface">
                  Why this might suit a beginner
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-container text-outline">
                  {selected.planSource === "ai"
                    ? "AI-generated guidance"
                    : selected.isGoodFirstIssue
                      ? "GitHub fact + fallback"
                      : "Heuristic guidance"}
                </span>
              </div>
              <p className="text-on-surface-variant leading-relaxed break-words">
                {selected.whyBeginner || selected.whyItMatters}
              </p>
            </div>

            {/* Target Files (strictly tree-validated) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase font-mono text-outline">
                  Target Files
                </h3>
                {selected.analyzedRef && (
                  <span className="text-[10px] font-mono text-outline">
                    Checked against branch &apos;{selected.analyzedRef}&apos;
                  </span>
                )}
              </div>

              {selected.targetFiles && selected.targetFiles.length > 0 ? (
                <div className="space-y-1.5">
                  {selected.targetFiles.map((tf, i) => (
                    <div
                      key={`${tf.path}-${i}`}
                      className="p-2.5 bg-surface-container-low rounded-lg text-xs font-mono flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                    >
                      <div className="min-w-0">
                        {tf.githubUrl ? (
                          <a
                            href={tf.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary font-semibold hover:underline break-all"
                          >
                            {tf.path} ↗
                          </a>
                        ) : (
                          <span className="text-primary font-semibold break-all">
                            {tf.path}
                          </span>
                        )}
                        <div className="text-[10px] text-outline mt-0.5">
                          {tf.lines}
                        </div>
                      </div>
                      <Link
                        href={`${repoBase}/code?file=${encodeURIComponent(tf.path)}`}
                        className="text-[11px] text-on-surface-variant hover:text-primary shrink-0"
                      >
                        Inspect in Explorer
                      </Link>
                    </div>
                  ))}
                  <p className="text-[11px] text-on-surface-variant">
                    Confirmed in the repository tree on &apos;
                    {selected.analyzedRef || "main"}&apos; — file existence does
                    not guarantee the issue requires editing it.
                  </p>
                </div>
              ) : (
                <div className="p-3 bg-surface-container-low rounded-xl border border-dashed border-outline-variant text-xs space-y-1.5">
                  <div className="font-semibold text-on-surface font-mono">
                    No confirmed target file
                  </div>
                  <p className="text-on-surface-variant text-[11px] leading-relaxed">
                    {selected.treeStatus === "unavailable"
                      ? "The repository tree could not be loaded to verify file paths."
                      : selected.treeStatus === "incomplete"
                        ? "The GitHub tree response was truncated and no file path could be confirmed."
                        : "No unique repository file path was confirmed from the issue details."}
                  </p>
                </div>
              )}

              {selected.unconfirmedPaths &&
                selected.unconfirmedPaths.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-on-surface-variant pl-4 list-disc">
                    {selected.unconfirmedPaths.map((hint, idx) => (
                      <li key={idx} className="break-words">
                        <span className="font-mono text-on-surface">
                          {hint.candidate}
                        </span>
                        : {hint.note}
                      </li>
                    ))}
                  </ul>
                )}
            </div>

            {/* External References (separated from Target Files) */}
            {selected.references && selected.references.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase font-mono text-outline">
                  References
                </h3>
                <ul className="space-y-1.5">
                  {selected.references.map((ref, i) => (
                    <li
                      key={i}
                      className="p-2.5 bg-surface-container-low rounded-lg text-xs font-mono min-w-0"
                    >
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline break-all"
                      >
                        {ref.url} ↗
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Issue-Specific Steps */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase font-mono text-outline">
                  Action Plan
                </h3>
                <span className="text-[10px] font-mono text-outline">
                  {selected.planSource === "ai"
                    ? "AI-personalized steps"
                    : "Issue-derived steps"}
                </span>
              </div>
              <ol className="space-y-2 list-none p-0 m-0">
                {selected.steps.map((st) => (
                  <li
                    key={st.stepNumber}
                    className="text-xs p-3 bg-surface rounded-xl border border-surface-container/60 min-w-0"
                  >
                    <div className="flex items-start gap-1.5">
                      <span className="font-bold text-primary shrink-0">
                        Step {st.stepNumber}:
                      </span>
                      <span className="text-on-surface font-medium leading-relaxed break-words">
                        {st.instruction}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* Secondary Git Workflow Helper */}
            {selected.gitCommands && (
              <details className="bg-surface-container-low rounded-xl border border-surface-container p-3 text-xs">
                <summary className="cursor-pointer font-mono font-semibold text-on-surface-variant hover:text-on-surface">
                  Optional Git commands ({selected.suggestedBranchName})
                </summary>
                <div className="mt-2.5 space-y-2 font-mono text-[11px]">
                  <pre className="p-2 bg-surface-container-lowest rounded-lg text-primary overflow-x-auto border border-surface-container">
                    {selected.gitCommands.cloneCommand}
                  </pre>
                  <pre className="p-2 bg-surface-container-lowest rounded-lg text-primary overflow-x-auto border border-surface-container">
                    {selected.gitCommands.branchCommand}
                  </pre>
                  <pre className="p-2 bg-surface-container-lowest rounded-lg text-primary overflow-x-auto border border-surface-container">
                    {selected.gitCommands.commitCommand}
                  </pre>
                </div>
              </details>
            )}

            <div className="p-3 bg-tertiary-fixed/30 rounded-xl text-xs text-tertiary border border-tertiary-fixed break-words">
              <strong>Maintainer Tip:</strong> {selected.maintainerTip}
            </div>
          </>
        ) : (
          <div className="text-xs text-on-surface-variant italic py-8 text-center">
            Select an opportunity from the list to inspect its plan.
          </div>
        )}
      </aside>
    </div>
  );
}

