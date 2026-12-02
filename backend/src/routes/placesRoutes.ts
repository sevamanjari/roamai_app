import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { GeoVerificationService } from "../services/geoVerificationService.js";
import { sanitizeUserText } from "../validation/itineraryStateSchemas.js";

const PlaceSearchQuerySchema = z.object({
  q: z
    .string()
    .max(120)
    .transform(sanitizeUserText)
    .optional()
    .default(""),
  scope: z.enum(["all", "destinations"]).optional().default("all"),
  country: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(15).optional().default(8),
});

const NearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(500).max(50000).optional().default(15000),
  interests: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(15).optional().default(8),
});

export function createPlacesRouter(deps: {
  verificationService: GeoVerificationService;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const rateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  // GET /api/places/search
  router.get(
    "/search",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = PlaceSearchQuerySchema.parse(req.query);
        const result = await deps.verificationService.searchPlaces({
          userId,
          query: parsed.q,
          scope: parsed.scope,
          countryCode: parsed.country,
          limit: parsed.limit,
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

  // GET /api/places/nearby (must be before /:id)
  router.get(
    "/nearby",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = NearbyQuerySchema.parse(req.query);
        const interests = parsed.interests
          ? parsed.interests
              .split(",")
              .map((s) => sanitizeUserText(s))
              .filter(Boolean)
          : [];

        const result = await deps.verificationService.discoverNearbyAttractions({
          userId,
          latitude: parsed.lat,
          longitude: parsed.lng,
          radiusMeters: parsed.radiusMeters,
          interests,
          limit: parsed.limit,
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

  // GET /api/places/:id
  router.get(
    "/:id",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const placeId = decodeURIComponent(req.params.id || "").trim();
        if (!placeId || placeId.length > 200) {
          throw new HttpError(400, "INVALID_PLACE_ID", "Invalid place identifier.");
        }

        const location = await deps.verificationService.getPlaceDetails(
          userId,
          placeId
        );
        if (!location) {
          throw new HttpError(404, "PLACE_NOT_FOUND", "Place not found.");
        }

        res.status(200).json({
          success: true,
          data: location,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
