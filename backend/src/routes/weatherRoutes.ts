import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type { WeatherService } from "../services/weatherService.js";
import {
  ClimateQuerySchema,
  CoordinatesQuerySchema,
  RegisterPushTokenSchema,
  RemovePushTokenSchema,
  UpdateNotificationPreferencesSchema,
} from "../validation/weatherSchemas.js";

export function createWeatherRouter(deps: {
  weatherService: WeatherService;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const limiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  // GET /api/weather/current?lat=&lon=&locationName=
  router.get(
    "/current",
    requireAuth,
    limiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const q = CoordinatesQuerySchema.parse(req.query);
        const data = await deps.weatherService.getCurrentWeather({
          latitude: q.lat,
          longitude: q.lon,
          locationName: q.locationName,
        });
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/weather/forecast?lat=&lon=&startDate=&endDate=&locationName=
  router.get(
    "/forecast",
    requireAuth,
    limiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const q = CoordinatesQuerySchema.parse(req.query);
        const today = new Date().toISOString().slice(0, 10);
        const startDate = q.startDate ?? today;
        const endDate =
          q.endDate ??
          new Date(Date.parse(`${startDate}T00:00:00Z`) + 6 * 86400000)
            .toISOString()
            .slice(0, 10);

        if (endDate < startDate) {
          throw new HttpError(
            400,
            "INVALID_DATE_RANGE",
            "endDate must be on or after startDate."
          );
        }

        const data = await deps.weatherService.getForecastForLocation({
          latitude: q.lat,
          longitude: q.lon,
          locationName: q.locationName || "Selected Location",
          startDate,
          endDate,
        });
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/weather/climate?lat=&lon=&month=&locationName=
  router.get(
    "/climate",
    requireAuth,
    limiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const q = ClimateQuerySchema.parse(req.query);
        const data = await deps.weatherService.getHistoricalClimate({
          latitude: q.lat,
          longitude: q.lon,
          month: q.month,
          locationName: q.locationName,
        });
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createTripWeatherRouter(deps: {
  repository: PlannerRepository;
  weatherService: WeatherService;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const refreshLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: Math.max(5, Math.floor(deps.rateLimitMaxRequests / 2)),
  });

  // GET /api/itineraries/:id/weather
  router.get(
    "/:id/weather",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await deps.repository.getItineraryById(req.params.id);
        if (!rec) {
          throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
        }
        if (rec.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to access weather for this trip."
          );
        }

        const snapshot = await deps.weatherService.getOrRefreshTripWeather({
          userId,
          record: rec,
          forceRefresh: false,
        });
        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/weather/days/:dayNumber
  router.get(
    "/:id/weather/days/:dayNumber",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const dayNumber = Number(req.params.dayNumber);
        if (!Number.isInteger(dayNumber) || dayNumber < 1) {
          throw new HttpError(400, "INVALID_DAY_NUMBER", "Invalid day number.");
        }
        const userId = req.auth!.userId;
        const rec = await deps.repository.getItineraryById(req.params.id);
        if (!rec) {
          throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
        }
        if (rec.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to access weather for this trip."
          );
        }

        const snapshot = await deps.weatherService.getOrRefreshTripWeather({
          userId,
          record: rec,
          forceRefresh: false,
        });
        const dayBundle = snapshot.days.find((d) => d.dayNumber === dayNumber);
        if (!dayBundle) {
          throw new HttpError(
            404,
            "DAY_WEATHER_NOT_FOUND",
            `Weather data not found for Day ${dayNumber}.`
          );
        }
        res.status(200).json({ success: true, data: dayBundle });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/weather/refresh
  router.post(
    "/:id/weather/refresh",
    requireAuth,
    refreshLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await deps.repository.getItineraryById(req.params.id);
        if (!rec) {
          throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
        }
        if (rec.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to refresh weather for this trip."
          );
        }

        const snapshot = await deps.weatherService.getOrRefreshTripWeather({
          userId,
          record: rec,
          forceRefresh: true,
          respectRefreshLimit: true,
        });
        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createAlertsAndNotificationsRouter(deps: {
  repository: PlannerRepository;
}) {
  const router = Router();

  // GET /api/alerts
  router.get(
    "/alerts",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const tripId =
          typeof req.query.tripId === "string" && req.query.tripId.trim()
            ? req.query.tripId.trim()
            : undefined;
        const unreadOnly = req.query.unreadOnly === "true";
        const limit =
          typeof req.query.limit === "string"
            ? Number(req.query.limit) || 50
            : 50;

        const alerts = await deps.repository.listWeatherAlertsByUser(userId, {
          tripId,
          unreadOnly,
          limit,
        });
        res.status(200).json({ success: true, data: alerts });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/alerts/:alertId/read
  router.patch(
    "/alerts/:alertId/read",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const updated = await deps.repository.markWeatherAlertRead(
          userId,
          req.params.alertId
        );
        if (!updated) {
          throw new HttpError(404, "ALERT_NOT_FOUND", "Alert not found.");
        }
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/alerts/read-all
  router.post(
    "/alerts/read-all",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const tripId =
          typeof req.body?.tripId === "string" && req.body.tripId.trim()
            ? req.body.tripId.trim()
            : undefined;
        const updatedCount = await deps.repository.markAllWeatherAlertsRead(
          userId,
          tripId
        );
        res.status(200).json({ success: true, data: { updatedCount } });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/alerts/preferences
  router.get(
    "/alerts/preferences",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prefs = await deps.repository.getNotificationPreferences(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: prefs });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/alerts/preferences
  router.patch(
    "/alerts/preferences",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const patch = UpdateNotificationPreferencesSchema.parse(req.body ?? {});
        const updated = await deps.repository.updateNotificationPreferences(
          req.auth!.userId,
          patch
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/notifications/tokens
  router.post(
    "/notifications/tokens",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = RegisterPushTokenSchema.parse(req.body ?? {});
        const saved = await deps.repository.upsertDevicePushToken({
          userId: req.auth!.userId,
          token: parsed.token,
          platform: parsed.platform,
          deviceLabel: parsed.deviceLabel,
        });
        res.status(201).json({ success: true, data: saved });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /api/notifications/tokens
  router.delete(
    "/notifications/tokens",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = RemovePushTokenSchema.parse(req.body ?? {});
        const removed = await deps.repository.removeDevicePushToken(
          req.auth!.userId,
          parsed.token
        );
        res.status(200).json({ success: true, data: { removed } });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

