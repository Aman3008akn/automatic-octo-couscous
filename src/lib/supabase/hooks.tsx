"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { getCurrentAccount } from "@/server/account";
import { createClient } from "./client";

type Account = Awaited<ReturnType<typeof getCurrentAccount>>;

function sessionUser(account: Account, browserUser: User | null) {
  if (!account && !browserUser) return null;

  // Use Supabase display details only when they belong to the active server account.
  const meta = !account || account.id === browserUser?.id ? browserUser?.user_metadata : null;
  const email = account?.email ?? browserUser?.email ?? "";
  const name: string = meta?.name || meta?.full_name ||
    [meta?.first_name, meta?.last_name].filter(Boolean).join(" ") ||
    account?.name || email.split("@")[0] || "Cartygo User";

  return {
    id: account?.id ?? browserUser!.id,
    email,
    name,
    firstName: (meta?.first_name || name.split(" ")[0] || "") as string,
    lastName: (meta?.last_name || name.split(" ").slice(1).join(" ") || "") as string,
    role: account?.role,
  };
}

type SessionState = {
  data: { user: NonNullable<ReturnType<typeof sessionUser>> } | null;
  status: "loading" | "authenticated" | "unauthenticated";
};

const initial: SessionState = { data: null, status: "loading" };
const SessionContext = createContext<SessionState & { refresh: () => void }>({
  ...initial, refresh: () => {},
});

export function SupabaseSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState>(initial);
  const request = useRef(0);
  const accountPage = usePathname() === "/account";

  const refresh = useCallback(async () => {
    const current = ++request.current;
    const [account, browserUser] = await Promise.all([
      getCurrentAccount().catch(() => null),
      createClient().auth.getSession().then(({ data }) => data.session?.user ?? null).catch(() => null),
    ]);
    if (current !== request.current) return;

    const user = sessionUser(account, browserUser);
    setSession(previous => {
      if (!user) return { data: null, status: "unauthenticated" };
      const old = previous.data?.user;
      // Keep form inputs and data fetches stable on an unchanged menu refresh.
      if (old && old.id === user.id && old.role === user.role && old.email === user.email &&
          old.name === user.name && old.firstName === user.firstName && old.lastName === user.lastName) {
        return previous;
      }
      return { data: { user }, status: "authenticated" };
    });
  }, []);

  useEffect(() => {
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION") return;
      // Let the auth client finish writing cookies before resolving the server session.
      scheduleRefresh();
    });
    let timer: ReturnType<typeof setTimeout>;
    function scheduleRefresh() {
      clearTimeout(timer);
      timer = setTimeout(refresh, 0);
    }
    scheduleRefresh();
    return () => {
      ++request.current;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [refresh, accountPage]);

  return <SessionContext.Provider value={{ ...session, refresh }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

export async function signOut(options?: { callbackUrl?: string }) {
  const supabase = createClient();
  try {
    await supabase.auth.signOut();
  } catch {}

  try {
    await fetch("/api/v1/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {}

  const rawTarget = options?.callbackUrl || "/";
  const safePath =
    rawTarget.startsWith("/") && !rawTarget.startsWith("//") ? rawTarget : "/";
  window.location.assign(new URL(safePath, window.location.origin).toString());
}
