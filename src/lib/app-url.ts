export function isLocalhostUrl(value?: string | null): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "0.0.0.0"
    );
  } catch {
    return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(value);
  }
}

/**
 * Resolve public application base URL, guarding against stale localhost NEXTAUTH_URL in production.
 */
export function getPublicAppUrl(): string {
  const candidates = [
    process.env.NEXTAUTH_URL?.trim(),
    process.env.NEXT_PUBLIC_APP_URL?.trim(),
    process.env.URL?.trim(),
    process.env.DEPLOY_PRIME_URL?.trim(),
  ].filter((v): v is string => Boolean(v));

  if (process.env.NODE_ENV === "production") {
    const nonLocal = candidates.find((u) => !isLocalhostUrl(u));
    if (nonLocal) return nonLocal.replace(/\/+$/, "");
    return "https://cartygo.store";
  }

  return (candidates[0] || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * Derive exact request origin from proxy headers or fallback URL.
 */
export function resolveRequestOrigin(
  headers: Pick<Headers, "get">,
  fallbackUrl?: string
): string {
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host")?.split(",")[0]?.trim();

  if (host) {
    const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const isLocalHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(host);
    const proto = forwardedProto || (isLocalHost ? "http" : "https");
    return `${proto}://${host}`;
  }

  if (fallbackUrl && !(process.env.NODE_ENV === "production" && isLocalhostUrl(fallbackUrl))) {
    try {
      return new URL(fallbackUrl).origin;
    } catch {
      // fall through
    }
  }

  return getPublicAppUrl();
}

/**
 * Keep NextAuth redirects anchored on the active domain and never bounce to localhost in production.
 */
export function sanitizeRedirectUrl(url: string, baseUrl: string): string {
  const safeBase =
    process.env.NODE_ENV === "production" && isLocalhostUrl(baseUrl)
      ? getPublicAppUrl()
      : baseUrl.replace(/\/+$/, "");

  if (url.startsWith("/") && !url.startsWith("//")) {
    return `${safeBase}${url}`;
  }

  try {
    const parsedTarget = new URL(url);
    const parsedBase = new URL(safeBase);

    if (
      process.env.NODE_ENV === "production" &&
      isLocalhostUrl(url) &&
      !isLocalhostUrl(safeBase)
    ) {
      return `${parsedBase.origin}${parsedTarget.pathname}${parsedTarget.search}${parsedTarget.hash}`;
    }

    if (parsedTarget.origin === parsedBase.origin) {
      return parsedTarget.toString();
    }
  } catch {
    // fallback below
  }

  return safeBase;
}
