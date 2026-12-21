import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  EMAIL_OTP_COOKIE,
  createOtpChallengeCookie,
  generateSixDigitOtp,
  parseOtpChallengeCookie,
} from "@/lib/email-otp";
import { isDeliverableEmail, sendLoginOtpEmail } from "@/lib/email";

const EMAIL_FORMAT_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_COOLDOWN_MS = 20_000;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { email?: string } | null;
    const rawEmail = body?.email?.trim() || "";
    const email = rawEmail.toLowerCase();

    if (!EMAIL_FORMAT_RE.test(email) || !isDeliverableEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const cookieStore = cookies();
    const existing = parseOtpChallengeCookie(cookieStore.get(EMAIL_OTP_COOKIE)?.value);
    if (
      existing &&
      existing.email === email &&
      Date.now() - existing.sentAt < RESEND_COOLDOWN_MS
    ) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - existing.sentAt)) / 1000);
      return NextResponse.json(
        { ok: false, error: `Please wait ${waitSec}s before requesting another code.` },
        { status: 429 }
      );
    }

    const otp = generateSixDigitOtp();
    const mailRes = await sendLoginOtpEmail({ toEmail: email, otp });
    if (!mailRes.ok) {
      return NextResponse.json(
        { ok: false, error: "Failed to send verification code email. Please try again." },
        { status: 502 }
      );
    }

    const challenge = createOtpChallengeCookie(email, otp);
    const response = NextResponse.json({
      ok: true,
      message: `We sent a 6-digit sign-in code to ${email}.`,
    });

    response.cookies.set({
      name: EMAIL_OTP_COOKIE,
      value: challenge.value,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(challenge.expiresAt),
    });

    return response;
  } catch (err) {
    console.error("[email-otp] send error:", err);
    return NextResponse.json(
      { ok: false, error: "Unable to send verification code right now." },
      { status: 500 }
    );
  }
}
