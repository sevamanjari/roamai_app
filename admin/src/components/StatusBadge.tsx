import type { ReactNode } from "react";

export type BadgeTone =
  | "neutral"
  | "primary"
  | "teal"
  | "amber"
  | "purple"
  | "green"
  | "red";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  primary: "bg-[#0F3D56]/10 text-[#0F3D56] border-[#0F3D56]/20",
  teal: "bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/25",
  amber: "bg-[#F4A261]/20 text-amber-900 border-[#F4A261]/40",
  purple: "bg-[#7C3AED]/10 text-[#7C3AED] border-[#7C3AED]/25",
  green: "bg-emerald-50 text-emerald-700 border-emerald-200",
  red: "bg-rose-50 text-rose-700 border-rose-200",
};

export function inferStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (
    [
      "operational",
      "completed",
      "published",
      "active",
      "resolved",
      "success",
      "sent",
      "verified",
    ].includes(s)
  ) {
    return "green";
  }
  if (["degraded", "queued", "validating", "generating", "in_review", "in_progress", "awaiting_user", "scheduled", "draft", "warn_only", "throttle_ai"].includes(s)) {
    return "amber";
  }
  if (["unavailable", "failed", "suspended", "cancelled", "archived", "urgent", "closed", "disable_new_generation"].includes(s)) {
    return "red";
  }
  if (s === "ongoing" || s === "high") return "teal";
  if (s.includes("ai") || s === "super_admin") return "purple";
  return "neutral";
}

export function StatusBadge({
  label,
  tone,
  icon,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: ReactNode;
}) {
  const resolved = tone ?? inferStatusTone(label);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${TONE_MAP[resolved]}`}
    >
      {icon}
      <span>{label.replace(/_/g, " ")}</span>
    </span>
  );
}
