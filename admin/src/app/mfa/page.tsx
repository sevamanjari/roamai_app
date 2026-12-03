"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Copy, ShieldCheck } from "lucide-react";
import {
  AdminApi,
  AdminApiError,
  getStoredMfaToken,
  setStoredAdminToken,
  setStoredMfaToken,
} from "@/lib/apiClient";

function MfaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mfaConfigured = searchParams.get("configured") === "1";

  const [code, setCode] = useState("");
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpAuthUri: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const token = getStoredMfaToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!mfaConfigured) {
      AdminApi.setupMfa()
        .then(setSetupData)
        .catch((err) => {
          setErrorMsg(
            err instanceof AdminApiError
              ? err.message
              : "Failed to initialize MFA enrollment."
          );
        });
    }
  }, [mfaConfigured, router]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await AdminApi.verifyMfa(code.trim());
      setStoredMfaToken(null);
      setStoredAdminToken(res.token);
      router.replace("/");
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError
          ? err.message
          : "Invalid 6-digit verification code."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F8FA] p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D9488] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#17212A]">
              Two-Factor Verification
            </h1>
            <p className="text-xs text-slate-500">
              {mfaConfigured
                ? "Enter the 6-digit TOTP code from your authenticator app."
                : "Enroll your TOTP authenticator before accessing production routes."}
            </p>
          </div>
        </div>

        {setupData && (
          <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-[#F5F8FA] p-4">
            <p className="text-xs font-semibold text-[#0F3D56]">
              1. Add this setup secret to Google Authenticator, 1Password, or Bitwarden:
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#17212A]">
              <span className="truncate">{setupData.secret}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(setupData.secret);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0D9488]"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
            <details className="text-[11px] text-slate-500">
              <summary className="cursor-pointer font-medium text-slate-700">
                View otpauth:// provisioning URI
              </summary>
              <p className="mt-1 break-all font-mono">{setupData.otpAuthUri}</p>
            </details>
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
              6-Digit Authenticator Code
            </label>
            <input
              type="text"
              inputMode="numeric"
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
            {submitting ? "Verifying MFA..." : "Verify & Open Admin Console"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminMfaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading MFA verification...</div>}>
      <MfaContent />
    </Suspense>
  );
}
