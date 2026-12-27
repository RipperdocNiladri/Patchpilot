import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
const options = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action } = await params;
  const {
    PILOT_ORIGIN: origin,
    GITHUB_CLIENT_ID: id,
    GITHUB_CLIENT_SECRET: secret,
    SESSION_SECRET: key,
  } = process.env;
  const configured = !!(origin && id && secret && key && key.length >= 32);
  const sign = (v: string) =>
    createHmac("sha256", key!).update(v).digest("hex");
  if (action === "me") {
    const [login, exp, sig] = req.cookies.get("pilot")?.value.split(".") || [];
    const valid =
      configured &&
      Number(exp) > Date.now() &&
      sig?.length === 64 &&
      /^[0-9a-f]+$/.test(sig) &&
      timingSafeEqual(Buffer.from(sig), Buffer.from(sign(login + "." + exp)));
    return NextResponse.json(
      { configured, login: valid ? login : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!configured)
    return new Response("Sign-in not configured", { status: 503 });
  const redirect_uri = origin + "/api/account/callback";
  if (action === "login") {
    const state = randomBytes(24).toString("hex");
    const res = NextResponse.redirect(
      "https://github.com/login/oauth/authorize?" +
        new URLSearchParams({ client_id: id!, redirect_uri, state, scope: "" }),
    );
    res.cookies.set("pilot_state", state, { ...options, maxAge: 600 });
    return res;
  }
  const code = req.nextUrl.searchParams.get("code");
  if (
    action !== "callback" ||
    !code ||
    req.nextUrl.searchParams.get("state") !==
      req.cookies.get("pilot_state")?.value
  )
    return NextResponse.redirect(origin + "/login?failed=1");
  try {
    const token = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        client_id: id!,
        client_secret: secret!,
        code,
        redirect_uri,
      }),
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.json());
    if (!token.access_token || token.scope) throw Error();
    const { login } = await fetch("https://api.github.com/user", {
      headers: { Authorization: "Bearer " + token.access_token },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.json());
    if (!/^[\w-]+$/.test(login) || !login) throw Error();
    const value = login + "." + (Date.now() + 86400000);
    const res = NextResponse.redirect(origin + "/profile");
    res.cookies.delete("pilot_state");
    res.cookies.set("pilot", value + "." + sign(value), {
      ...options,
      maxAge: 86400,
    });
    return res;
  } catch {
    return NextResponse.redirect(origin + "/login?failed=1");
  }
}
export async function POST(req: NextRequest) {
  if (
    !process.env.PILOT_ORIGIN ||
    req.headers.get("origin") !== process.env.PILOT_ORIGIN
  )
    return new Response(null, { status: 403 });
  const res = NextResponse.redirect(
    process.env.PILOT_ORIGIN + "/settings",
    303,
  );
  res.cookies.delete("pilot");
  return res;
}
