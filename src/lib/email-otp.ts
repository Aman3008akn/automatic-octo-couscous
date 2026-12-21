import crypto from "crypto";

export const EMAIL_OTP_COOKIE = "cartygo_email_otp";

const OTP_SECRET =
  process.env.NEXTAUTH_SECRET || "cartigo-secret-dev-key-random-string-12345";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PROOF_TTL_MS = 60 * 1000;    // 60 seconds single-step NextAuth handoff
const MAX_OTP_ATTEMPTS = 5;

interface OtpChallengePayload {
  email: string;
  hash: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
}

function hmacHex(data: string): string {
  return crypto.createHmac("sha256", OTP_SECRET).update(data).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

function hashOtpCode(email: string, otp: string, expiresAt: number): string {
  return hmacHex(`otp-code:${email}:${otp}:${expiresAt}`);
}

function sealToken(payload: object): string {
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacHex(`seal:${b64}`);
  return `${b64}.${sig}`;
}

function unsealToken<T>(token: string): T | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const b64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = hmacHex(`seal:${b64}`);
  if (!safeEqualHex(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function parseOtpChallengeCookie(cookieVal?: string | null): OtpChallengePayload | null {
  if (!cookieVal) return null;
  return unsealToken<OtpChallengePayload>(cookieVal);
}

export function createOtpChallengeCookie(email: string, otp: string): {
  value: string;
  expiresAt: number;
} {
  const normalized = email.trim().toLowerCase();
  const now = Date.now();
  const expiresAt = now + OTP_TTL_MS;
  const payload: OtpChallengePayload = {
    email: normalized,
    hash: hashOtpCode(normalized, otp, expiresAt),
    expiresAt,
    sentAt: now,
    attempts: 0,
  };
  return { value: sealToken(payload), expiresAt };
}

export type VerifyOtpResult =
  | { status: "ok" }
  | { status: "expired" }
  | { status: "locked" }
  | { status: "invalid"; updatedCookie?: string };

export function verifyOtpChallengeCookie(
  cookieVal: string | undefined,
  email: string,
  otp: string
): VerifyOtpResult {
  const payload = parseOtpChallengeCookie(cookieVal);
  if (!payload) return { status: "expired" };
  if (Date.now() > payload.expiresAt) return { status: "expired" };
  if (payload.attempts >= MAX_OTP_ATTEMPTS) return { status: "locked" };

  const normalizedEmail = email.trim().toLowerCase();
  const trimmedOtp = otp.trim();
  const submittedHash = hashOtpCode(normalizedEmail, trimmedOtp, payload.expiresAt);

  if (payload.email === normalizedEmail && safeEqualHex(payload.hash, submittedHash)) {
    return { status: "ok" };
  }

  const nextAttempts = payload.attempts + 1;
  if (nextAttempts >= MAX_OTP_ATTEMPTS) {
    return { status: "locked" };
  }

  const nextCookie = sealToken({
    ...payload,
    attempts: nextAttempts,
  } satisfies OtpChallengePayload);
  return { status: "invalid", updatedCookie: nextCookie };
}

export function createOtpProof(email: string): string {
  return sealToken({
    kind: "email-otp-proof",
    email: email.trim().toLowerCase(),
    exp: Date.now() + PROOF_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  });
}

export function verifyOtpProof(email: string, proof: string): boolean {
  const parsed = unsealToken<{ kind?: string; email?: string; exp?: number }>(proof);
  if (!parsed || parsed.kind !== "email-otp-proof") return false;
  if (!parsed.exp || Date.now() > parsed.exp) return false;
  return parsed.email === email.trim().toLowerCase();
}
