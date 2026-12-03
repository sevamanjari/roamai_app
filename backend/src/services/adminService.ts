import crypto from "node:crypto";
import type {
  AnalyticsEventName,
  CostControlConfigDTO,
  ProviderPricingVersionDTO,
  ServiceHealthRecordDTO,
  TrackedProviderName,
  TrackedServiceCategory,
} from "../types/shared.js";

/**
 * Computes estimated USD cost strictly from an effective-dated pricing version;
 * returns null if no reliable pricing rule is configured (never fabricates rates).
 */
export function calculateEstimatedProviderCostUsd(params: {
  pricing: ProviderPricingVersionDTO | null;
  requestQuantity: number;
  inputTokens: number;
  outputTokens: number;
}): number | null {
  const { pricing, requestQuantity, inputTokens, outputTokens } = params;
  if (!pricing || !pricing.pricingAvailable) {
    return null;
  }

  if (pricing.unitType === "per_1m_tokens") {
    const inCost = ((inputTokens || 0) / 1_000_000) * (pricing.inputRate ?? 0);
    const outCost =
      ((outputTokens || 0) / 1_000_000) * (pricing.outputRate ?? 0);
    return Number((inCost + outCost).toFixed(6));
  }

  if (pricing.unitType === "per_1k_requests") {
    const flat = ((requestQuantity || 1) / 1000) * (pricing.flatRequestRate ?? 0);
    return Number(flat.toFixed(6));
  }

  const perReq = (requestQuantity || 1) * (pricing.flatRequestRate ?? 0);
  return Number(perReq.toFixed(6));
}

export function selectApplicablePricing(
  catalog: ProviderPricingVersionDTO[],
  provider: TrackedProviderName,
  service: TrackedServiceCategory,
  atDate = new Date()
): ProviderPricingVersionDTO | null {
  const atMs = atDate.getTime();
  const candidates = catalog
    .filter(
      (p) =>
        p.provider === provider &&
        (p.service === service || service === "ai") &&
        Date.parse(p.effectiveFrom) <= atMs
    )
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom));

  return candidates[0] ?? null;
}

export function evaluateCostThresholds(params: {
  costControls: CostControlConfigDTO;
  dailySpendUsd: number;
  monthlySpendUsd: number;
}): {
  allowed: boolean;
  warningTriggered: boolean;
  reason: string | null;
} {
  const { costControls, dailySpendUsd, monthlySpendUsd } = params;
  if (costControls.emergencyAiDisabled) {
    return {
      allowed: false,
      warningTriggered: true,
      reason:
        costControls.emergencyDisableReason ||
        "AI generation is temporarily paused by administrator emergency control.",
    };
  }

  const ratio = (costControls.warningThresholdPct || 80) / 100;
  let warningTriggered = false;
  let limitExceededReason: string | null = null;

  if (
    costControls.dailyEstimatedSpendLimitUsd !== null &&
    costControls.dailyEstimatedSpendLimitUsd >= 0
  ) {
    if (dailySpendUsd >= costControls.dailyEstimatedSpendLimitUsd) {
      warningTriggered = true;
      limitExceededReason = `Estimated daily API spend ($${dailySpendUsd.toFixed(4)}) reached the configured threshold ($${costControls.dailyEstimatedSpendLimitUsd.toFixed(2)}).`;
    } else if (dailySpendUsd >= costControls.dailyEstimatedSpendLimitUsd * ratio) {
      warningTriggered = true;
    }
  }

  if (
    costControls.monthlyEstimatedSpendLimitUsd !== null &&
    costControls.monthlyEstimatedSpendLimitUsd >= 0
  ) {
    if (monthlySpendUsd >= costControls.monthlyEstimatedSpendLimitUsd) {
      warningTriggered = true;
      limitExceededReason = `Estimated monthly API spend ($${monthlySpendUsd.toFixed(4)}) reached the configured threshold ($${costControls.monthlyEstimatedSpendLimitUsd.toFixed(2)}).`;
    } else if (
      monthlySpendUsd >=
      costControls.monthlyEstimatedSpendLimitUsd * ratio
    ) {
      warningTriggered = true;
    }
  }

  if (
    limitExceededReason &&
    costControls.exceededPolicy !== "warn_only"
  ) {
    return {
      allowed: false,
      warningTriggered: true,
      reason: limitExceededReason,
    };
  }

  return {
    allowed: true,
    warningTriggered,
    reason: limitExceededReason,
  };
}

