"use client";

import { useEffect, useId, useState } from "react";
import { MapPin } from "lucide-react";
import { savePickupPin } from "@/server/delivery-actions";

interface PickupPinProps {
  initial: string;
  title?: string;
  description?: string;
  action?: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  onSaved?: (pin: string) => void;
  compact?: boolean;
}

export function PickupPin({
  initial,
  title = "Pickup PIN code",
  description,
  action = savePickupPin,
  onSaved,
  compact = false,
}: PickupPinProps) {
  const inputId = useId();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setValue(initial);
    setSaved(initial);
    setMessage("");
  }, [initial]);

  return (
    <form
      className={compact
        ? "flex flex-col gap-3 rounded-card border border-line bg-white p-3"
        : "mb-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-5"}
      onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        setMessage("");
        try {
          const result = await action(value);
          if (result.ok) {
            setSaved(value);
            onSaved?.(value);
          }
          setMessage(result.ok ? "Pickup PIN saved." : result.error ?? "Unable to save PIN.");
        } catch {
          setMessage("Unable to save PIN. Please try again.");
        } finally {
          setBusy(false);
        }
      }}>
      <div>
        <label htmlFor={inputId} className="flex items-center gap-2 font-semibold text-navy-900">
          <MapPin size={17} /> {title}
        </label>
        <p className="mt-1 text-xs text-navy-600">
          {description ?? (saved ? "Used to calculate delivery from your dispatch location." : "Add your dispatch location. Standard ₹99 shipping applies until you save a PIN.")}
        </p>
        {message && <p role="status" className="mt-1 text-xs font-semibold">{message}</p>}
      </div>
      <div className="flex gap-2">
        <input id={inputId} className="w-32 rounded-lg border border-line px-3 py-2 font-mono text-sm" inputMode="numeric"
          required pattern="[1-9][0-9]{5}" maxLength={6} value={value} placeholder="110001" disabled={busy}
          onChange={e => { setValue(e.target.value.replace(/\D/g, "")); setMessage(""); }} />
        <button disabled={busy || value === saved} className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save PIN"}
        </button>
      </div>
    </form>
  );
}
