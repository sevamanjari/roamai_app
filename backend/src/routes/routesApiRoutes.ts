import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type { RouteCalculationService } from "../services/routeCalculationService.js";
import { evaluateRouteFeasibility } from "../services/routeFeasibilityService.js";
import type { RouteOptimizationService } from "../services/routeOptimizationService.js";
import type { OptimizationStopRef } from "../types/shared.js";

const ResolvedWaypointInputSchema = z.object({
  internalId: z.string().min(1).max(100),
  externalPlaceId: z.string().max(160).nullable().optional().default(null),
  displayName: z.string().min(1).max(160),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  category: z
    .enum(["origin", "destination", "stop", "attraction", "accommodation"])
    .optional()
    .default("destination"),
  dataSource: z.string().max(80).optional().default("client"),
  verificationStatus: z
    .enum(["verified", "curated_partial", "ambiguous", "unresolved"])
    .optional()
    .default("curated_partial"),
  lastVerifiedAt: z.string().nullable().optional().default(null),
});

const CalculateRouteSchema = z.object({
  stops: z.array(ResolvedWaypointInputSchema).min(2).max(25),
  mode: z
    .enum(["car", "bike", "walk", "train", "flight", "bus", "mixed"])
    .optional()
    .default("car"),
});

const OptimizeRouteSchema = z.object({
  itineraryId: z.string().min(1).max(120),
  fixedStopIds: z.array(z.string().max(120)).max(25).optional().default([]),
});

const ValidateRouteSchema = z.object({
  itineraryId: z.string().min(1).max(120),
  orderedDestinations: z.array(z.string().min(1).max(120)).min(1).max(12).optional(),
});

export function createRoutesApiRouter(deps: {
  repository: PlannerRepository;
  routeCalculationService: RouteCalculationService;
  routeOptimizationService: RouteOptimizationService;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const rateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  // POST /api/routes/calculate
  router.post(
    "/calculate",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = CalculateRouteSchema.parse(req.body);
        const result = await deps.routeCalculationService.calculateAdhocRoute({
          userId,
          stops: parsed.stops,
          mode: parsed.mode,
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

  // POST /api/routes/optimize
  router.post(
    "/optimize",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = OptimizeRouteSchema.parse(req.body);
        const rec = await deps.repository.getItineraryById(parsed.itineraryId);
        if (!rec) {
          throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
        }
        if (rec.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to optimize this itinerary."
          );
        }

        const routeRecord =
          await deps.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: rec.id,
            itineraryVersion: rec.itineraryVersion ?? 1,
            tripRequest: rec.tripRequest,
            itinerary: rec.itinerary,
          });

        const fixedSet = new Set(parsed.fixedStopIds);
        const originWp = routeRecord.waypoints[0];
        const stopsForOpt: OptimizationStopRef[] = [
          {
            internalId: originWp?.internalId ?? rec.tripRequest.origin.id,
            name: rec.tripRequest.origin.name,
            isMandatory: true,
            isFixedOrder: true,
            latitude:
              originWp?.latitude ??
              rec.tripRequest.origin.coordinates?.latitude ??
              null,
            longitude:
              originWp?.longitude ??
              rec.tripRequest.origin.coordinates?.longitude ??
              null,
          },
          ...rec.tripRequest.destinations.map((dest, idx) => {
            const matchedWp = routeRecord.waypoints.find(
              (w) =>
                w.displayName.toLowerCase().includes(dest.name.toLowerCase()) ||
                dest.name.toLowerCase().includes((w.city || w.displayName).toLowerCase())
            );
            const isLastOneWay =
              rec.tripRequest.journeyType === "one-way" &&
              idx === rec.tripRequest.destinations.length - 1;
            return {
              internalId: dest.id,
              name: dest.name,
              dayNumber: idx + 1,
              isMandatory: dest.isMandatory,
              isFixedOrder:
                fixedSet.has(dest.id) || (isLastOneWay && dest.isMandatory),
              latitude:
                matchedWp?.latitude ?? dest.coordinates?.latitude ?? null,
              longitude:
                matchedWp?.longitude ?? dest.coordinates?.longitude ?? null,
            };
          }),
        ];

        const proposal = await deps.routeOptimizationService.createProposal({
          userId,
          itineraryId: rec.id,
          itineraryVersion: rec.itineraryVersion ?? 1,
          tripRequest: rec.tripRequest,
          itinerary: rec.itinerary,
          stops: stopsForOpt,
        });

        res.status(200).json({
          success: true,
          data: proposal,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/routes/validate
  router.post(
    "/validate",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = ValidateRouteSchema.parse(req.body);
        const rec = await deps.repository.getItineraryById(parsed.itineraryId);
        if (!rec) {
          throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
        }
        if (rec.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to validate this itinerary."
          );
        }

        if (parsed.orderedDestinations) {
          const reorderCheck =
            deps.routeOptimizationService.validateManualReorder(
              rec.tripRequest.destinations,
              parsed.orderedDestinations,
              rec.tripRequest.journeyType
            );
          if (!reorderCheck.valid) {
            res.status(200).json({
              success: true,
              data: {
                validReorder: false,
                reorderReason: reorderCheck.reason,
                feasibility: null,
              },
            });
            return;
          }
        }

        const route =
          await deps.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: rec.id,
            itineraryVersion: rec.itineraryVersion ?? 1,
            tripRequest: rec.tripRequest,
            itinerary: rec.itinerary,
          });

        const feasibility = evaluateRouteFeasibility({
          request: rec.tripRequest,
          itinerary: rec.itinerary,
          daySummaries: route.daySummaries,
          waypoints: route.waypoints,
        });

        res.status(200).json({
          success: true,
          data: {
            validReorder: true,
            feasibility,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
