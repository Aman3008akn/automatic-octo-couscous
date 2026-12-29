const newYearMidnight = Date.parse("2027-01-01T00:00:00+05:30");

export function getNewYearCountdown(now: number) {
  const remaining = Math.ceil((newYearMidnight - now) / 1000);
  if (remaining <= 0) return null;

  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    days: pad(Math.floor(remaining / 86400)),
    hours: pad(Math.floor(remaining / 3600) % 24),
    minutes: pad(Math.floor(remaining / 60) % 60),
    seconds: pad(remaining % 60),
  };
}
