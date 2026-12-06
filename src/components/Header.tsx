"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Header() {
  const pathname = usePathname() || "";
  const match = pathname.match(/^\/repository\/([^/]+)\/([^/]+)/);
  const inRepo = Boolean(match);
  const currentOwner = match ? decodeURIComponent(match[1]) : "pallets";
  const currentRepo = match ? decodeURIComponent(match[2]) : "flask";

  const repoBase = `/repository/${encodeURIComponent(currentOwner)}/${encodeURIComponent(currentRepo)}`;

  const navLinks = inRepo
    ? [
        { label: "Landing", href: "/", exact: true },
        { label: "Overview", href: repoBase, exact: true },
        { label: "Code Explorer", href: `${repoBase}/code`, exact: false },
        { label: "Contributions", href: `${repoBase}/contributions`, exact: false },
      ]
    : [
        { label: "Landing", href: "/", exact: true },
        { label: "Flask Demo", href: "/repository/pallets/flask", exact: false },
      ];

  return (
    <header className="fixed top-0 inset-x-0 z-50 bg-surface-container-lowest/95 backdrop-blur-md border-b border-surface-container min-h-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-14 flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="flex items-center gap-2 rounded-lg shrink-0">
            <span className="w-7 h-7 rounded-lg bg-primary-container text-white font-bold flex items-center justify-center text-sm shadow-xs">
              P
            </span>
            <span className="font-semibold text-base text-on-surface">
              PatchPilot
            </span>
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded-full bg-surface-container-high text-primary font-bold">
              Beta
            </span>
          </Link>

          {inRepo && (
            <span
              className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container-low border border-surface-container text-[11px] font-mono text-on-surface-variant truncate max-w-xs"
              title={`${currentOwner}/${currentRepo}`}
            >
              {currentOwner}/{currentRepo}
            </span>
          )}
        </div>

        <nav
          aria-label="Primary"
          className="flex items-center gap-1 sm:gap-2 text-xs font-medium overflow-x-auto max-w-full"
        >
          {navLinks.map((link) => {
            const isActive = link.exact
              ? pathname === link.href
              : pathname === link.href || pathname.startsWith(`${link.href}/`);

            return (
              <Link
                key={link.label}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? "bg-surface-container text-primary font-semibold after:content-[''] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-primary after:rounded-full"
                    : "hover:bg-surface-container text-on-surface-variant"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
