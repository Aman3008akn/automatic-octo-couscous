import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { prisma } from "./prisma";
import type { Role } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth";

export class UnauthorizedError extends Error {
  code = "UNAUTHORIZED";
}
export class ForbiddenError extends Error {
  code = "FORBIDDEN";
}

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
} as const;

const resolveSession = cache(async () => {
  const cookieStore = cookies();
  const hasNextAuthCookie =
    cookieStore.has("next-auth.session-token") ||
    cookieStore.has("__Secure-next-auth.session-token");

  // 1. Check NextAuth session first (Google OAuth) only when cookie exists
  if (hasNextAuthCookie) {
    try {
      const nextAuthSession = await getServerSession(authOptions);
      if (nextAuthSession?.user?.email) {
        const email = nextAuthSession.user.email.toLowerCase();
        let dbUser = await prisma.user.findUnique({
          where: { email },
          select: USER_SELECT,
        });

        if (!dbUser) {
          dbUser = await prisma.user.create({
            data: {
              email,
              name: nextAuthSession.user.name || email.split("@")[0],
              role: "CUSTOMER",
            },
            select: USER_SELECT,
          });
        }

        return {
          user: {
            id: dbUser.id,
            email: dbUser.email,
            name: dbUser.name,
            role: dbUser.role as Role,
            supabaseId: dbUser.id,
          },
        };
      }
    } catch {
      // NextAuth check fallback
    }
  }

  // 2. Supabase session (Phone OTP & Supabase users) — skip network call if no sb-* cookie
  const hasSupabaseCookie = cookieStore
    .getAll()
    .some((c) => c.name.startsWith("sb-") && Boolean(c.value));

  if (!hasSupabaseCookie) {
    throw new UnauthorizedError("Sign in required.");
  }

  const supabase = createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user?.id) throw new UnauthorizedError("Sign in required.");

  let dbUser = user.email
    ? await prisma.user.findUnique({
        where: { email: user.email },
        select: USER_SELECT,
      })
    : null;

  if (!dbUser && user.email) {
    try {
      dbUser = await prisma.user.create({
        data: {
          email: user.email,
          name:
            user.user_metadata?.name ||
            user.user_metadata?.full_name ||
            user.email.split("@")[0],
          role: "CUSTOMER",
        },
        select: USER_SELECT,
      });
    } catch {
      dbUser = await prisma.user.findUnique({
        where: { email: user.email },
        select: USER_SELECT,
      });
    }
  }

  if (!dbUser) throw new UnauthorizedError("User profile not found in database.");

  return {
    user: {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role as Role,
      supabaseId: user.id,
    },
  };
});

export async function requireSession() {
  return resolveSession();
}

/** Throws unless the signed-in user's role is one of `roles`. */
export async function requireRole(roles: Role[]) {
  const session = await requireSession();
  const role = session.user.role;
  if (!role || !roles.includes(role)) {
    throw new ForbiddenError("You don't have permission to do that.");
  }
  return session;
}
