import type { GitHubIssueItem } from "./github/client";
export const days = (date?: string) =>
  date && Number.isFinite(Date.parse(date))
    ? Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 86400000))
    : null;
export function classify(
  item: GitHubIssueItem,
  primary: string,
  paths: Set<string>,
) {
  const labels = (item.labels || [])
    .map((l) => (typeof l === "string" ? l : l.name || ""))
    .filter(Boolean);
  const age = days(item.created_at),
    idle = days(item.updated_at);
  const level = labels.some((l) =>
    /^(good first issue|easy|beginner|first timers only|difficulty: easy)$/i.test(
      l,
    ),
  )
    ? "Beginner"
    : labels.some((l) => /^(hard|advanced|complex)$/i.test(l))
      ? "Advanced"
      : "Unrated";
  const flags = [
    item.assignees?.length ? "Assigned" : "",
    item.locked ? "Locked" : "",
    labels.some((l) => /stale|blocked|wontfix|duplicate|invalid/i.test(l))
      ? "Check labels"
      : "",
    idle === null
      ? "Activity unknown"
      : idle >= 90
        ? "Stale"
        : idle >= 30
          ? "Inactive"
          : "",
  ].filter(Boolean);
  const language = labels
    .map((l) => l.replace(/^(lang|language):\s*/i, ""))
    .find((l) =>
      /^(python|typescript|javascript|rust|go|c\+\+|java|ruby|php|css|html|c|kotlin|swift)$/i.test(
        l,
      ),
    );
  const mentions = [
    ...new Set(
      (
        (item.title || "") +
        " " +
        (item.body || "").replace(/https?:\/\/\S+/g, "")
      ).match(/[\w@-]+(?:\/[\w.-]+)*\.[a-zA-Z]{1,8}\b/g) || [],
    ),
  ].slice(0, 6);
  return {
    number: item.number!,
    title: item.title!,
    labels,
    age,
    idle,
    level,
    flags,
    language: language || primary,
    inferred: !language,
    mentions: mentions.map((path) => ({ path, exists: paths.has(path) })),
  };
}
export type Candidate = ReturnType<typeof classify>;
export function pick(items: Candidate[]) {
  return items
    .filter((i) => !i.flags.length && i.level === "Beginner")
    .sort((a, b) => a.idle! - b.idle!)[0];
}
export function excerpts(content: string) {
  const lines = content.split(/\r?\n/);
  return Object.entries({
    Setup: /install|setup|virtualenv|venv|bootstrap|pnpm i\b/i,
    Tests:
      /pytest|npm (run )?test|make test|cargo test|go test|tox\b|vitest|jest|run.*test/i,
    Style:
      /lint|formatting|prettier|black\b|ruff|code style|style guide|pre-commit/i,
  })
    .map(([name, re]) => ({
      name,
      rows: lines
        .map((line, i) => ({ line: line.trim().slice(0, 220), n: i + 1 }))
        .filter((r) => re.test(r.line) && !r.line.startsWith("!["))
        .slice(0, 3),
    }))
    .filter((s) => s.rows.length);
}
