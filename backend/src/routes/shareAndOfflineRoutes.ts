import crypto from "node:crypto";
import { Router, type Response } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { GeoProvider } from "../providers/geo/geoProvider.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { OfflineTripPackageService } from "../services/offlineTripPackageService.js";
import {
  buildPublicItinerarySnapshot,
  computeEffectiveShareStatus,
  generateSecureShareToken,
  hashShareToken,
  renderPublicItineraryHtml,
  toTripShareSummaryDTO,
} from "../services/shareSnapshotService.js";
import { SynchronizationService } from "../services/synchronizationService.js";
import { DEFAULT_SHARE_SECTIONS } from "../types/shared.js";
import {
  CreateTripShareSchema,
  OfflineSyncBatchSchema,
} from "../validation/shareAndOfflineSchemas.js";

function setPublicSecurityHeaders(res: Response, isHtml = false): void {
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (isHtml) {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    );
  }
}

export function createShareAndOfflineRouter(deps: {
  repository: PlannerRepository;
  geoProvider?: GeoProvider;
}) {
  const router = Router();

  // POST /api/itineraries/:id/shares — Create a new read-only snapshot share link
  router.post(
    "/:id/shares",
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
            "You do not have permission to share this itinerary."
          );
        }

        const parsed = CreateTripShareSchema.parse(req.body ?? {});
        const selectedSections =
          parsed.selectedSections && parsed.selectedSections.length > 0
            ? Array.from(new Set(parsed.selectedSections))
            : [...DEFAULT_SHARE_SECTIONS];

        const expirationDays =
          parsed.expirationDays === undefined ? 30 : parsed.expirationDays;
        const now = new Date();
        const expiresAt =
          expirationDays !== null
            ? new Date(now.getTime() + expirationDays * 24 * 60 * 60 * 1000)
            : null;

        const [userState, route, financeState] = await Promise.all([
          deps.repository.getItineraryUserState(userId, rec.id),
          deps.repository.getItineraryRoute(userId, rec.id),
          selectedSections.includes("actualExpenses")
            ? deps.repository.getOrInitTripFinanceState(userId, rec)
            : Promise.resolve(null),
        ]);

        const snapshotPayload = buildPublicItinerarySnapshot({
          record: rec,
          userState,
          route,
          selectedSections,
          snapshotCreatedAt: now,
          ...(financeState
            ? {
                finance: {
                  currency: financeState.budget.currency,
                  categories: financeState.categories,
                  expenses: financeState.expenses,
                  travellerCount: rec.itinerary.travellerCount,
                },
              }
            : {}),
        });

        const shareId = `shr-${crypto.randomUUID().slice(0, 12)}`;
        const snapshotId = `snp-${crypto.randomUUID().slice(0, 12)}`;
        const { rawToken, tokenHash, tokenHint } = generateSecureShareToken();

        const createdShare = await deps.repository.createTripShareAndSnapshot({
          shareId,
          snapshotId,
          tripId: rec.id,
          ownerId: userId,
          itineraryVersion: rec.itineraryVersion ?? 1,
          selectedSections,
          tokenHash,
          tokenHint,
          expiresAt,
          snapshot: snapshotPayload,
        });

        res.status(201).json({
          success: true,
          data: {
            share: toTripShareSummaryDTO(
              createdShare,
              rec.itineraryVersion ?? 1,
              now
            ),
            shareToken: rawToken,
            sharePath: `/shared/${rawToken}`,
            publicApiPath: `/api/public/shares/${rawToken}`,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/shares — List all sharing links for an owned trip
  router.get(
    "/:id/shares",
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
            "You do not have permission to view shares for this itinerary."
          );
        }

        const shares = await deps.repository.listTripSharesByTrip(userId, rec.id);
        res.status(200).json({
          success: true,
          data: shares.map((s) =>
            toTripShareSummaryDTO(s, rec.itineraryVersion ?? 1)
          ),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/shares/:shareId/revoke — Immediately revoke a share link
  router.post(
    "/:id/shares/:shareId/revoke",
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
            "You do not have permission to manage shares for this itinerary."
          );
        }

        const revoked = await deps.repository.revokeTripShare(
          userId,
          rec.id,
          req.params.shareId
        );
        if (!revoked) {
          throw new HttpError(404, "SHARE_NOT_FOUND", "Share link not found.");
        }

        res.status(200).json({
          success: true,
          data: toTripShareSummaryDTO(revoked, rec.itineraryVersion ?? 1),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/offline-package — Download full offline trip package
  router.get(
    "/:id/offline-package",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const timezone =
          typeof req.query.timezone === "string"
            ? req.query.timezone.trim().slice(0, 60)
            : undefined;
        const pkg = await OfflineTripPackageService.buildOfflinePackage({
          repository: deps.repository,
          userId,
          itineraryId: req.params.id,
          geoProvider: deps.geoProvider,
          timezone,
        });
        res.status(200).json({ success: true, data: pkg });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/version-check — Lightweight check for staleness or server deletion
  router.get(
    "/:id/version-check",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const status = await OfflineTripPackageService.checkItineraryVersion({
          repository: deps.repository,
          userId,
          itineraryId: req.params.id,
        });
        res.status(200).json({ success: true, data: status });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/offline/sync — Idempotent batched synchronization
  router.post(
    "/offline/sync",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = OfflineSyncBatchSchema.parse(req.body);
        const batchResult = await SynchronizationService.processBatch({
          repository: deps.repository,
          userId,
          operations: parsed.operations,
        });
        res.status(200).json({ success: true, data: batchResult });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createPublicShareRouter(deps: {
  repository: PlannerRepository;
  rateLimitWindowMs?: number;
  rateLimitMaxRequests?: number;
}) {
  const router = Router();
  const publicRateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs ?? 60_000,
    maxRequests: deps.rateLimitMaxRequests ?? 30,
  });

  async function resolvePublicToken(rawToken: string) {
    const clean = rawToken.trim();
    if (!clean || clean.length < 16 || clean.length > 200 || !/^[A-Za-z0-9_-]+$/.test(clean)) {
      return { state: "not_found" as const };
    }
    const tokenHash = hashShareToken(clean);
    const matched = await deps.repository.getShareAndSnapshotByTokenHash(
      tokenHash
    );
    if (!matched) {
      return { state: "not_found" as const };
    }
    const status = computeEffectiveShareStatus(matched.share);
    if (status === "revoked") {
      return { state: "revoked" as const };
    }
    if (status === "expired") {
      return { state: "expired" as const };
    }

    return {
      state: "active" as const,
      view: {
        shareId: matched.share.shareId,
        itineraryVersion: matched.share.itineraryVersion,
        createdAt: matched.share.createdAt.toISOString(),
        expiresAt: matched.share.expiresAt
          ? matched.share.expiresAt.toISOString()
          : null,
        snapshot: matched.snapshot.snapshot,
      },
    };
  }

  // GET /api/public/shares/:token — Restricted unauthenticated JSON endpoint
  router.get(
    "/api/public/shares/:token",
    publicRateLimiter,
    async (req, res, next) => {
      try {
        setPublicSecurityHeaders(res, false);
        const result = await resolvePublicToken(req.params.token);
        if (result.state === "not_found") {
          throw new HttpError(
            404,
            "SHARE_NOT_FOUND",
            "Shared itinerary link was not found."
          );
        }
        if (result.state === "revoked") {
          throw new HttpError(
            410,
            "SHARE_REVOKED",
            "This shared itinerary link has been revoked by the trip owner."
          );
        }
        if (result.state === "expired") {
          throw new HttpError(
            410,
            "SHARE_EXPIRED",
            "This shared itinerary link has expired."
          );
        }

        res.status(200).json({
          success: true,
          data: result.view,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /shared/:token — Responsive unauthenticated HTML read-only itinerary viewer
  router.get(
    "/shared/:token",
    publicRateLimiter,
    async (req, res, next) => {
      try {
        setPublicSecurityHeaders(res, true);
        const result = await resolvePublicToken(req.params.token);
        if (result.state !== "active") {
          const status = result.state === "not_found" ? 404 : 410;
          const html = renderPublicItineraryHtml({ errorState: result.state });
          res.status(status).type("html").send(html);
          return;
        }
        const html = renderPublicItineraryHtml({ view: result.view });
        res.status(200).type("html").send(html);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

