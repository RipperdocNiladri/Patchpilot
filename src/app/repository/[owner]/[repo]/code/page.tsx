"use client";

import { useCallback, useEffect, useMemo, useRef, useState, use } from "react";
import Link from "next/link";
import { CodeExplanation, FileNode } from "@/types";
import {
  askFileQuestion,
  explainFile,
  fetchFileContent,
  fetchRepositoryOverview,
  fetchRepositoryTree,
  FileContentResponse,
  ApiError,
} from "@/lib/api";

function findNodeByPath(nodes: FileNode[], targetPath: string): FileNode | null {
  for (const node of nodes) {
    if (node.path === targetPath) return node;
    if (node.children) {
      const found = findNodeByPath(node.children, targetPath);
      if (found) return found;
    }
  }
  return null;
}

function findFirstFile(nodes: FileNode[], preferredPath?: string): string {
  if (preferredPath) {
    const match = findNodeByPath(nodes, preferredPath);
    if (match && match.type === "file") return match.path;
  }
  for (const node of nodes) {
    if (node.type === "file") return node.path;
    if (node.children) {
      const nested = findFirstFile(node.children);
      if (nested) return nested;
    }
  }
  return "";
}

function collectAncestorFolders(filePath: string): string[] {
  const parts = filePath.split("/");
  const folders: string[] = [];
  let acc = "";
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    folders.push(acc);
  }
  return folders;
}

function filterTreeNodes(nodes: FileNode[], query: string): FileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const filtered: FileNode[] = [];
  for (const node of nodes) {
    if (node.type === "file") {
      if (node.path.toLowerCase().includes(q)) {
        filtered.push(node);
      }
    } else if (node.children) {
      const matchingChildren = filterTreeNodes(node.children, q);
      if (matchingChildren.length > 0 || node.path.toLowerCase().includes(q)) {
        filtered.push({
          ...node,
          children: matchingChildren.length > 0 ? matchingChildren : node.children,
        });
      }
    }
  }
  return filtered;
}

