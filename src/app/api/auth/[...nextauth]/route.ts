import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { authOptions } from "@/lib/auth";
import { isLocalhostUrl, resolveRequestOrigin } from "@/lib/app-url";

const handler = NextAuth(authOptions);

function syncRuntimeAuthOrigin(req: NextRequest) {
  const origin = resolveRequestOrigin(req.headers, req.nextUrl.origin);
  process.env.AUTH_TRUST_HOST = "true";
  if (origin && (process.env.NODE_ENV === "production" ? !isLocalhostUrl(origin) : true)) {
    process.env.NEXTAUTH_URL = origin;
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ nextauth: string[] }> }
) {
  syncRuntimeAuthOrigin(req);
  return handler(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ nextauth: string[] }> }
) {
  syncRuntimeAuthOrigin(req);
  return handler(req, context);
}
