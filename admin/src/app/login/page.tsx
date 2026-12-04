"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound, Lock, Mail, ShieldAlert } from "lucide-react";
import { AdminApi, AdminApiError, setStoredMfaToken } from "@/lib/apiClient";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid administrator email."),
  password: z.string().min(1, "Password is required."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function AdminLoginPage() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStage, setResetStage] = useState<"request" | "confirm">("request");
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setErrorMsg(null);
    try {
      const res = await AdminApi.login({
        email: values.email,
        password: values.password,
        deviceLabel: "RoamAI Admin Web",
      });
      setStoredMfaToken(res.token);
      const emailParam = res.maskedEmail
        ? `?email=${encodeURIComponent(res.maskedEmail)}`
        : "";
      router.push(`/mfa${emailParam}`);
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError
          ? err.message
          : "Unable to sign in. Verify backend connectivity."
      );
    }
  };

  const handleResetRequest = async () => {
    setErrorMsg(null);
    setResetNotice(null);
    try {
      const res = await AdminApi.requestPasswordReset(resetEmail);
      setResetStage("confirm");
      setResetNotice(
        res.previewResetCode
          ? `Non-production preview reset code: ${res.previewResetCode}`
          : "If the administrator account exists, a reset code has been issued."
      );
    } catch (err) {
      setErrorMsg(err instanceof AdminApiError ? err.message : "Reset failed.");
    }
  };

  const handleResetConfirm = async () => {
    setErrorMsg(null);
    try {
      await AdminApi.confirmPasswordReset({
        email: resetEmail,
        resetCode,
        newPassword,
      });
      setShowReset(false);
      setResetNotice("Password updated. Sign in with your new credentials.");
    } catch (err) {
      setErrorMsg(err instanceof AdminApiError ? err.message : "Reset failed.");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F8FA] p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F3D56] text-white">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#17212A]">
              RoamAI Admin Console
            </h1>
            <p className="text-xs text-slate-500">
              Restricted operational console · Email verification enforced
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0F3D56]" />
          <span>
            Public signup is disabled. Provisioning requires CLI access or an
            existing Super Admin. Mobile user credentials cannot access this portal.
          </span>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}
        {resetNotice && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {resetNotice}
          </div>
        )}

        {!showReset ? (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  {...register("email")}
                  placeholder="admin@roamai.local"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0F3D56] focus:ring-2 focus:ring-[#0F3D56]/15"
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  {...register("password")}
                  placeholder="Enter administrator password"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0F3D56] focus:ring-2 focus:ring-[#0F3D56]/15"
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-[#0F3D56] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A2B3D] disabled:opacity-60"
            >
              {isSubmitting ? "Sending verification code..." : "Send Verification Code"}
            </button>

            <div className="text-right">
              <button
                type="button"
                onClick={() => {
                  setShowReset(true);
                  setErrorMsg(null);
                }}
                className="text-xs font-medium text-[#0D9488] hover:underline"
              >
                Forgot administrator password?
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#17212A]">
              Administrator Password Reset
            </h2>
            <input
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="Administrator email"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0F3D56]"
            />
            {resetStage === "request" ? (
              <button
                type="button"
                onClick={handleResetRequest}
                className="w-full rounded-lg bg-[#0F3D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A2B3D]"
              >
                Request 6-Digit Reset Code
              </button>
            ) : (
              <>
                <input
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6-digit reset code"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0F3D56]"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 10 chars)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0F3D56]"
                />
                <button
                  type="button"
                  onClick={handleResetConfirm}
                  className="w-full rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-medium text-white"
                >
                  Confirm Password Reset
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setShowReset(false);
                setResetStage("request");
              }}
              className="w-full text-center text-xs text-slate-500 hover:text-slate-700"
            >
              Back to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