export default function CodeExplorer({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const decodedOwner = decodeURIComponent(owner);
  const decodedRepo = decodeURIComponent(repo);

  const [tree, setTree] = useState<FileNode[]>([]);
  const [treeFilter, setTreeFilter] = useState<string>("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  const [activePath, setActivePath] = useState<string>("");
  const [fileData, setFileData] = useState<FileContentResponse | null>(null);
  const [explanation, setExplanation] = useState<CodeExplanation | null>(null);

  const [treeLoading, setTreeLoading] = useState<boolean>(true);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [explainLoading, setExplainLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [question, setQuestion] = useState<string>("");
  const [answer, setAnswer] = useState<{
    text: string;
    evidence?: string;
    filePath: string;
  } | null>(null);
  const [askLoading, setAskLoading] = useState<boolean>(false);
  const [askError, setAskError] = useState<string | null>(null);

  const fileAbortRef = useRef<AbortController | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);
  const fileRequestIdRef = useRef<number>(0);
  const askRequestIdRef = useRef<number>(0);

  const toggleFolder = (folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const requestExplanation = useCallback(
    async (
      targetPath: string,
      reqId: number,
      signal: AbortSignal
    ) => {
      setExplainLoading(true);
      setAiError(null);
      setExplanation(null);

      try {
        const exp = await explainFile(decodedOwner, decodedRepo, targetPath, signal);
        if (fileRequestIdRef.current !== reqId) return;
        setExplanation(exp);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (fileRequestIdRef.current !== reqId) return;
        setExplanation(null);
        if (err instanceof ApiError) {
          setAiError(err.detail);
        } else {
          setAiError(
            err instanceof Error ? err.message : "AI explanation unavailable."
          );
        }
      } finally {
        if (fileRequestIdRef.current === reqId) {
          setExplainLoading(false);
        }
      }
    },
    [decodedOwner, decodedRepo]
  );

  const selectFile = useCallback(
    async (path: string) => {
      if (!path) return;

      // Cancel any in-flight file/explain and Q&A requests
      if (fileAbortRef.current) fileAbortRef.current.abort();
      if (askAbortRef.current) askAbortRef.current.abort();

      const controller = new AbortController();
      fileAbortRef.current = controller;

      const reqId = ++fileRequestIdRef.current;
      askRequestIdRef.current += 1;

      // Immediately clear previous file state so stale data never appears under new file
      setActivePath(path);
      setFileData(null);
      setExplanation(null);
      setFileError(null);
      setAiError(null);
      setAnswer(null);
      setQuestion("");
      setAskError(null);
      setAskLoading(false);
      setFileLoading(true);
      setExplainLoading(false);

      // Expand ancestor folders in tree
      setExpandedFolders((prev) => {
        const next = new Set(prev);
        for (const folder of collectAncestorFolders(path)) {
          next.add(folder);
        }
        return next;
      });

      // 1. Fetch file content
      let loadedContent: FileContentResponse;
      try {
        loadedContent = await fetchFileContent(
          decodedOwner,
          decodedRepo,
          path,
          controller.signal
        );
        if (fileRequestIdRef.current !== reqId) return;
        setFileData(loadedContent);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (fileRequestIdRef.current !== reqId) return;
        setFileData(null);
        setFileError(
          err instanceof ApiError
            ? err.detail
            : err instanceof Error
              ? err.message
              : "Failed to load file content."
        );
        setFileLoading(false);
        setExplainLoading(false);
        return;
      } finally {
        if (fileRequestIdRef.current === reqId) {
          setFileLoading(false);
        }
      }

      // Skip AI request cleanly if binary or empty file
      if (loadedContent.isBinary) {
        setAiError(
          "Binary files (images, compiled assets, archives) cannot be explained as source code. Open on GitHub if you want to inspect the asset."
        );
        return;
      }
      if (!loadedContent.content.trim()) {
        setAiError("This file is empty, so there is no code to explain.");
        return;
      }

      // 2. Fetch AI explanation for this exact file
      await requestExplanation(path, reqId, controller.signal);
    },
    [decodedOwner, decodedRepo, requestExplanation]
  );

  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    setTreeError(null);
    try {
      const [treeData, metaData] = await Promise.all([
        fetchRepositoryTree(decodedOwner, decodedRepo),
        fetchRepositoryOverview(decodedOwner, decodedRepo).catch(() => null),
      ]);

      setTree(treeData);

      // Check URL ?file= param safely in client effect
      const requestedFile =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("file") || ""
          : "";

      const preferred =
        requestedFile && findNodeByPath(treeData, requestedFile)?.type === "file"
          ? requestedFile
          : metaData?.recommendedStartFile;

      const initialFile = findFirstFile(treeData, preferred);
      if (initialFile) {
        selectFile(initialFile);
      } else {
        // Expand top-level folders by default
        setExpandedFolders(
          new Set(treeData.filter((n) => n.type === "folder").map((n) => n.path))
        );
      }
    } catch (err) {
      setTree([]);
      setTreeError(
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to load repository file tree."
      );
    } finally {
      setTreeLoading(false);
    }
  }, [decodedOwner, decodedRepo, selectFile]);

  useEffect(() => {
    loadTree();
    return () => {
      if (fileAbortRef.current) fileAbortRef.current.abort();
      if (askAbortRef.current) askAbortRef.current.abort();
    };
  }, [loadTree]);

  const handleRetryExplanation = () => {
    if (!activePath || !fileData || fileData.isBinary || !fileData.content.trim()) {
      return;
    }
    if (fileAbortRef.current) fileAbortRef.current.abort();
    const controller = new AbortController();
    fileAbortRef.current = controller;
    const reqId = ++fileRequestIdRef.current;
    requestExplanation(activePath, reqId, controller.signal);
  };

  const handleAsk = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanQ = question.trim();
    if (!cleanQ || !activePath) return;

    if (askAbortRef.current) askAbortRef.current.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;
    const reqId = ++askRequestIdRef.current;
    const targetPath = activePath;

    setAskLoading(true);
    setAskError(null);
    setAnswer(null);

    try {
      const res = await askFileQuestion(
        decodedOwner,
        decodedRepo,
        targetPath,
        cleanQ,
        controller.signal
      );
      if (askRequestIdRef.current !== reqId) return;
      setAnswer({
        text: res.answer,
        evidence: res.evidence,
        filePath: res.filePath || targetPath,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (askRequestIdRef.current !== reqId) return;
      if (err instanceof ApiError) {
        setAskError(err.detail);
      } else {
        setAskError(
          err instanceof Error ? err.message : "Failed to get an answer."
        );
      }
    } finally {
      if (askRequestIdRef.current === reqId) {
        setAskLoading(false);
      }
    }
  };

  const visibleTree = useMemo(
    () => filterTreeNodes(tree, treeFilter),
    [tree, treeFilter]
  );

  const isFiltering = treeFilter.trim().length > 0;

  const renderTreeNodes = (nodes: FileNode[], depth = 0) => {
    return nodes.map((node) => {
      const isFile = node.type === "file";
      const isActive = node.path === activePath;

      if (!isFile) {
        const isOpen = isFiltering || expandedFolders.has(node.path);
        return (
          <div key={node.path} className="space-y-0.5">
            <button
              type="button"
              onClick={() => toggleFolder(node.path)}
              aria-expanded={isOpen}
              style={{ paddingLeft: `${depth * 12 + 4}px` }}
              className="w-full text-left text-on-surface-variant hover:bg-surface-container rounded-lg font-semibold flex items-center gap-1.5 py-1.5 pr-2 text-xs transition-colors"
            >
              <span aria-hidden="true" className="text-[10px] w-3 text-center">
                {isOpen ? "▾" : "▸"}
              </span>
              <span aria-hidden="true">📁</span>
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && node.children && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      return (
        <button
          key={node.path}
          type="button"
          onClick={() => selectFile(node.path)}
          aria-current={isActive ? "true" : undefined}
          style={{ paddingLeft: `${depth * 12 + 10}px` }}
          className={`w-full text-left py-1.5 px-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
            isActive
              ? "bg-primary-fixed text-primary font-bold"
              : "text-on-surface hover:bg-surface-container"
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span aria-hidden="true">📄</span>
            <span className="truncate">{node.name}</span>
          </div>
          {node.badge && (
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-primary-container text-white shrink-0">
              Start
            </span>
          )}
        </button>
      );
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* File tree sidebar */}
      <aside
        aria-label="Repository file tree"
        className="lg:col-span-3 bg-surface-container-lowest p-4 rounded-2xl border border-surface-container font-mono text-xs shadow-xs flex flex-col max-h-72 lg:max-h-[82vh] min-w-0"
      >
        <div className="font-bold text-on-surface mb-2 flex items-center justify-between gap-2">
          <span>Repository Tree</span>
          <span className="text-[10px] text-outline font-normal">
            {tree.length > 0 ? "Select a file" : ""}
          </span>
        </div>

        <div className="mb-3">
          <label htmlFor="tree-filter" className="sr-only">
            Filter files
          </label>
          <input
            id="tree-filter"
            type="search"
            value={treeFilter}
            onChange={(e) => setTreeFilter(e.target.value)}
            placeholder="Filter files (e.g. docs/, app.py)..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs text-on-surface"
          />
        </div>

        {treeLoading ? (
          <div className="py-8 text-center text-on-surface-variant flex flex-col items-center gap-2">
            <div
              role="progressbar"
              aria-label="Loading file tree"
              className="w-5 h-5 border-2 border-primary-container border-t-transparent rounded-full animate-spin"
            />
            <span className="text-[11px]">Loading tree...</span>
          </div>
        ) : treeError ? (
          <div className="p-3 bg-error-container/30 rounded-xl border border-error/30 space-y-2 text-[11px]">
            <div className="font-semibold text-error">Tree failed to load</div>
            <p className="text-on-surface-variant break-words">{treeError}</p>
            <button
              type="button"
              onClick={loadTree}
              className="px-3 py-1.5 bg-primary-container text-white font-semibold rounded-lg hover:bg-primary"
            >
              Retry Tree
            </button>
          </div>
        ) : visibleTree.length > 0 ? (
          <div className="overflow-y-auto space-y-0.5 pr-1 flex-1">
            {renderTreeNodes(visibleTree)}
          </div>
        ) : (
          <div className="text-on-surface-variant text-[11px] italic py-4">
            {isFiltering
              ? `No files matched "${treeFilter}".`
              : "No files found in this repository."}
          </div>
        )}
      </aside>

      {/* Main content: code and explanation */}
      <div className="lg:col-span-9 flex flex-col gap-6 min-w-0">
        {/* Active file bar */}
        <div className="bg-surface-container-lowest px-4 py-2.5 rounded-xl border border-surface-container flex flex-wrap items-center justify-between gap-2 font-mono text-xs shadow-xs min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-outline shrink-0">File:</span>
            <span className="font-semibold text-primary truncate">
              {activePath || "Select a file"}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href={`/repository/${encodeURIComponent(decodedOwner)}/${encodeURIComponent(decodedRepo)}/contributions`}
              className="text-[11px] text-on-surface-variant hover:text-primary transition-colors"
            >
              Contributions
            </Link>
            {fileData?.githubUrl && (
              <a
                href={fileData.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
              >
                GitHub ↗
              </a>
            )}
          </div>
        </div>

        {fileError && (
          <div
            role="alert"
            className="p-4 bg-error-container/30 text-on-surface text-xs rounded-xl border border-error/30 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold text-error">
                Unable to load {activePath || "file"}
              </div>
              <p className="text-on-surface-variant break-words">{fileError}</p>
            </div>
            {activePath && (
              <button
                type="button"
                onClick={() => selectFile(activePath)}
                className="px-3 py-1.5 bg-primary-container text-white text-xs font-semibold rounded-lg hover:bg-primary shrink-0"
              >
                Retry File
              </button>
            )}
          </div>
        )}

        {/* Code display block */}
        <div className="bg-[#0d1117] text-[#c9d1d9] p-4 rounded-2xl font-mono text-xs overflow-x-auto border border-[#30363d] shadow-xs max-h-96 min-w-0">
          {fileLoading ? (
            <div className="py-12 text-center text-gray-300 flex flex-col items-center gap-2">
              <div
                role="progressbar"
                aria-label="Fetching file source"
                className="w-5 h-5 border-2 border-primary-container border-t-transparent rounded-full animate-spin"
              />
              <span>Fetching source for {activePath}...</span>
            </div>
          ) : fileData ? (
            fileData.isBinary ? (
              <div className="py-8 text-center text-gray-300 space-y-2">
                <p>Binary file detected — raw text preview is unavailable.</p>
                {fileData.githubUrl && (
                  <a
                    href={fileData.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs text-primary-fixed hover:underline"
                  >
                    Inspect asset on GitHub ↗
                  </a>
                )}
              </div>
            ) : (
              <pre className="m-0 whitespace-pre leading-relaxed">
                {fileData.content || "// File is empty"}
              </pre>
            )
          ) : (
            <pre className="m-0 whitespace-pre leading-relaxed text-gray-400">
              {"// Select a file from the repository tree to inspect source code"}
            </pre>
          )}
        </div>

        {/* AI Explanation block */}
        <section className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl border border-surface-container shadow-xs min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-base font-bold text-on-surface">
                Explained Simply
              </h2>
              {activePath && (
                <span className="px-2 py-0.5 rounded-md bg-primary-fixed text-primary font-mono text-[11px] font-semibold break-all">
                  {explanation?.filePath || activePath}
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-surface-container text-outline font-mono text-[10px]">
                AI-generated guidance
              </span>
            </div>

            {explainLoading && (
              <div className="flex items-center gap-2 text-xs font-mono text-primary">
                <div
                  role="progressbar"
                  aria-label="Generating AI explanation"
                  className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin"
                />
                <span>Explaining {activePath}...</span>
              </div>
            )}
          </div>

          {aiError ? (
            <div className="p-4 bg-surface-container-low rounded-xl text-xs text-on-surface-variant border border-surface-container my-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-on-surface mb-1 flex items-center gap-1.5">
                  <span aria-hidden="true">ℹ️</span> AI Explanation Status
                </div>
                <p className="leading-relaxed break-words">{aiError}</p>
              </div>
              {fileData && !fileData.isBinary && fileData.content.trim() && (
                <button
                  type="button"
                  onClick={handleRetryExplanation}
                  disabled={explainLoading}
                  className="px-3 py-1.5 bg-primary-container text-white text-xs font-semibold rounded-lg hover:bg-primary disabled:opacity-50 shrink-0"
                >
                  Retry Explanation
                </button>
              )}
            </div>
          ) : explanation && explanation.filePath === activePath ? (
            <>
              <p className="text-xs sm:text-sm text-on-surface-variant mb-5 leading-relaxed">
                {explanation.summary}
              </p>

              {explanation.howItWorks && explanation.howItWorks.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                  {explanation.howItWorks.map((s) => (
                    <div
                      key={s.step}
                      className="p-3.5 bg-surface-container-low rounded-xl text-xs border border-surface-container/60 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-primary">
                          #{s.step} {s.title}
                        </span>
                        {s.lineRef && (
                          <span className="text-[10px] font-mono text-outline shrink-0">
                            {s.lineRef}
                          </span>
                        )}
                      </div>
                      <p className="text-on-surface-variant text-[11px] leading-relaxed break-words">
                        {s.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {explanation.keyBuildingBlocks &&
                explanation.keyBuildingBlocks.length > 0 && (
                  <div className="mb-6">
                    <h3 className="text-xs font-bold mb-2 font-mono uppercase text-outline">
                      Key Building Blocks
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {explanation.keyBuildingBlocks.map((block, i) => (
                        <div
                          key={i}
                          className="p-2.5 bg-surface-container-low rounded-lg text-xs min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="font-bold text-on-surface truncate">
                              {block.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-outline shrink-0">
                              {block.type}
                            </span>
                          </div>
                          <p className="text-on-surface-variant text-[11px] mt-1 break-words">
                            {block.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {explanation.jargonTerms && explanation.jargonTerms.length > 0 && (
                <div className="mb-6">
                  <h3 className="text-xs font-bold mb-2 font-mono uppercase text-outline">
                    Plain-English Definitions
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {explanation.jargonTerms.map((j, i) => (
                      <div
                        key={i}
                        className="p-2.5 bg-surface-container-low rounded-lg text-xs min-w-0"
                      >
                        <span className="font-bold text-primary">
                          {j.term}:{" "}
                        </span>
                        <span className="text-on-surface-variant text-[11px] break-words">
                          {j.definition}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            !explainLoading && (
              <p className="text-xs text-on-surface-variant italic mb-4">
                {fileLoading
                  ? "Waiting for file content..."
                  : "Select a source file to view a beginner-friendly explanation."}
              </p>
            )
          )}

          {/* Interactive Question Answering tied to activePath */}
          <form
            onSubmit={handleAsk}
            className="bg-surface-container-low p-4 rounded-xl flex flex-col gap-2 mt-4"
          >
            <label
              htmlFor="ask-file-question"
              className="text-xs font-bold text-on-surface"
            >
              Ask PatchPilot about{" "}
              {activePath ? (
                <span className="font-mono text-primary break-all">
                  {activePath}
                </span>
              ) : (
                "the selected file"
              )}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ask-file-question"
                name="question"
                type="text"
                value={question}
                disabled={!activePath || !fileData || fileData.isBinary}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.nativeEvent.isComposing) {
                    e.preventDefault();
                  }
                }}
                placeholder={
                  activePath
                    ? `Ask a question grounded in ${activePath}...`
                    : "Select a file first..."
                }
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-surface-container-lowest text-sm sm:text-xs text-on-surface border border-surface-container focus:border-primary-container disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  askLoading ||
                  !question.trim() ||
                  !activePath ||
                  !fileData ||
                  fileData.isBinary
                }
                className="px-5 py-2 bg-primary-container hover:bg-primary disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 shrink-0"
              >
                {askLoading ? (
                  <>
                    <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Thinking...</span>
                  </>
                ) : (
                  "Ask"
                )}
              </button>
            </div>

            {askError && (
              <div
                role="alert"
                className="p-2.5 bg-error-container/40 rounded-lg text-xs text-error font-mono mt-1 break-words"
              >
                {askError}
              </div>
            )}

            {answer && answer.filePath === activePath && (
              <div className="p-3 bg-surface-container-lowest rounded-lg text-xs text-on-surface font-mono mt-2 border border-surface-container whitespace-pre-wrap leading-relaxed break-words">
                <span className="text-primary font-bold block mb-1">
                  PatchPilot Answer (grounded in {answer.filePath}):
                </span>
                {answer.text}
                {answer.evidence && (
                  <span className="block mt-2 text-[11px] text-on-surface-variant">
                    Evidence: {answer.evidence}
                  </span>
                )}
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
