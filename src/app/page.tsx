"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const SAMPLE_REPOS = [
  { label: "pallets/flask", owner: "pallets", repo: "flask" },
  { label: "expressjs/express", owner: "expressjs", repo: "express" },
  { label: "pallets/click", owner: "pallets", repo: "click" },
];

const IDENTIFIER_REGEX = /^[a-zA-Z0-9_.-]+$/;

function validateAndParseRepoInput(rawInput: string): {
  owner?: string;
  repo?: string;
  error?: string;
} {
  const raw = rawInput.trim();
  if (!raw) {
    return {
      error:
        "Please enter a public GitHub URL (e.g. https://github.com/pallets/flask) or shorthand (owner/repo).",
    };
  }

  // Reject non-GitHub HTTP URLs explicitly
  if (/^https?:\/\//i.test(raw) && !/^https?:\/\/(www\.)?github\.com\//i.test(raw)) {
    return {
      error:
        "Only public github.com repository URLs are supported (e.g. https://github.com/pallets/flask).",
    };
  }

  const clean = raw
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/[?#].*$/, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");

  const parts = clean.split("/").filter(Boolean);
  if (parts.length < 2) {
    return {
      error:
        "Missing repository name. Enter both owner and repository (e.g. pallets/flask or https://github.com/pallets/flask).",
    };
  }

  const [owner, repo] = parts;
  if (
    !IDENTIFIER_REGEX.test(owner) ||
    !IDENTIFIER_REGEX.test(repo) ||
    owner === "." ||
    owner === ".." ||
    repo === "." ||
    repo === ".."
  ) {
    return {
      error:
        "Invalid owner or repository name. Use letters, numbers, dashes, underscores, or dots (e.g. pallets/flask).",
    };
  }

  return { owner, repo };
}

export default function HomePage() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = validateAndParseRepoInput(url);
    if (parsed.error || !parsed.owner || !parsed.repo) {
      setError(parsed.error || "Invalid repository URL.");
      return;
    }

    router.push(
      `/repository/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-20 text-center">
      <div className="inline-block px-3 py-1 rounded-full bg-surface-container-high text-primary text-xs font-mono mb-6">
        AI-Powered Repository Onboarding for Beginners
      </div>
      <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface mb-4">
        Understand any codebase.
        <br />
        <span className="text-primary-container">
          Find your first contribution.
        </span>
      </h1>
      <p className="text-on-surface-variant max-w-2xl mx-auto text-sm sm:text-base mb-8 leading-relaxed">
        PatchPilot turns unfamiliar open-source repositories into clear, guided
        learning paths. Explore real repository structure, inspect source code
        with plain-English AI explanations, and review open GitHub issues with
        tree-confirmed file links.
      </p>

      {/* Primary one-click demo action */}
      <div className="mb-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/repository/pallets/flask"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-container transition-colors shadow-xs"
        >
          <span>Try the Flask demo</span>
          <span aria-hidden="true">→</span>
        </Link>
        <span className="text-xs font-mono text-on-surface-variant">
          Opens <span className="text-on-surface font-semibold">pallets/flask</span> directly
        </span>
      </div>

      {/* Custom repository URL form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="max-w-2xl mx-auto text-left"
      >
        <label
          htmlFor="repo-url-input"
          className="block text-xs font-semibold text-on-surface mb-1.5"
        >
          Or inspect any public GitHub repository
        </label>
        <p id="repo-url-hint" className="text-xs text-on-surface-variant mb-2">
          Paste a GitHub URL (https://github.com/owner/repo) or shorthand (owner/repo).
        </p>

        <div className="bg-surface-container-lowest p-2 rounded-2xl border border-surface-container shadow-xs flex flex-col sm:flex-row gap-2">
          <input
            id="repo-url-input"
            name="repositoryUrl"
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError("");
            }}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={error ? "repo-url-error repo-url-hint" : "repo-url-hint"}
            aria-invalid={Boolean(error)}
            placeholder="https://github.com/pallets/flask"
            className="flex-1 min-w-0 px-4 py-2.5 bg-transparent text-sm sm:text-xs font-mono text-on-surface rounded-xl border border-transparent focus:border-primary-container"
          />
          <button
            type="submit"
            className="px-5 py-2.5 bg-primary-container hover:bg-primary text-white text-xs font-semibold rounded-xl transition-colors shadow-xs shrink-0"
          >
            Explore Repository →
          </button>
        </div>

        {error && (
          <div
            id="repo-url-error"
            role="alert"
            className="mt-2 px-3 py-2 rounded-xl bg-error-container/50 border border-error/30 text-xs text-error font-medium"
          >
            {error}
          </div>
        )}
      </form>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-xs text-on-surface-variant">
        <span className="font-mono text-outline">Quick examples:</span>
        {SAMPLE_REPOS.map((sample) => (
          <Link
            key={sample.label}
            href={`/repository/${sample.owner}/${sample.repo}`}
            className="px-3 py-1.5 rounded-lg bg-surface-container font-mono text-xs hover:text-primary transition-colors hover:bg-surface-container-high"
          >
            {sample.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
