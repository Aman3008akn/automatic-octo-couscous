import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPublicAppUrl,
  isLocalhostUrl,
  resolveRequestOrigin,
  sanitizeRedirectUrl,
} from "../src/lib/app-url";

describe("app-url and production sign-out redirect helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores stale localhost NEXTAUTH_URL in production and falls back to Netlify URL or cartygo.store", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    vi.stubEnv("URL", "https://cartygo.store");

    expect(getPublicAppUrl()).toBe("https://cartygo.store");
  });

  it("resolves live host and proto from proxy headers", () => {
    const headers = new Headers({
      "x-forwarded-host": "cartygo.store",
      "x-forwarded-proto": "https",
    });

    expect(resolveRequestOrigin(headers)).toBe("https://cartygo.store");
  });

  it("rewrites accidental localhost redirects onto active production domain", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    vi.stubEnv("URL", "https://cartygo.store");

    expect(
      sanitizeRedirectUrl("http://localhost:3000/orders", "https://cartygo.store")
    ).toBe("https://cartygo.store/orders");

    expect(sanitizeRedirectUrl("/account", "https://cartygo.store")).toBe(
      "https://cartygo.store/account"
    );

    expect(sanitizeRedirectUrl("https://evil.example/phish", "https://cartygo.store")).toBe(
      "https://cartygo.store"
    );
  });

  it("detects localhost hostnames accurately", () => {
    expect(isLocalhostUrl("http://localhost:3000")).toBe(true);
    expect(isLocalhostUrl("http://127.0.0.1:3000")).toBe(true);
    expect(isLocalhostUrl("https://cartygo.store")).toBe(false);
  });
});