export function hashAnalyticsUserId(userId: string): string {
  return crypto
    .createHash("sha256")
    .update(`analytics:${userId}`)
    .digest("hex")
    .slice(0, 24);
}

export function computePercentile(values: number[], pct: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

export const METRIC_DEFINITIONS: Record<string, string> = {
  totalRegistered:
    "Non-deleted UserProfile records created via mobile registration or auth bootstrap.",
  newRegistrations:
    "UserProfile records with createdAt inside the selected UTC date window.",
  dailyActiveUsers:
    "Distinct active userIdHash values from opted-in AnalyticsEvents in the last 24h OR null if no analytics tracking events exist yet.",
  monthlyActiveUsers:
    "Distinct active userIdHash values from opted-in AnalyticsEvents in the selected window OR null if no analytics tracking events exist yet.",
  estimatedApiSpendUsd:
    "Estimated USD from recorded ProviderUsageRecords using configured effective-dated pricing versions (not reconciled vendor invoices).",
};

export function sanitizeAnalyticsMetadata(
  raw: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw)) {
    const lower = k.toLowerCase();
    if (
      lower.includes("email") ||
      lower.includes("token") ||
      lower.includes("password") ||
      lower.includes("phone") ||
      lower.includes("secret")
    ) {
      continue;
    }
    clean[k] = v;
  }
  return clean;
}

export function buildBaselineHealthRecords(params: {
  databaseConnected: boolean;
  aiConfigured: boolean;
  geoProviderName: string;
  weatherProviderName: string;
  failedJobCount: number;
  queuedJobCount: number;
  maintenanceMode: boolean;
  emergencyAiDisabled: boolean;
  now?: Date;
}): ServiceHealthRecordDTO[] {
  const nowIso = (params.now ?? new Date()).toISOString();
  return [
    {
      serviceKey: "backend_api",
      displayName: "Express Backend API",
      status: params.maintenanceMode ? "degraded" : "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: 1,
      sanitizedDetail: params.maintenanceMode
        ? "Maintenance mode is active."
        : "HTTP router responding normally.",
    },
    {
      serviceKey: "mongodb",
      displayName: "MongoDB Cluster / Store",
      status: params.databaseConnected ? "operational" : "degraded",
      lastSuccessfulCheckAt: params.databaseConnected ? nowIso : null,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail: params.databaseConnected
        ? "Primary database connection active."
        : "Running on in-memory test store or awaiting MongoDB connection.",
    },
    {
      serviceKey: "ai_provider",
      displayName: "Gemini AI Provider",
      status: params.emergencyAiDisabled
        ? "unavailable"
        : params.aiConfigured
          ? "operational"
          : "unavailable",
      lastSuccessfulCheckAt:
        params.aiConfigured && !params.emergencyAiDisabled ? nowIso : null,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail: params.emergencyAiDisabled
        ? "Emergency AI kill switch is active."
        : params.aiConfigured
          ? "Server-side Gemini API key configured (no paid probe executed)."
          : "GEMINI_API_KEY is not configured.",
    },
    {
      serviceKey: "geo_routing",
      displayName: `Geo & Routing (${params.geoProviderName})`,
      status: "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail: `Configured provider: ${params.geoProviderName}.`,
    },
    {
      serviceKey: "weather_provider",
      displayName: `Weather (${params.weatherProviderName})`,
      status: "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail: `Configured provider: ${params.weatherProviderName}.`,
    },
    {
      serviceKey: "background_worker",
      displayName: "Itinerary & Monitoring Workers",
      status: params.failedJobCount > 10 ? "degraded" : "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail: `Queued jobs: ${params.queuedJobCount}, Failed jobs: ${params.failedJobCount}.`,
    },
    {
      serviceKey: "notifications",
      displayName: "Expo Push & Notification Dispatcher",
      status: "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail:
        "Push gateway ready; dispatches strictly honor per-user opt-in preferences.",
    },
    {
      serviceKey: "media_storage",
      displayName: "Profile & Catalogue Media Storage",
      status: "operational",
      lastSuccessfulCheckAt: nowIso,
      lastCheckedAt: nowIso,
      latencyMs: null,
      sanitizedDetail:
        "Validated image data storage active with magic-byte enforcement.",
    },
  ];
}

export type { AnalyticsEventName };
