"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { MailCheck, RefreshCw } from "lucide-react";
import {
  AdminApi,
  AdminApiError,
  getStoredMfaToken,
  setStoredAdminToken,
  setStoredMfaToken,
} from "@/lib/apiClient";

function MfaContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";

  const [code, setCode] = useState("");
  const [maskedEmail, setMaskedEmail] = useState(initialEmail);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    const token = getStoredMfaToken();
    if (!token) {
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setTimeout(() => setCooldownSec((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    setSubmitting(true);
    try {
      const res = await AdminApi.verifyMfa(code.trim());
      setStoredMfaToken(null);
      setStoredAdminToken(res.token);
      queryClient.setQueryData(["admin-me"], {
        admin: res.admin,
        sessionId: res.sessionId,
      });
      router.replace("/");
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError
          ? err.message
          : "Invalid or expired 6-digit email verification code."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setResending(true);
    try {
      const res = await AdminApi.resendMfaCode();
      if (res.maskedEmail) setMaskedEmail(res.maskedEmail);
      setCooldownSec(45);
      setNoticeMsg(
        `A fresh verification code has been sent to ${res.maskedEmail || "your email"}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError
          ? err.message
          : "Unable to resend verification code right now."
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F8FA] p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D9488] text-white">
            <MailCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#17212A]">
              Email Verification
            </h1>
            <p className="text-xs text-slate-500">
              {maskedEmail
                ? `Enter the 6-digit code sent to ${maskedEmail}.`
                : "Enter the 6-digit verification code sent to your admin email."}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-[#F5F8FA] px-3.5 py-2.5 text-xs text-slate-600">
          Check your inbox (and spam folder) for a message from RoamAI Admin. Codes expire after 10 minutes.
        </div>

        {noticeMsg && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {noticeMsg}
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleVerify} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              6-Digit Email Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center font-mono text-lg tracking-[0.35em] outline-none focus:border-[#0F3D56] focus:ring-2 focus:ring-[#0F3D56]/15"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || code.length !== 6}
            className="w-full rounded-lg bg-[#0F3D56] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A2B3D] disabled:opacity-50"
          >
            {submitting ? "Verifying Code..." : "Verify & Open Admin Console"}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between text-xs">
          <button
            type="button"
            disabled={resending || cooldownSec > 0}
            onClick={handleResend}
            className="inline-flex items-center gap-1.5 font-medium text-[#0D9488] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
            {cooldownSec > 0
              ? `Resend code (${cooldownSec}s)`
              : resending
                ? "Sending..."
                : "Resend code"}
          </button>

          <Link
            href="/login"
            onClick={() => setStoredMfaToken(null)}
            className="text-slate-500 hover:text-slate-700 hover:underline"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminMfaPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Loading email verification...
        </div>
      }
    >
      <MfaContent />
    </Suspense>
  );
}
