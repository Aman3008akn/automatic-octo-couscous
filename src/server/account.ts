"use server";

import { requireSession, UnauthorizedError } from "@/lib/authz";

/** Resolve the same account that the dashboard and console authorize. */
export async function getCurrentAccount() {
  try {
    const { user } = await requireSession();
    return { id: user.supabaseId, email: user.email, name: user.name, role: user.role };
  } catch (error) {
    if (error instanceof UnauthorizedError) return null;
    throw error;
  }
}
