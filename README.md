[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/RipperdocNiladri/badge.svg)](https://hub.xerj.org/contributors/RipperdocNiladri)

# 🚀 PatchPilot

> **An AI-powered open-source onboarding assistant that helps first-time contributors explore GitHub repositories, understand source files, and plan focused first contributions.**

**Live Demo:** [https://patchpilot-livid.vercel.app/](https://patchpilot-livid.vercel.app/)

PatchPilot is built for students and first-time open-source contributors navigating unfamiliar GitHub codebases. It separates **verified GitHub repository facts**, **tree-confirmed file paths**, and **AI-generated guidance** so newcomers can learn faster without mistaking AI suggestions for maintainer commitments.

---

## 🎯 End-to-End Demo Flow

1. **One-Click Sample Demo (or Custom Repo Input)**: Click **Try the Flask demo** on the landing page to open [`pallets/flask`](https://github.com/pallets/flask) directly, or enter any public GitHub repository URL (`https://github.com/owner/repo` or `owner/repo`).
2. **Repository Overview**: Inspect verified GitHub facts (stars, forks, open issues, primary language, license, default branch), a readable plain-text README summary with a link to the full README on GitHub, top-level modules, and a suggested next step.
3. **Code Explorer**: Browse or filter the repository file tree, view decoded source files, request beginner-friendly **Explained Simply** breakdowns via Gemma AI (explicitly labeled with the active file path), and ask file-grounded questions.
4. **Contribution Candidates & Plans**: Inspect live open GitHub issues (including issue number, GitHub `open` status, and exact maintainer labels), review separated external **References**, see only **tree-confirmed Target Files** (or *"No confirmed target file"* when unresolved), and follow 2–4 issue-specific action steps.

---

## 🛠️ How GitHub Data & AI Fit Together

| Source | What It Provides | How PatchPilot Treats It |
|---|---|---|
| **GitHub REST API** | Repo metadata, README, recursive git tree, source files, open issues, issue state, and labels | Shown as verified repository facts (`good first issue` appears only when returned by GitHub) |
| **Tree Validator** | Checks file paths and filenames extracted from issue text or AI output against the analyzed branch tree | Confirms unique matching files with branch links; ambiguous bare filenames or external URLs are never listed as confirmed target files |
| **Gemma AI (`gemma-4-26b-a4b-it`)** | Plain-English file explanations, grounded file Q&A, and tailored issue action steps | Explicitly labeled as AI-generated guidance; falls back gracefully to issue-derived steps if unavailable |

---

## ⚠️ Current Scope & Recommendation Limits

- **Public GitHub repositories only**: Private repositories are not supported without a server-side token scoped to them.
- **Unauthenticated GitHub rate limits**: Without `GITHUB_TOKEN`, GitHub limits requests to 60/hour per IP. Large trees marked `truncated` by GitHub cannot confirm unmatched paths.
- **Issue & TODO scanning limits**: Inspects up to 30 open GitHub issues per page (excluding pull requests) and scans up to 5 source/documentation files for `TODO`/`FIXME` comments.
- **File existence ≠ edit guarantee**: A tree-confirmed file proves the path exists on the analyzed branch; contributors should still confirm scope in the GitHub issue thread.
- **Documentation & tests**: AI-generated steps and commit suggestions (`docs:`, `test:`, `fix:`) are starting guidance — always follow each project's `CONTRIBUTING` guide before opening a PR.

---

## 🏗️ Architecture & Tech Stack

- **Framework**: [Next.js 15 App Router](https://nextjs.org/) (React 19, TypeScript, Tailwind CSS)
- **Server API Routes** (`src/app/api/*`): Unified Next.js Route Handlers calling the GitHub REST API and Google Generative Language API (Gemma) using server-side credentials
- **Testing**: [Vitest](https://vitest.dev/) unit & route handler regression suite
- **Hosting**: [Vercel](https://vercel.com/) (single project at the repository root)

```text
User Browser
  │
  ▼
Next.js App Router UI (src/app/)
  │  (Same-origin requests: /api/*)
  ▼
Next.js Server Route Handlers (src/app/api/*)
  │
  ├──► GitHub REST API (Metadata, README, Git Tree, File Contents, Issues)
  │
  └──► Gemma API (File Explanations, File Q&A, Issue-Specific Contribution Plans)
```

---

## 📁 Repository Structure

```text
Patchpilot/
├── public/
│   └── robots.txt
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── health/route.ts
│   │   │   ├── repositories/[owner]/[repo]/
│   │   │   │   ├── route.ts              # Repository metadata & README URL
│   │   │   │   ├── tree/route.ts         # Recursive filtered file tree
│   │   │   │   ├── files/route.ts        # Decoded file content
│   │   │   │   └── contributions/route.ts
│   │   │   ├── analysis/
│   │   │   │   ├── explain/route.ts      # POST: File explanation
│   │   │   │   └── ask/route.ts          # POST: Grounded file Q&A
│   │   │   └── contributions/
│   │   │       ├── [owner]/[repo]/route.ts
│   │   │       └── plan/route.ts         # POST: Issue-specific plan + tree check
│   │   ├── repository/[owner]/[repo]/
│   │   │   ├── page.tsx                  # Overview page
│   │   │   ├── code/page.tsx             # Code Explorer page
│   │   │   └── contributions/page.tsx    # Contributions page
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx                      # Landing page + Flask 1-click demo
│   ├── components/
│   │   └── Header.tsx
│   ├── data/
│   │   └── demo-repository.ts
│   ├── lib/
│   │   ├── ai/                           # Gemma client, prompts & analysis service
│   │   ├── contributions/                # URL parsing, tree validation & issue planner
│   │   ├── github/                       # GitHub REST client & repository service
│   │   ├── text/readme.ts                # Safe plain-text README excerpt formatter
│   │   ├── api.ts                        # Same-origin typed API client
│   │   ├── env.ts                        # Server-side config
│   │   └── validation.ts                 # Identifier, path & payload validation
│   └── types/index.ts
├── tests/                                # Vitest regression & unit tests
├── .env.example
├── package.json
└── README.md
```

---

## 💻 Local Setup & Verification Commands

### Prerequisites
- **Node.js 20+** (tested on Node.js 24) & **npm**

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy the environment template
cp .env.example .env.local
# (On PowerShell: Copy-Item .env.example .env.local)

# 3. Start the full-stack Next.js app (UI + /api/* routes)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Environment Variables

Configure these in `.env.local` locally or in **Vercel → Project Settings → Environment Variables** (never commit secrets or prefix private keys with `NEXT_PUBLIC_`):

| Variable | Scope | Required | Description |
|---|---|---|---|
| `GEMMA_API_KEY` | Server-only | Recommended | Google AI Studio / Generative Language API key for Code Explorer explanations, Q&A, and AI contribution plans |
| `GEMMA_MODEL` | Server-only | Optional | Model identifier (defaults to `gemma-4-26b-a4b-it`) |
| `GITHUB_TOKEN` | Server-only | Optional | GitHub Personal Access Token to raise API rate limits from 60 to 5,000 requests/hour |
| `NEXT_PUBLIC_APP_ENV` | Public | Optional | Environment label (`development` / `production`) |

### Lint, Type-Check, Test & Build Commands

```bash
npm run lint
npm run type-check
npm test
npm run build
```

---

## ☁️ Deploying on Vercel

1. Import this repository in **[Vercel](https://vercel.com/new)** with the **Root Directory** set to `.` (repository root) and **Framework Preset** set to **Next.js**.
2. Set `GEMMA_API_KEY`, `GEMMA_MODEL` (`gemma-4-26b-a4b-it`), and optionally `GITHUB_TOKEN` in **Environment Variables**.
3. Deploy — both the Next.js frontend and `/api/*` Route Handlers run on the same origin without needing a separate backend deployment or `NEXT_PUBLIC_API_BASE_URL`.

---

## 🤖 Acknowledgments

- Developed with **[Google Antigravity](https://antigravity.google/)** and initial UI/UX exploration via **[Stitch](https://stitch.withgoogle.com/)**.
- Built for newcomers who want to understand more, learn faster, and contribute with confidence. 💜
