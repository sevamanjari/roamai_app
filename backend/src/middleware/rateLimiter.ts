import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "./auth.js";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
}

/**
 * Per-user sliding window rate limiter with automatic stale bucket pruning.
 */
export function createUserRateLimiter(options: RateLimiterOptions) {
  const hitsByUser = new Map<string, number[]>();

  return function rateLimitMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const userId = req.auth?.userId || req.ip || "anonymous";
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const existing = (hitsByUser.get(userId) || []).filter((ts) => ts > cutoff);
    if (existing.length >= options.maxRequests) {
      const oldest = existing[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: `Too many AI requests. Please wait ${retryAfterSec}s before trying again.`,
        },
      });
      return;
    }

    existing.push(now);
    hitsByUser.set(userId, existing);
    next();
  };
}
