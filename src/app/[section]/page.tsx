import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Account from "@/components/Account";
const pages: Record<string, string[]> = {
  about: [
    "About PatchPilot",
    "PatchPilot helps new contributors choose a manageable first patch. Built by Niladri Pal.",
    "https://github.com/RipperdocNiladri/Patchpilot",
  ],
  features: [
    "Features",
    "Check setup excerpts against the original files. Filter GitHub issues by label, age, language and estimated difficulty. Search the file tree and request a code explanation.",
    "/repository/pallets/flask",
  ],
  "how-it-works": [
    "How it works",
    "GitHub supplies metadata, document lines, issue activity and labels. Results may be cached for several minutes. We scan up to four setup files at the root, docs or .github and sample 50 open records before removing pull requests.",
    "PatchPilot estimates difficulty from labels. Repository language is a fallback. Inactive means 30 days without updates and stale means 90. Assigned, locked, flagged and inactive issues are skipped for recommendations. A matching path proves existence only.",
    "AI explanations and plans may be wrong. Confirm with the linked source. If AI fails, use the checklist and GitHub files. Large trees and long files may be incomplete.",
    "/feedback",
  ],
  pricing: [
    "Pricing",
    "Public repository exploration is free in this version. No payment details are collected. GitHub and AI usage limits apply.",
    "/",
  ],
  faq: [
    "FAQ",
    "Do I need an account? No. Public projects work as a guest.",
    "Why no suggestion? A sample can contain only pull requests or lack active, unassigned beginner issues. Check the full GitHub list.",
    "/how-it-works",
  ],
  blog: [
    "Field notes · Before your first PR",
    "Start with a reproducible example. Record the expected result and what happened instead. Run the smallest relevant test before editing so you can tell existing failures apart from regressions.",
    "/onboarding",
  ],
  resources: [
    "Contributor resources",
    "Learn how to find a project, discuss scope and submit a pull request.",
    "https://opensource.guide/how-to-contribute/",
    "/how-it-works",
    "/onboarding",
  ],
  "case-studies": [
    "Walkthrough · Flask",
    "Open Flask, compare the setup excerpts with CONTRIBUTING, then search the code explorer for app.py. Check its imports against the explanation before proposing a change.",
    "/repository/pallets/flask",
  ],
  testimonials: [
    "Contributor experiences",
    "No verified stories have been published yet. Share what worked and what got in your way.",
    "/feedback",
  ],
  privacy: [
    "Privacy",
    "This browser stores your theme and last ten opened project names. Clear history in Settings. Optional login stores a signed GitHub username cookie for one day. We discard the OAuth token after reading your profile.",
    "Our server requests public data from GitHub. AI features send source excerpts, questions or issue details to Google for processing. Never enter secrets. Hosting logs may include request URLs and errors. Reports submitted on GitHub are public.",
    "/settings",
  ],
  terms: [
    "Terms of use",
    "Use public repositories only. Respect project licenses and maintainers’ rules. Review all suggestions and scripts before using them. Availability and recommendation accuracy are not guaranteed. Do not automate bulk requests or submit sensitive data.",
    "/privacy",
  ],
  maintenance: [
    "Temporarily unavailable",
    "If a service is unavailable, continue in GitHub or retry from the workspace.",
    "/",
  ],
  onboarding: [
    "Your first contribution",
    "1. Open a project and read its contribution guide.",
    "2. Check for an active beginner issue. Read the latest discussion and confirm scope.",
    "3. Inspect the relevant files, reproduce the issue and run the tests. Keep your patch focused.",
    "/repository/pallets/flask",
  ],
  contact: [
    "Contact",
    "For public project questions or bugs, open a GitHub issue. Leave out private details.",
    "https://github.com/RipperdocNiladri/Patchpilot/issues/new",
  ],
};
export default async function Section({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ issue?: string; failed?: string }>;
}) {
  const { section } = await params;
  if (section === "explore") redirect("/");
  if (["profile", "settings", "login", "signup", "dashboard"].includes(section))
    return <Account section={section} failed={!!(await searchParams).failed} />;
  if (section === "feedback") {
    const issue = String((await searchParams).issue || "");
    const source = /^https:\/\/github.com\/[\w-]+\/[\w.-]+\/issues\/\d+$/.test(
      issue,
    )
      ? issue
      : "";
    return (
      <article className="panel">
        <h1>Report a recommendation</h1>
        <p>
          Include the issue, what felt wrong and which evidence was missing.
          Review your public report before posting on GitHub.
        </p>
        <a
          href={
            "https://github.com/RipperdocNiladri/Patchpilot/issues/new?" +
            new URLSearchParams({
              title: "Recommendation feedback",
              body:
                "Issue: " +
                source +
                "\nExpected:\nObserved:\nMissing evidence:",
            })
          }
        >
          Draft public feedback ↗
        </a>
      </article>
    );
  }
  if (!Object.hasOwn(pages, section)) notFound();
  const [title, ...lines] = pages[section];
  return (
    <article className="panel">
      <h1>{title}</h1>
      {lines.map((s) => (
        <p key={s}>
          {s.startsWith("/") ? (
            <Link href={s}>
              {s === "/"
                ? "Explore repositories"
                : s.slice(1).replaceAll("-", " ")}{" "}
              →
            </Link>
          ) : s.startsWith("https") ? (
            <a href={s}>{s} ↗</a>
          ) : (
            s
          )}
        </p>
      ))}
    </article>
  );
}
