import type { AdminRepository } from "../repositories/adminRepository.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { HttpError } from "../middleware/errorHandler.js";
import { evaluateCostThresholds } from "./adminService.js";

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Rough token-based cost estimator for usage telemetry; returns null if token counts are zero.
 */
export function estimateFlashCostUsd(
  inputTokens: number,
  outputTokens: number
): number | null {
  if (inputTokens <= 0 && outputTokens <= 0) return null;
  // Approximate Flash-tier pricing per 1M tokens for observability only
  const inputCost = (inputTokens / 1_000_000) * 0.15;
  const outputCost = (outputTokens / 1_000_000) * 0.6;
  return Number((inputCost + outputCost).toFixed(6));
}

export async function assertWithinDailyLimit(
  repository: PlannerRepository,
  userId: string,
  dailyLimit: number,
  options?: {
    adminRepository?: AdminRepository;
    feature?: "discover" | "generate" | "assistant";
  }
): Promise<void> {
  const adminRepo = options?.adminRepository;
  let effectiveLimit = dailyLimit;

  if (adminRepo) {
    const cfg = await adminRepo.getApplicationConfig();
    if (cfg.maintenanceMode) {
      throw new HttpError(
        503,
        "SERVICE_MAINTENANCE",
        cfg.maintenanceMessage ||
          "Service is temporarily in maintenance mode. Downloaded offline trips remain accessible."
      );
    }

    if (
      (options?.feature === "discover" && !cfg.featureFlags.aiDiscoveryEnabled) ||
      (options?.feature === "generate" && !cfg.featureFlags.aiGenerationEnabled) ||
      (options?.feature === "assistant" && !cfg.featureFlags.aiAssistantEnabled)
    ) {
      throw new HttpError(
        503,
        "FEATURE_DISABLED",
        "This AI feature is currently disabled by application configuration."
      );
    }

    const now = new Date();
    const spendTotals = await adminRepo.getSpendTotals(
      getUtcDateKey(now),
      now.toISOString().slice(0, 7)
    );
    const costCheck = evaluateCostThresholds({
      costControls: cfg.costControls,
      dailySpendUsd: spendTotals.dailySpendUsd,
      monthlySpendUsd: spendTotals.monthlySpendUsd,
    });
    if (!costCheck.allowed) {
      throw new HttpError(
        503,
        "AI_TEMPORARILY_DISABLED",
        costCheck.reason ||
          "New AI generation is temporarily paused by cost controls."
      );
    }

    const overrides = await adminRepo.getUserUsageLimitOverrides(userId);
    if (options?.feature === "assistant") {
      const globalAssistantLimit =
        cfg.configVersion > 1
          ? cfg.dailyAssistantRequestLimit
          : Math.min(dailyLimit, cfg.dailyAssistantRequestLimit ?? dailyLimit);
      effectiveLimit = overrides.dailyAssistantLimit ?? globalAssistantLimit;
    } else {
      const globalGenerationLimit =
        cfg.configVersion > 1
          ? cfg.dailyItineraryGenerationLimit
          : Math.min(dailyLimit, cfg.dailyItineraryGenerationLimit ?? dailyLimit);
      effectiveLimit = overrides.dailyGenerationLimit ?? globalGenerationLimit;
    }
  }

  const dateKey = getUtcDateKey();
  const isAssistant = options?.feature === "assistant";
  const count = isAssistant
    ? await repository.getDailyAssistantUsageCount(userId, dateKey)
    : await repository.getDailyUsageCount(userId, dateKey);
  if (count >= effectiveLimit) {
    throw new HttpError(
      429,
      isAssistant ? "DAILY_ASSISTANT_LIMIT_EXCEEDED" : "DAILY_LIMIT_EXCEEDED",
      isAssistant
        ? `Daily AI assistant limit (${effectiveLimit} messages) reached. Try again tomorrow.`
        : `Daily AI generation limit (${effectiveLimit}) reached for today. Please try again tomorrow.`
    );
  }
}
