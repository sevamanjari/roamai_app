import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { HttpError } from "../middleware/errorHandler.js";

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
  dailyLimit: number
): Promise<void> {
  const dateKey = getUtcDateKey();
  const count = await repository.getDailyUsageCount(userId, dateKey);
  if (count >= dailyLimit) {
    throw new HttpError(
      429,
      "DAILY_LIMIT_EXCEEDED",
      `Daily AI generation limit (${dailyLimit}) reached for today. Please try again tomorrow.`
    );
  }
}
