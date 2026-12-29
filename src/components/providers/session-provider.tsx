"use client";

import { SupabaseSessionProvider } from "@/lib/supabase/hooks";
import { RealtimeProvider } from "./realtime-provider";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  return (
    <SupabaseSessionProvider>
      <RealtimeProvider>{children}</RealtimeProvider>
    </SupabaseSessionProvider>
  );
}
