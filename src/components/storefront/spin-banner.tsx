"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, X } from "lucide-react";
import { useSession } from "@/lib/supabase/hooks";
import type { SpinState } from "@/lib/christmas-spin";
import { getSpinState } from "@/server/christmas-spin";
import { SpinWheel } from "./spin-wheel";
import styles from "./spin-wheel.module.css";

export function SpinBanner() {
  const { data, status } = useSession();
  const account = data?.user?.id ?? "guest";
  return <SpinLauncher key={account} account={account} ready={status !== "loading"} />;
}

function SpinLauncher({ account, ready }: { account: string; ready: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<SpinState | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const key = "cartygo:christmas-spin:seen:" + account;
    const url = new URL(window.location.href);
    const returning = url.searchParams.get("spin") === "1";
    let seen = false;
    try { seen = !!localStorage.getItem(key); } catch { /* Storage is optional. */ }

    // A dismissal only controls the popup. Eligibility always comes from the server.
    if (seen && !returning && !reload && !dialog.current?.open) return;
    setFailed(false);
    getSpinState().then((next) => {
      if (cancelled) return;
      setState(next);
      if (returning) {
        url.searchParams.delete("spin");
        window.history.replaceState(window.history.state, "", url);
      }
      if (next.result || !next.products.length || (!returning && seen)) return;
      if (document.querySelector("dialog[open]") && !dialog.current?.open) return;
      dialog.current?.showModal();
      try { localStorage.setItem(key, "1"); } catch { /* Keep browsing without persistence. */ }
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [account, ready, reload]);

  function open() {
    if (!state || failed) setReload((n) => n + 1);
    dialog.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        aria-label="Lucky Spin"
        aria-haspopup="dialog"
        onClick={open}
        className="flex h-9 items-center gap-1.5 text-[#b71d2b] hover:text-[#8a1120]"
      >
        <Gift size={21} />
        <span className="hidden xl:inline">Lucky Spin</span>
      </button>
      <dialog ref={dialog} aria-label="Christmas Lucky Spin" className={styles.dialog}>
        <button
          type="button"
          aria-label="Close Lucky Spin"
          className={styles.close}
          onClick={() => dialog.current?.close()}
        >
          <X size={19} />
        </button>
        {state ? (
          <SpinWheel state={state} onChange={setState} onClose={() => dialog.current?.close()} />
        ) : (
          <div className={styles.loading} role="status">
            {failed ? (
              <button className={styles.action} onClick={() => setReload((n) => n + 1)}>Try again</button>
            ) : "Loading the Christmas offers…"}
          </div>
        )}
      </dialog>
    </>
  );
}
