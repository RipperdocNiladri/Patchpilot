"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function Account({
  section,
  failed,
}: {
  section: string;
  failed: boolean;
}) {
  const [me, set] = useState<{ configured: boolean; login: string | null }>(),
    [history, save] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/account/me")
      .then((r) => r.json())
      .then(set)
      .catch(() => set({ configured: false, login: null }));
    save(JSON.parse(localStorage.getItem("pilot.history") || "[]"));
  }, []);
  return (
    <article className="panel">
      <h1 className="capitalize">{section}</h1>
      {section === "dashboard" ? (
        <>
          <h3>Recently opened on this device</h3>
          {history.map((id) => (
            <p key={id}>
              <Link href={"/repository/" + id}>{id} →</Link>
            </p>
          ))}
          <Link href="/">Explore repositories →</Link>
        </>
      ) : (
        <>
          {failed && (
            <p role="alert">
              Sign-in did not complete. Try again or continue as a guest.
            </p>
          )}
          {!me ? (
            "Checking session…"
          ) : me.login ? (
            <>
              <p>Signed in as @{me.login}</p>
              <form method="post" action="/api/account/logout">
                <button className="cta">Disconnect session</button>
              </form>
              <p>
                <a href="https://github.com/settings/applications">
                  Revoke the GitHub authorization ↗
                </a>
              </p>
            </>
          ) : (
            <>
              <p>
                GitHub sign-in uses public identity only. No repository
                permissions requested. History stays on this device.
              </p>
              {me.configured ? (
                <form action="/api/account/login" method="get"><button className="cta">
                  Sign in or register with GitHub →
                </button></form>
              ) : (
                "Sign-in isn’t configured. All public tools work as a guest."
              )}
            </>
          )}
          <p>
            <Link href="/dashboard">Dashboard →</Link>
          </p>
          {section === "settings" && (
            <button
              className="btn"
              disabled={!history.length}
              onClick={() => {
                localStorage.removeItem("pilot.history");
                save([]);
              }}
            >
              {history.length ? "Clear local history" : "History empty"}
            </button>
          )}
        </>
      )}
    </article>
  );
}
