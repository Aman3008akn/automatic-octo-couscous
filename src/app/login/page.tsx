"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCallbackUrl = searchParams.get("callbackUrl");
  const callbackUrl = rawCallbackUrl && rawCallbackUrl.startsWith("/") ? rawCallbackUrl : "/";
  const supabase = createClient();

  const initialMethod = searchParams.get("method") === "password" ? "password" : "otp";
  const [loginMethod, setLoginMethod] = useState<"otp" | "password" | "phone">(initialMethod);

  // Email OTP State
  const [otpEmail, setOtpEmail] = useState("");
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);

  // Password Login State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Phone OTP State
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const authError = searchParams.get("error");
  const [error, setError] = useState<string | null>(
    authError
      ? authError === "OAuthCallback"
        ? "Google Sign-In is unavailable right now (client secret rejected by Google). Use Email Code below to sign in instantly with your Gmail or any email."
        : authError
      : null
  );
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSendEmailOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: otpEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not send verification code.");
      } else {
        setEmailOtpSent(true);
        setSuccessMsg(data.message || `6-digit code sent to ${otpEmail.trim()}. Check Inbox or Spam.`);
      }
    } catch {
      setError("Network error while sending code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmailOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/email-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpEmail.trim(),
          otp: emailOtpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.proof) {
        setError(data.error || "Incorrect or expired verification code.");
        setLoading(false);
        return;
      }

      const authRes = await signIn("email-otp", {
        email: otpEmail.trim().toLowerCase(),
        proof: data.proof,
        redirect: false,
      });

      if (authRes?.error) {
        setError("Could not complete sign-in session. Please try again.");
        setLoading(false);
        return;
      }

      window.location.assign(callbackUrl);
    } catch {
      setError("Verification failed. Please try again.");
      setLoading(false);
    }
  }

  async function loginWithPassword(address: string, secret: string) {
    setError(null);
    setLoading(true);

    const email = address.trim().toLowerCase();
    // The credentials provider verifies the password against the stored account
    // and understands both spellings of the legacy internal login domain.
    const databaseFirst = email.endsWith("@cartygo.admin") || email.endsWith("@cartigo.admin");
    const signInWithDatabase = async () => {
      const result = await signIn("credentials", { email, password: secret, redirect: false });
      return !!result?.ok && !result.error;
    };

    try {
      if (databaseFirst && await signInWithDatabase()) {
        window.location.assign(callbackUrl);
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password: secret });
      if (!error || (!databaseFirst && await signInWithDatabase())) {
        window.location.assign(callbackUrl);
        return;
      }
      setError(error.message || "Invalid email or password. Please try again.");
    } catch {
      setError("Unable to sign in right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    await loginWithPassword(email, password);
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    let formattedPhone = phone.trim();
    if (!formattedPhone.startsWith("+")) {
      formattedPhone = "+91" + formattedPhone;
    }

    const { error: otpError } = await supabase.auth.signInWithOtp({
      phone: formattedPhone,
    });

    setLoading(false);

    if (otpError) {
      setError(otpError.message || "Failed to send SMS OTP. Try Email Code above instead.");
    } else {
      setOtpSent(true);
      setSuccessMsg("OTP sent successfully to " + formattedPhone);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    let formattedPhone = phone.trim();
    if (!formattedPhone.startsWith("+")) {
      formattedPhone = "+91" + formattedPhone;
    }

    const { error: verifyError } = await supabase.auth.verifyOtp({
      phone: formattedPhone,
      token: otp,
      type: "sms",
    });

    setLoading(false);

    if (verifyError) {
      setError(verifyError.message || "Invalid OTP. Please try again.");
    } else {
      router.push(callbackUrl);
      router.refresh();
    }
  }

  async function handleQuickLogin(demoEmail: string, demoPass: string) {
    setLoginMethod("password");
    setEmail(demoEmail);
    setPassword(demoPass);
    await loginWithPassword(demoEmail, demoPass);
  }

  return (
    <Card className="w-full shadow-lg border-navy-100">
      <CardHeader className="text-center pb-2">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-card bg-navy-900 text-amber-400 font-display font-bold text-2xl">
          C
        </div>
        <CardTitle className="text-2xl font-display">Sign In to Cartygo</CardTitle>
        <CardDescription>
          Sign in instantly with your email code, password, or Google.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-4">
        {/* Method Toggle (Email Code First & Instant) */}
        <div className="flex rounded-card bg-navy-50/50 p-1 mb-5 border border-line">
          <button
            type="button"
            onClick={() => { setLoginMethod("otp"); setError(null); setSuccessMsg(null); }}
            className={`flex-1 rounded py-1.5 text-xs font-bold transition-all ${
              loginMethod === "otp" ? "bg-white shadow-sm text-navy-900" : "text-navy-500 hover:text-navy-700"
            }`}
          >
            Email Code
          </button>
          <button
            type="button"
            onClick={() => { setLoginMethod("password"); setError(null); setSuccessMsg(null); }}
            className={`flex-1 rounded py-1.5 text-xs font-bold transition-all ${
              loginMethod === "password" ? "bg-white shadow-sm text-navy-900" : "text-navy-500 hover:text-navy-700"
            }`}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => { setLoginMethod("phone"); setError(null); setSuccessMsg(null); }}
            className={`flex-1 rounded py-1.5 text-xs font-bold transition-all ${
              loginMethod === "phone" ? "bg-white shadow-sm text-navy-900" : "text-navy-500 hover:text-navy-700"
            }`}
          >
            Phone OTP
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-card bg-danger/10 border border-danger/20 p-3 text-xs text-danger font-medium leading-relaxed">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 rounded-card bg-success/10 border border-success/20 p-3 text-xs text-success font-medium">
            {successMsg}
          </div>
        )}

        {/* EMAIL 6-DIGIT OTP FLOW (Gmail / Any Email — No Google OAuth Secret Required) */}
        {loginMethod === "otp" && !emailOtpSent && (
          <form onSubmit={handleSendEmailOtp} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Gmail or Email Address
              </label>
              <input
                type="email"
                required
                value={otpEmail}
                onChange={(e) => setOtpEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-navy-400 focus:ring-2 focus:ring-navy-400/20"
              />
              <p className="mt-1.5 text-[11px] text-navy-500">
                Works for both existing accounts and new sign-ups — no password needed.
              </p>
            </div>
            <Button type="submit" loading={loading} className="w-full py-2.5 text-sm bg-navy-900 hover:bg-navy-800 text-white">
              Send 6-Digit Verification Code
            </Button>
          </form>
        )}

        {loginMethod === "otp" && emailOtpSent && (
          <form onSubmit={handleVerifyEmailOtp} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Enter 6-Digit Code from Email
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={emailOtpCode}
                onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full rounded-card border border-line bg-white px-3.5 py-2.5 text-base font-mono font-bold text-center tracking-[0.4em] text-ink outline-none transition focus:border-navy-400 focus:ring-2 focus:ring-navy-400/20"
              />
            </div>
            <Button type="submit" loading={loading} className="w-full py-2.5 text-sm bg-navy-900 hover:bg-navy-800 text-white">
              Verify &amp; Sign In
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => { setEmailOtpSent(false); setEmailOtpCode(""); setSuccessMsg(null); setError(null); }}
                className="text-navy-500 font-medium hover:text-navy-900"
              >
                ← Change Email
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleSendEmailOtp}
                className="font-semibold text-navy-800 hover:text-amber-600 disabled:opacity-50"
              >
                Resend Code
              </button>
            </div>
          </form>
        )}

        {/* PASSWORD LOGIN FLOW */}
        {loginMethod === "password" && (
          <form onSubmit={handleEmailLogin} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-navy-400 focus:ring-2 focus:ring-navy-400/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-navy-400 focus:ring-2 focus:ring-navy-400/20"
              />
            </div>

            <Button type="submit" loading={loading} className="w-full mt-2 py-2.5 text-sm">
              Sign In with Password
            </Button>
          </form>
        )}

        {/* PHONE OTP FLOW */}
        {loginMethod === "phone" && !otpSent && (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Mobile Number
              </label>
              <div className="flex items-center rounded-card border border-line bg-white focus-within:border-navy-400 focus-within:ring-2 focus-within:ring-navy-400/20 overflow-hidden transition">
                <span className="pl-3.5 pr-2 text-sm text-navy-500 font-medium bg-navy-50 py-2 border-r border-line">+91</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="9999999999"
                  className="w-full px-3 py-2 text-sm text-ink outline-none"
                />
              </div>
            </div>
            <Button type="submit" loading={loading} className="w-full mt-2 py-2.5 text-sm bg-navy-900 hover:bg-navy-800 text-white">
              Send OTP
            </Button>
          </form>
        )}

        {loginMethod === "phone" && otpSent && (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-600 mb-1">
                Enter 6-Digit OTP
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="••••••"
                className="w-full rounded-card border border-line bg-white px-3.5 py-2 text-sm text-center tracking-widest text-ink outline-none transition focus:border-navy-400 focus:ring-2 focus:ring-navy-400/20"
              />
            </div>
            <Button type="submit" loading={loading} className="w-full mt-2 py-2.5 text-sm">
              Verify &amp; Login
            </Button>
            <button
              type="button"
              onClick={() => setOtpSent(false)}
              className="text-xs text-navy-500 font-medium mt-1 hover:text-navy-900"
            >
              ← Change Mobile Number
            </button>
          </form>
        )}

        <div className="relative my-5 flex items-center">
          <div className="flex-grow border-t border-line"></div>
          <span className="shrink-0 px-3 text-xs text-navy-400 uppercase tracking-wider font-semibold">Or</span>
          <div className="flex-grow border-t border-line"></div>
        </div>

        {/* Google Sign In Option */}
        <div>
          <GoogleSignInButton
            callbackUrl={callbackUrl}
            text="Sign in with Google"
            onError={(msg) => setError(msg)}
          />
        </div>

        {/* Super Admin Quick Credentials - Only in Dev */}
        {process.env.NODE_ENV === "development" && (
          <div className="mt-8 pt-6 border-t border-line">
            <p className="text-xs font-semibold uppercase tracking-widest text-navy-400 mb-3 text-center">
              Super Admin Access (Dev Only)
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleQuickLogin("amanshukla@cartygo.admin", "Aman@2008")}
                className="flex items-center justify-between rounded-card border border-amber-300 bg-amber-50/60 p-2.5 text-xs text-left hover:bg-amber-100 transition-colors"
              >
                <div>
                  <p className="font-semibold text-navy-900">Primary Super Admin</p>
                  <p className="text-navy-600 font-mono text-[10px]">admin@cartygo.com</p>
                </div>
                <span className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-navy-900">
                  SUPER_ADMIN
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin("sumitgautam@cartygo.admin", "Sumit@2008")}
                className="flex items-center justify-between rounded-card border border-navy-200 bg-navy-50/60 p-2.5 text-xs text-left hover:bg-navy-100 transition-colors"
              >
                <div>
                  <p className="font-semibold text-navy-900">Secondary Super Admin</p>
                  <p className="text-navy-600 font-mono text-[10px]">operations@cartygo.com</p>
                </div>
                <span className="rounded bg-navy-900 px-2 py-0.5 text-[10px] font-bold text-white">
                  SUPER_ADMIN
                </span>
              </button>
            </div>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex-col gap-2 justify-center text-xs text-navy-600">
        <div>
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="font-semibold text-navy-900 underline ml-1 hover:text-amber-600">
            Sign Up
          </Link>
        </div>
        <div>
          Want to sell on Cartygo?{" "}
          <Link href="/reseller" className="font-semibold text-navy-900 underline ml-1 hover:text-amber-600">
            Apply as Reseller
          </Link>
        </div>
      </CardFooter>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-md flex-col items-center justify-center p-6">
      <Suspense fallback={<div className="p-8 text-center text-xs text-navy-600 animate-pulse">Loading login form...</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
