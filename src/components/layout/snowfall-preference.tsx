"use client";

import { createContext, useContext, useEffect, useState } from "react";

const SNOW_KEY = "cartygo:snowfall";
const SnowfallContext = createContext<{ snow: boolean; setSnow: (enabled: boolean) => void } | null>(null);

export function SnowfallProvider({ children }: { children: React.ReactNode }) {
  const [snow, updateSnow] = useState(false);

  useEffect(() => {
    try {
      updateSnow(localStorage.getItem(SNOW_KEY) !== "off");
    } catch {
      updateSnow(true);
    }

    const sync = (event: StorageEvent) => {
      if (event.key === SNOW_KEY || event.key === null) updateSnow(event.newValue !== "off");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function setSnow(enabled: boolean) {
    updateSnow(enabled);
    try {
      localStorage.setItem(SNOW_KEY, enabled ? "on" : "off");
    } catch {
      // The toggle still works when browser storage is unavailable.
    }
  }

  return <SnowfallContext.Provider value={{ snow, setSnow }}>{children}</SnowfallContext.Provider>;
}

export function useSnowfall() {
  const preference = useContext(SnowfallContext);
  if (!preference) throw new Error("SnowfallProvider is missing");
  return preference;
}
