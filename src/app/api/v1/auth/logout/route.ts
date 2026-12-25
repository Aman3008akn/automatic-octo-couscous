import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveRequestOrigin } from "@/lib/app-url";

const KNOWN_AUTH_COOKIES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.csrf-token",
  "__Host-next-auth.csrf-token",
  "next-auth.callback-url",
  "__Secure-next-auth.callback-url",
  "next-auth.pkce.code_verifier",
  "__Secure-next-auth.pkce.code_verifier",
  "next-auth.state",
  "__Secure-next-auth.state",
];

function isAuthCookie(name: string): boolean {
  return (
    KNOWN_AUTH_COOKIES.includes(name) ||
    /^(?:__(?:Secure|Host)-)?next-auth\./i.test(name) ||
    /^sb-/i.test(name)
  );
}

async function performLogout(req: NextRequest, response: NextResponse) {
  const hasSupabaseCookie = req.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && Boolean(c.value));

  if (hasSupabaseCookie) {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore network/token errors while clearing browser session cookies
    }
  }

  const origin = resolveRequestOrigin(req.headers, req.nextUrl.origin);
  const isHttps = origin.startsWith("https://");

  const cookieNames = new Set<string>(KNOWN_AUTH_COOKIES);
  for (const c of req.cookies.getAll()) {
    if (isAuthCookie(c.name)) {
      cookieNames.add(c.name);
    }
  }

  cookieNames.forEach((name) => {
    const requiresSecure =
      name.startsWith("__Secure-") || name.startsWith("__Host-") || isHttps;

    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      httpOnly: !name.includes("csrf-token"),
      sameSite: "lax",
      secure: requiresSecure,
    });
  });

  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  return performLogout(req, res);
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req.headers, req.nextUrl.origin);
  const rawCallback = req.nextUrl.searchParams.get("callbackUrl") || "/";
  const safePath =
    rawCallback.startsWith("/") && !rawCallback.startsWith("//")
      ? rawCallback
      : "/";
  const destination = new URL(safePath, origin).toString();
  const res = NextResponse.redirect(destination);
  return performLogout(req, res);
}
