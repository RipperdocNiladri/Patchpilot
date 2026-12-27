"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Github,
  ArrowRight,
  ArrowUpRight,
  FlaskConical,
  Box,
  Terminal,
  Send,
} from "lucide-react";
export default function Home() {
  const router = useRouter(),
    [error, set] = useState("");
  return (
    <>
      <div className="hero">
        <div className="art" aria-hidden="true">
          <svg viewBox="0 0 400 340" fill="none">
            <circle cx="232" cy="175" r="130" fill="#ffffff55" />
            <circle
              cx="232"
              cy="175"
              r="108"
              stroke="#175346"
              strokeDasharray="2 7"
            />
            <circle cx="246" cy="151" r="72" fill="#dcfa83" />
            <path
              d="M-10 285 Q140 325 152 216 C164 130 49 202 124 242 Q195 280 260 120"
              stroke="#17332e"
              strokeWidth="2"
              strokeDasharray="6 6"
            />
            <path
              d="M161 118L326 47 264 215 226 143Z"
              fill="white"
              stroke="#112b28"
              strokeLinejoin="round"
              strokeWidth="4"
            />
            <path d="M226 143L326 47 205 131 214 177Z" fill="#132e2a" />
            <path
              d="M92 98h26m-13-13v26M324 236h34m-17-17v34M180 40h16m-8-8v16"
              stroke="#15322c"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle
              cx="97"
              cy="282"
              r="9"
              fill="#ffab89"
              stroke="#102d26"
              strokeWidth="3"
            />
          </svg>
        </div>
        <small>
          <Send size={15} /> Contributor workspace
        </small>
        <h1>
          Find your first
          <br />
          open-source issue.
        </h1>
        <p>
          Explore a public GitHub repo, check the setup steps and find an issue
          you can take on.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get("repo"))
              .trim()
              .replace(/^https?:\/\/github\.com\//i, "")
              .replace(/\/$/, "")
              .replace(/\.git$/i, "");
            if (
              !/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(value) ||
              /^\.+$/.test(value.split("/")[1])
            )
              return set("Enter a GitHub URL or owner/repository.");
            router.push("/repository/" + value);
          }}
        >
          <Github />
          <input
            name="repo"
            aria-label="Public GitHub repository"
            placeholder="github.com/owner/repository"
          />
          <button className="cta">
            Explore repo <ArrowRight size={17} />
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        <Link className="sample" href="/repository/pallets/flask">
          Try the Flask demo <ArrowUpRight size={16} />
        </Link>
      </div>
      <h2>Explore repositories</h2>
      <div className="grid3">
        {(
          [
            [
              "pallets/flask",
              "Python",
              "Build web apps with a lightweight Python framework.",
              FlaskConical,
            ],
            [
              "expressjs/express",
              "JavaScript",
              "Explore routing and middleware for Node.js.",
              Box,
            ],
            [
              "pallets/click",
              "Python",
              "Create command-line tools with Python.",
              Terminal,
            ],
          ] as const
        ).map(([name, lang, desc, Icon]) => (
          <Link
            key={String(name)}
            className="panel project"
            href={"/repository/" + name}
          >
            <div className="row">
              <i>
                <Icon />
              </i>
              <span className="grow" />
              <ArrowUpRight />
            </div>
            <h3>{String(name)}</h3>
            <p>{String(desc)}</p>
            <b>● &nbsp;{String(lang)}</b>
          </Link>
        ))}
      </div>
    </>
  );
}
