import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { sanitizeAnalyticsMetadata } from "../services/adminService.js";
import type { PublicAppConfigDTO } from "../types/shared.js";
import { TrackAnalyticsEventSchema } from "../validation/adminSchemas.js";

/**
 * Safe public/mobile endpoints exposing published destination catalogue,
 * public app configuration/feature flags, and consent-gated privacy-safe analytics.
 */
export function createPublicPlatformRouter(deps: {
  adminRepository: AdminRepository;
  plannerRepository: PlannerRepository;
}) {
  const router = Router();

  // GET /api/destinations — Published destinations for mobile Explore
  router.get("/destinations", async (req, res, next) => {
    try {
      const cfg = await deps.adminRepository.getApplicationConfig();
      const destinations = await deps.adminRepository.listDestinations({
        status: "published",
        category:
          typeof req.query.category === "string"
            ? req.query.category
            : undefined,
        featuredOnly: req.query.featuredOnly === "true",
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      });

      res.setHeader("Cache-Control", "public, max-age=300");
      res.status(200).json({
        success: true,
        data: {
          remoteEnabled: cfg.featureFlags.exploreRemoteCatalogueEnabled,
          items: destinations,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/config/public — Only safe public configuration & feature flags (zero secrets)
  router.get("/config/public", async (_req, res, next) => {
    try {
      const cfg = await deps.adminRepository.getApplicationConfig();
      const publicConfig: PublicAppConfigDTO = {
        configVersion: cfg.configVersion,
        maintenanceMode: cfg.maintenanceMode,
        maintenanceMessage: cfg.maintenanceMessage,
        minSupportedAppVersion: cfg.minSupportedAppVersion,
        recommendedAppVersion: cfg.recommendedAppVersion,
        maxTripDays: cfg.maxTripDays,
        defaultCurrency: cfg.defaultCurrency,
        defaultLanguage: cfg.defaultLanguage,
        featureFlags: { ...cfg.featureFlags },
      };
      res.setHeader("Cache-Control", "public, max-age=60");
      res.status(200).json({ success: true, data: publicConfig });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/analytics/events — Honors PrivacyPreferences.analyticsOptIn & feature flag
  router.post(
    "/analytics/events",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = TrackAnalyticsEventSchema.parse(req.body ?? {});
        const userId = req.auth!.userId;
        const [cfg, privacy] = await Promise.all([
          deps.adminRepository.getApplicationConfig(),
          deps.plannerRepository.getPrivacyPreferences(userId),
        ]);

        if (
          !cfg.featureFlags.analyticsCollectionEnabled ||
          !privacy.analyticsOptIn
        ) {
          res.status(200).json({
            success: true,
            data: { recorded: false, reason: "ANALYTICS_OPTED_OUT" },
          });
          return;
        }

        const event = await deps.adminRepository.recordAnalyticsEvent({
          eventName: parsed.eventName,
          userId,
          metadata: sanitizeAnalyticsMetadata(parsed.metadata),
        });
        res.status(201).json({
          success: true,
          data: { recorded: true, eventId: event.eventId },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
