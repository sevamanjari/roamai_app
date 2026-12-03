import { Router } from "express";
import type { AIProvider } from "../ai/aiProvider.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { TravelContextProviders } from "../providers/travelContextProviders.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { runDestinationDiscovery } from "../services/discoveryService.js";
import { DiscoveryRequestSchema } from "../validation/requestSchemas.js";

export function createAIRouter(deps: {
  aiProvider: AIProvider;
  contextProviders: TravelContextProviders;
  repository: PlannerRepository;
  adminRepository?: AdminRepository;
  dailyLimit: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const rateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  router.post(
    "/discover",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = DiscoveryRequestSchema.parse(req.body);
        const result = await runDestinationDiscovery({
          userId,
          request: parsed,
          aiProvider: deps.aiProvider,
          contextProviders: deps.contextProviders,
          repository: deps.repository,
          adminRepository: deps.adminRepository,
          dailyLimit: deps.dailyLimit,
        });

        res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
