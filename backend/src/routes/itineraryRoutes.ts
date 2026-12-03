import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import {
  createDefaultUserState,
  type PlannerRepository,
  type StoredItineraryRecord,
  type StoredJobRecord,
} from "../repositories/plannerRepository.js";
import type { RouteCalculationService } from "../services/routeCalculationService.js";
import type { RouteOptimizationService } from "../services/routeOptimizationService.js";
import { assertWithinDailyLimit } from "../services/usageLimitService.js";
import type { ItineraryUserState } from "../types/shared.js";
import { hashCanonicalObject } from "../utils/crypto.js";
import {
  isSafeRecordKey,
  UpdateActivityStateSchema,
  UpdateMetadataSchema,
  UpdatePackingSchema,
} from "../validation/itineraryStateSchemas.js";
import { createTripPlanningRequestSchema } from "../validation/requestSchemas.js";

const ApplyRouteChangeSchema = z.object({
  proposalId: z.string().min(1).max(120).optional(),
  orderedDestinations: z.array(z.string().min(1).max(120)).min(1).max(12).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

function toItineraryDTO(
  rec: StoredItineraryRecord,
  userState: ItineraryUserState
) {
  return {
    id: rec.id,
    userId: rec.userId,
    status: "completed" as const,
    itineraryVersion: rec.itineraryVersion ?? 1,
    tripRequest: rec.tripRequest,
    itinerary: rec.itinerary,
    userState,
    providerModel: rec.providerModel,
    createdAt: rec.createdAt.toISOString(),
    updatedAt: rec.updatedAt.toISOString(),
  };
}

async function requireOwnedItinerary(
  repository: PlannerRepository,
  id: string,
  userId: string
): Promise<StoredItineraryRecord> {
  const rec = await repository.getItineraryById(id);
  if (!rec) {
    throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
  }
  if (rec.userId !== userId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this itinerary."
    );
  }
  return rec;
}

function toJobDTO(job: StoredJobRecord) {
  return {
    jobId: job.jobId,
    status: job.status,
    stageLabel: job.stageLabel,
    attempt: job.attempt,
    maxAttempts: job.maxAttempts,
    ...(job.itineraryId ? { itineraryId: job.itineraryId } : {}),
    ...(job.error ? { error: job.error } : {}),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export function createItineraryRouter(deps: {
  repository: PlannerRepository;
  adminRepository?: AdminRepository;
  maxTripDays: number;
  dailyLimit: number;
  maxJobAttempts: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  onJobQueued?: () => void;
  routeCalculationService?: RouteCalculationService;
  routeOptimizationService?: RouteOptimizationService;
}) {
  const router = Router();
  const TripRequestSchema = createTripPlanningRequestSchema(deps.maxTripDays);
  const rateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  // POST /api/itineraries/generate
  router.post(
    "/generate",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsedRequest = TripRequestSchema.parse(req.body);

        const headerIdempotency = req.headers["idempotency-key"];
        const idempotencyKey =
          typeof headerIdempotency === "string" && headerIdempotency.trim()
            ? headerIdempotency.trim().slice(0, 120)
            : undefined;

        if (idempotencyKey) {
          const byKey = await deps.repository.findJobByIdempotencyKey(
            userId,
            idempotencyKey
          );
          if (byKey) {
            res.status(202).json({
              success: true,
              duplicate: true,
              data: toJobDTO(byKey),
            });
            return;
          }
        }

        // Canonical hash ignores requestId/createdAt/accountId so identical trip specs reuse active/completed jobs
        const hashableSpec = {
          mode: parsedRequest.mode,
          origin: parsedRequest.origin,
          destinations: parsedRequest.destinations,
          journeyType: parsedRequest.journeyType,
          dates: parsedRequest.dates,
          travellers: parsedRequest.travellers,
          transport: parsedRequest.transport,
          budget: parsedRequest.budget,
          preferences: parsedRequest.preferences,
        };
        const requestHash = hashCanonicalObject(hashableSpec);

        const existingByHash =
          await deps.repository.findActiveOrCompletedJobByHash(
            userId,
            requestHash
          );
        if (existingByHash) {
          res.status(202).json({
            success: true,
            duplicate: true,
            data: toJobDTO(existingByHash),
          });
          return;
        }

        await assertWithinDailyLimit(deps.repository, userId, deps.dailyLimit, {
          adminRepository: deps.adminRepository,
          feature: "generate",
        });

        const jobId = `job-${crypto.randomUUID().slice(0, 12)}`;
        const created = await deps.repository.createJob({
          jobId,
          userId,
          idempotencyKey,
          requestHash,
          tripRequest: {
            ...parsedRequest,
            accountId: userId,
          },
          maxAttempts: deps.maxJobAttempts,
        });

        deps.onJobQueued?.();

        res.status(202).json({
          success: true,
          duplicate: false,
          data: toJobDTO(created),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/jobs/:jobId
  router.get(
    "/jobs/:jobId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const job = await deps.repository.getJobById(req.params.jobId);
        if (!job) {
          throw new HttpError(404, "JOB_NOT_FOUND", "Generation job not found.");
        }
        if (job.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to access this generation job."
          );
        }

        res.status(200).json({
          success: true,
          data: toJobDTO(job),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/jobs/:jobId/retry
  router.post(
    "/jobs/:jobId/retry",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const job = await deps.repository.getJobById(req.params.jobId);
        if (!job) {
          throw new HttpError(404, "JOB_NOT_FOUND", "Generation job not found.");
        }
        if (job.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to retry this generation job."
          );
        }
        if (job.status !== "failed") {
          throw new HttpError(
            409,
            "JOB_NOT_RETRYABLE",
            `Only failed jobs can be retried (current status: ${job.status}).`
          );
        }
        if (job.attempt >= job.maxAttempts) {
          throw new HttpError(
            409,
            "MAX_RETRIES_REACHED",
            "This generation job has reached the maximum allowed retry attempts."
          );
        }

        await assertWithinDailyLimit(deps.repository, userId, deps.dailyLimit, {
          adminRepository: deps.adminRepository,
          feature: "generate",
        });

        const requeued = await deps.repository.requeueFailedJob(job.jobId);
        if (!requeued) {
          throw new HttpError(
            409,
            "RETRY_CONFLICT",
            "Unable to re-queue generation job."
          );
        }

        deps.onJobQueued?.();

        res.status(202).json({
          success: true,
          data: toJobDTO(requeued),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries
  router.get("/", requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.auth!.userId;
      const items = await deps.repository.listItinerariesByUser(userId);
      const stateMap = await deps.repository.getUserStatesByItineraryIds(
        userId,
        items.map((item) => item.id)
      );
      res.status(200).json({
        success: true,
        data: items.map((rec) =>
          toItineraryDTO(rec, stateMap.get(rec.id) ?? createDefaultUserState())
        ),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/itineraries/:id
  router.get(
    "/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const userState = await deps.repository.getItineraryUserState(
          userId,
          rec.id
        );

        res.status(200).json({
          success: true,
          data: toItineraryDTO(rec, userState),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/metadata
  router.patch(
    "/:id/metadata",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = UpdateMetadataSchema.parse(req.body);
        const userState = await deps.repository.updateItineraryMetadata(
          userId,
          rec.id,
          parsed
        );

        res.status(200).json({
          success: true,
          data: userState,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/activities/:activityId
  router.patch(
    "/:id/activities/:activityId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const activityId = req.params.activityId;
        if (!isSafeRecordKey(activityId)) {
          throw new HttpError(
            400,
            "INVALID_ACTIVITY_ID",
            "Invalid activity identifier format."
          );
        }

        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );

        const validActivityIds = new Set(
          rec.itinerary.days.flatMap((day) => day.activities.map((a) => a.id))
        );
        if (!validActivityIds.has(activityId)) {
          throw new HttpError(
            400,
            "INVALID_ACTIVITY_ID",
            "Activity identifier does not exist in this itinerary."
          );
        }

        const parsed = UpdateActivityStateSchema.parse(req.body);
        const userState = await deps.repository.updateActivityState(
          userId,
          rec.id,
          activityId,
          parsed
        );

        res.status(200).json({
          success: true,
          data: userState,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/packing
  router.patch(
    "/:id/packing",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = UpdatePackingSchema.parse(req.body);

        if (parsed.action === "toggleBuiltIn") {
          const validBuiltInIds = new Set(
            rec.itinerary.packingChecklist.map((_, index) => `ai-${index}`)
          );
          if (
            !isSafeRecordKey(parsed.itemId) ||
            !validBuiltInIds.has(parsed.itemId)
          ) {
            throw new HttpError(
              400,
              "INVALID_PACKING_ITEM_ID",
              "Packing checklist item does not exist in this itinerary."
            );
          }
        } else if (
          parsed.action === "toggleCustom" ||
          parsed.action === "removeCustom"
        ) {
          if (!isSafeRecordKey(parsed.itemId)) {
            throw new HttpError(
              400,
              "INVALID_PACKING_ITEM_ID",
              "Invalid custom packing item identifier."
            );
          }
        }

        const userState = await deps.repository.updatePackingState(
          userId,
          rec.id,
          parsed
        );

        res.status(200).json({
          success: true,
          data: userState,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/route
  router.get(
    "/:id/route",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!deps.routeCalculationService) {
          throw new HttpError(
            503,
            "ROUTE_SERVICE_UNAVAILABLE",
            "Route calculation service is unavailable."
          );
        }
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const route =
          await deps.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: rec.id,
            itineraryVersion: rec.itineraryVersion ?? 1,
            tripRequest: rec.tripRequest,
            itinerary: rec.itinerary,
          });
        res.status(200).json({
          success: true,
          data: route,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/route/:day
  router.get(
    "/:id/route/:day",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!deps.routeCalculationService) {
          throw new HttpError(
            503,
            "ROUTE_SERVICE_UNAVAILABLE",
            "Route calculation service is unavailable."
          );
        }
        const dayNumber = Number(req.params.day);
        if (!Number.isInteger(dayNumber) || dayNumber < 1) {
          throw new HttpError(400, "INVALID_DAY_NUMBER", "Invalid day number.");
        }
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const route =
          await deps.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: rec.id,
            itineraryVersion: rec.itineraryVersion ?? 1,
            tripRequest: rec.tripRequest,
            itinerary: rec.itinerary,
          });

        const daySummary = route.daySummaries.find(
          (d) => d.dayNumber === dayNumber
        );
        if (!daySummary) {
          throw new HttpError(
            404,
            "DAY_ROUTE_NOT_FOUND",
            `No route found for Day ${dayNumber}.`
          );
        }
        const segments = route.segments.filter((s) => s.dayNumber === dayNumber);
        const segWaypointIds = new Set(
          segments.flatMap((s) => [s.fromInternalId, s.toInternalId])
        );
        const waypoints = route.waypoints.filter(
          (w) =>
            segWaypointIds.has(w.internalId) ||
            daySummary.waypointIds.includes(w.internalId)
        );
        const dayIssues = route.feasibility.issues.filter(
          (i) => i.dayNumber === undefined || i.dayNumber === dayNumber
        );

        res.status(200).json({
          success: true,
          data: {
            itineraryId: rec.id,
            dayNumber,
            mode: route.mode,
            daySummary,
            waypoints,
            segments,
            issues: dayIssues,
            attributionText: route.attributionText,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/route/apply
  router.post(
    "/:id/route/apply",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (
          !deps.routeOptimizationService ||
          !deps.routeCalculationService
        ) {
          throw new HttpError(
            503,
            "ROUTE_SERVICE_UNAVAILABLE",
            "Route optimization service is unavailable."
          );
        }
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = ApplyRouteChangeSchema.parse(req.body);
        const currentVersion = rec.itineraryVersion ?? 1;

        if (
          parsed.expectedVersion !== undefined &&
          parsed.expectedVersion !== currentVersion
        ) {
          throw new HttpError(
            409,
            "ITINERARY_VERSION_CONFLICT",
            "Itinerary was modified elsewhere; please refresh before applying route changes."
          );
        }

        const { nextItinerary, nextTripRequest } =
          await deps.routeOptimizationService.applyProposalOrManualOrder({
            userId,
            itineraryId: rec.id,
            currentVersion,
            tripRequest: rec.tripRequest,
            itinerary: rec.itinerary,
            proposalId: parsed.proposalId,
            orderedDestinations: parsed.orderedDestinations,
          });

        const { updated, conflict } =
          await deps.repository.applyItineraryRouteUpdate({
            id: rec.id,
            userId,
            expectedVersion: currentVersion,
            nextItinerary,
            nextTripRequest,
          });

        if (conflict || !updated) {
          throw new HttpError(
            409,
            "ITINERARY_VERSION_CONFLICT",
            "Concurrent itinerary update detected; please retry."
          );
        }

        const updatedRoute =
          await deps.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: updated.id,
            itineraryVersion: updated.itineraryVersion,
            tripRequest: updated.tripRequest,
            itinerary: updated.itinerary,
            forceRecalculate: true,
          });

        const userState = await deps.repository.getItineraryUserState(
          userId,
          updated.id
        );

        res.status(200).json({
          success: true,
          data: {
            itineraryRecord: toItineraryDTO(updated, userState),
            route: updatedRoute,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /api/itineraries/:id
  router.delete(
    "/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        await requireOwnedItinerary(deps.repository, req.params.id, userId);

        await deps.repository.deleteItineraryById(req.params.id, userId);
        res.status(200).json({
          success: true,
          data: { deleted: true, id: req.params.id },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
