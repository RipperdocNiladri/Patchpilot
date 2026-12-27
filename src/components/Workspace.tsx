"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { pick, type Candidate, type excerpts } from "@/lib/discover";
import { Star, GitFork, Files, CircleDot, ArrowUpRight } from "lucide-react";
interface Data {
  branch: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  license?: string;
  archived?: boolean;
  files: number | null;
  warnings: string[];
  docs: { path: string; sections: ReturnType<typeof excerpts> }[];
  issues: Candidate[] | null;
}
export default function Workspace({
  params,
  list = false,
}: {
  params: Promise<{ owner: string; repo: string }>;
  list?: boolean;
}) {
  const { owner, repo } = use(params),
    id = owner + "/" + repo;
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [filters, filter] = useState<Record<string, string>>({});
  const base = "/repository/" + id,
    git = "https://github.com/" + id;
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    fail("");
    filter({});
    fetch("/api/discover/" + id, { signal: c.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.detail || "GitHub unavailable");
        if (c.signal.aborted) return;
        set(d);
        try {
          const history: string[] = JSON.parse(
            localStorage.getItem("pilot.history") || "[]",
          );
          localStorage.setItem(
            "pilot.history",
            JSON.stringify(
              [id, ...history.filter((x) => x !== id)].slice(0, 10),
            ),
          );
        } catch {}
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [id]);
  if (error)
    return (
      <section className="panel" role="alert">
        <h2>Couldn’t open this repository</h2>
        <p>{error}</p>
        <button className="cta" onClick={() => location.reload()}>
          Retry
        </button>{" "}
        <Link href="/">Choose another</Link>
      </section>
    );
  if (!data)
    return (
      <div className="panel" role="status">
        Checking GitHub for {id}…
      </div>
    );
  const all = data.issues || [];
  const visible = all.filter(
    (i) =>
      (!filters.Label || i.labels.includes(filters.Label)) &&
      (!filters.Language || i.language === filters.Language) &&
      (!filters.Difficulty || i.level === filters.Difficulty) &&
      (!filters.Age || (i.age !== null && i.age <= parseInt(filters.Age))),
  );
  const best = !data.archived && pick(visible);
  const guide = data.docs.find((d) => /contributing/i.test(d.path));
  const file = (path: string) =>
    git + "/blob/" + encodeURIComponent(data.branch) + "/" + path;
  function dropdown(key: string, options: string[]) {
    return (
      <label>
        {key}
        <select
          value={filters[key] || ""}
          onChange={(e) => filter({ ...filters, [key]: e.target.value })}
        >
          <option value="">All</option>
          {[...new Set(options)].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
    );
  }
  function issue(i: Candidate, start = false) {
    const url = git + "/issues/" + i.number;
    return (
      <article className={"panel " + (start ? "start" : "")} key={i.number}>
        {start && <small>Start here · PatchPilot suggestion</small>}
        <h3>
          <a href={url}>
            #{i.number} {i.title} ↗
          </a>
        </h3>
        <p>
          GitHub · {i.age ?? "?"}d old · updated {i.idle ?? "?"}d ago ·{" "}
          {i.language} ({i.inferred ? "repo default" : "label"})
        </p>
        <div className="row">
          {i.labels.map((l) => (
            <span className="chip" key={l}>
              {l}
            </span>
          ))}
          {i.flags.map((f) => (
            <b className="warn" key={f}>
              {f}
            </b>
          ))}
        </div>
        {start && (
          <p>
            Best match for a first patch because it has a beginner label, no
            assignee and the most recent update among eligible matches. Check
            the thread for work in progress.
          </p>
        )}
        <details open={start}>
          <summary>Contribution plan · {i.level} estimate</summary>
          <p>Possible files from issue text · verify scope</p>
          {i.mentions.length
            ? i.mentions.map((m) => (
                <div key={m.path}>
                  {m.exists ? (
                    <a href={file(m.path)}>{m.path} ↗ · path exists</a>
                  ) : (
                    m.path + " · unconfirmed"
                  )}
                </div>
              ))
            : "No file mentioned by name."}
          {[
            <a key="guide" href={guide ? file(guide.path) : base + "#setup"}>
              Read the contribution guidance
            </a>,
            <Link
              key="code"
              href={
                base +
                "/code" +
                (i.mentions.find((m) => m.exists)
                  ? "?file=" +
                    encodeURIComponent(i.mentions.find((m) => m.exists)!.path)
                  : "")
              }
            >
              Inspect relevant files
            </Link>,
            <Link key="tests" href={base + "#setup"}>
              Check setup and run the project tests
            </Link>,
            <a key="scope" href={url}>
              Ask maintainers if scope is unclear
            </a>,
          ].map((step, n) => (
            <label className="task" key={n}>
              <input type="checkbox" />
              {step}
            </label>
          ))}
          <Link href={"/feedback?issue=" + encodeURIComponent(url)}>
            Report a bad match →
          </Link>
        </details>
      </article>
    );
  }
  return (
    <>
      <small>
        <a href={git}>GitHub ↗</a> / {data.branch} / {data.language} /{" "}
        {data.license || "License unknown"}
      </small>
      <h1>{id}</h1>
      <p>{data.description}</p>
      <div className="row">
        <Link className="cta" href={list ? base : base + "/contributions"}>
          {list ? "Repository overview" : "Find contributions"}{" "}
          <ArrowUpRight size={16} />
        </Link>
        <Link className="btn" href={base + "/code"}>
          Explore code
        </Link>
      </div>
      {data.warnings.map((w) => (
        <p role="status" key={w}>
          {w}
        </p>
      ))}
      {data.archived && <strong>Archived · read only</strong>}
      {!list && (
        <div className="stats">
          {(
            [
              ["Stars", data.stars, Star],
              ["Forks", data.forks, GitFork],
              ["Files found", data.files, Files],
              ["Issues sampled", data.issues?.length, CircleDot],
            ] as const
          ).map(([name, v, Icon]) => (
            <div key={name}>
              <Icon size={18} />
              {name}
              <strong>{v?.toLocaleString() ?? "—"}</strong>
            </div>
          ))}
        </div>
      )}
      {list && (
        <>
          <h2>Open issues</h2>
          <Link href={base + "/plans"}>
            Detailed issue plans and AI guidance →
          </Link>
          <div className="row">
            {dropdown(
              "Label",
              all.flatMap((i) => i.labels),
            )}
            {dropdown(
              "Language",
              all.map((i) => i.language),
            )}
            {dropdown("Difficulty", ["Beginner", "Advanced", "Unrated"])}
            {dropdown("Age", ["7 days", "30 days", "90 days"])}
            <button className="btn" onClick={() => filter({})}>
              Reset
            </button>
          </div>
        </>
      )}
      <p>
        {visible.length} matches from the first 50 open GitHub records,
        excluding pull requests. <a href={git + "/issues"}>View all ↗</a>
      </p>
      {best ? (
        issue(best, true)
      ) : (
        <div className="panel">
          No active, unassigned beginner match in this sample.{" "}
          {list ? (
            "Try changing the filters or check GitHub."
          ) : (
            <a href="#setup">Review setup first →</a>
          )}
        </div>
      )}
      {list ? (
        visible.filter((i) => i !== best).map((i) => issue(i))
      ) : (
        <section id="setup">
          <h2>Developer setup</h2>
          <p>
            Matching lines from GitHub · review the original instructions before
            running commands.
          </p>
          {!guide && (
            <p>
              No CONTRIBUTING file found in the scanned locations.{" "}
              <a href={git}>Check the repository ↗</a>
            </p>
          )}
          {data.docs.map((d) => (
            <article key={d.path} className="panel">
              <h3>
                <a href={file(d.path)}>{d.path} ↗</a>
              </h3>
              {!d.sections.length && (
                <p>No setup excerpts available. Open the file above.</p>
              )}
              {d.sections.map((s) => (
                <div key={s.name}>
                  <b>{s.name}</b>
                  {s.rows.map((r) => (
                    <a
                      className="line"
                      key={r.n}
                      href={file(d.path) + "#L" + r.n}
                    >
                      L{r.n} · {r.line}
                    </a>
                  ))}
                </div>
              ))}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
