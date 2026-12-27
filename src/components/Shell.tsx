"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Send,
  Compass,
  LayoutDashboard,
  BookOpen,
  Settings,
  MessageSquare,
  Sun,
  Moon,
  Menu,
  UserRound,
  Code2,
  CircleDot,
  PanelsTopLeft,
  ArrowUpRight,
} from "lucide-react";
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    base = path.match(/^\/repository\/[^/]+\/[^/]+/)?.[0];
  const [dark, set] = useState(false),
    [open, toggle] = useState(false);
  useEffect(() => {
    set(
      (localStorage.getItem("pilot.theme") ??
        (matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light")) === "dark",
    );
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("night", dark);
  }, [dark]);
  useEffect(() => {
    toggle(false);
  }, [path]);
  function item(url: string, title: string, Icon: typeof Send) {
    return (
      <Link
        href={url}
        aria-current={path === url ? "page" : undefined}
        onClick={() => toggle(false)}
      >
        <Icon size={18} />
        {title}
      </Link>
    );
  }
  return (
    <div
      className="pilot"
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header>
        <button
          className="mobile"
          aria-expanded={open}
          aria-label="Menu"
          onClick={() => toggle(!open)}
        >
          <Menu />
        </button>
        <Link href="/" className="brand">
          <i>
            <Send size={22} />
          </i>
          PatchPilot
        </Link>
        <span className="grow" />
        <Link className="desktop" href="/how-it-works">
          How it works <ArrowUpRight size={15} />
        </Link>
        <button
          aria-label={dark ? "Light mode" : "Dark mode"}
          className="round"
          onClick={() => {
            localStorage.setItem("pilot.theme", dark ? "light" : "dark");
            set(!dark);
          }}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
        <Link href="/profile" aria-label="Profile" className="round">
          <UserRound />
        </Link>
      </header>
      <nav className={open ? "shown" : ""}>
        <small>Workspace</small>
        {item("/", "Explore", Compass)}
        {item("/dashboard", "Dashboard", LayoutDashboard)}
        {base && (
          <>
            <small>Repository</small>
            {item(base, "Overview", PanelsTopLeft)}
            {item(base + "/contributions", "Contributions", CircleDot)}
            {item(base + "/code", "Code explorer", Code2)}
          </>
        )}
        <small>Support</small>
        {item("/resources", "Resources", BookOpen)}
        {item("/feedback", "Feedback", MessageSquare)}
        {item("/settings", "Settings", Settings)}
        <div className="grow" />
        <Link href="/onboarding" className="tip">
          <Send size={22} />
          New to open source?<b>Read the guide →</b>
        </Link>
      </nav>
      <main id="main" tabIndex={-1}>
        <div
          className={
            path.endsWith("/code") || path.endsWith("/plans")
              ? "legacy"
              : "view"
          }
        >
          {children}
        </div>
        <footer>
          {[
            "About",
            "Features",
            "Pricing",
            "FAQ",
            "Blog",
            "Case studies",
            "Testimonials",
            "Contact",
            "Privacy",
            "Terms",
          ].map((t) => (
            <Link key={t} href={"/" + t.toLowerCase().replace(" ", "-")}>
              {t}
            </Link>
          ))}
        </footer>
      </main>
    </div>
  );
}
