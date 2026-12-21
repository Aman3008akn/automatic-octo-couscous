import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  EMAIL_OTP_COOKIE,
  createOtpProof,
  verifyOtpChallengeCookie,
} from "@/lib/email-otp";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: string;
      otp?: string;
    } | null;

    const email = body?.email?.trim().toLowerCase() || "";
    const otp = body?.otp?.trim() || "";

    if (!email || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { ok: false, error: "Please enter the 6-digit verification code." },
        { status: 400 }
      );
    }

    const cookieStore = cookies();
    const challengeCookie = cookieStore.get(EMAIL_OTP_COOKIE)?.value;
    const verification = verifyOtpChallengeCookie(challengeCookie, email, otp);

    if (verification.status === "expired" || verification.status === "locked") {
      const res = NextResponse.json(
        {
          ok: false,
          error:
            verification.status === "locked"
              ? "Too many incorrect attempts. Please request a new code."
              : "Verification code expired. Please request a new code.",
        },
        { status: 400 }
      );
      res.cookies.delete(EMAIL_OTP_COOKIE);
      return res;
    }

    if (verification.status === "invalid") {
      const res = NextResponse.json(
        { ok: false, error: "Incorrect verification code. Please check and try again." },
        { status: 400 }
      );
      if (verification.updatedCookie) {
        res.cookies.set({
          name: EMAIL_OTP_COOKIE,
          value: verification.updatedCookie,
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 600,
        });
      }
      return res;
    }

    // Verified cleanly — ensure customer row exists and is not deactivated
    let dbUser = await prisma.user.findUnique({ where: { email } });
    if (dbUser?.deletedAt) {
      const res = NextResponse.json(
        { ok: false, error: "This account is inactive. Please contact support." },
        { status: 403 }
      );
      res.cookies.delete(EMAIL_OTP_COOKIE);
      return res;
    }

    if (!dbUser) {
      dbUser = await prisma.user.create({
        data: {
          email,
          name: email.split("@")[0],
          emailVerified: new Date(),
          role: "CUSTOMER",
        },
      });
    } else if (!dbUser.emailVerified) {
      await prisma.user.update({
        where: { id: dbUser.id },
        data: { emailVerified: new Date() },
      });
    }

    const proof = createOtpProof(email);
    const res = NextResponse.json({ ok: true, proof });
    res.cookies.delete(EMAIL_OTP_COOKIE);
    return res;
  } catch (err) {
    console.error("[email-otp] verify error:", err);
    return NextResponse.json(
      { ok: false, error: "Verification failed. Please try again." },
      { status: 500 }
    );
  }
}
