import crypto from "node:crypto";
import express, { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { AccountExportService } from "../services/accountExportService.js";
import { validateAndSanitizeImageUpload } from "../services/accountMediaService.js";
import { hashShareToken } from "../services/shareSnapshotService.js";
import {
  ConfirmEmailChangeSchema,
  CreateSupportTicketSchema,
  DeleteAccountSchema,
  RequestEmailChangeSchema,
  UpdateApplicationPreferencesSchema,
  UpdatePrivacyPreferencesSchema,
  UpdateProfileSchema,
  UpdateTravelPreferencesSchema,
  UploadAvatarSchema,
} from "../validation/accountSchemas.js";

const DELETION_RETENTION_NOTICE =
  "All trips, itineraries, drafts, expenses, assistant chats, notes, alerts, share links, sessions, and profile media were erased. Only a hashed anonymized deletion audit record is retained for compliance and job-suppression.";

export function createAccountRouter(deps: {
  repository: PlannerRepository;
  nodeEnv: string;
}) {
  const router = Router();
  const sensitiveLimiter = createUserRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
  });

  // GET /api/account/settings — Unified bootstrap bundle
  router.get(
    "/account/settings",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const [
          profile,
          travelPreferences,
          applicationPreferences,
          notificationPreferences,
          privacyPreferences,
        ] = await Promise.all([
          deps.repository.getUserProfile(userId),
          deps.repository.getUserTravelPreferences(userId),
          deps.repository.getApplicationPreferences(userId),
          deps.repository.getNotificationPreferences(userId),
          deps.repository.getPrivacyPreferences(userId),
        ]);

        res.status(200).json({
          success: true,
          data: {
            profile,
            travelPreferences,
            applicationPreferences,
            notificationPreferences,
            privacyPreferences,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/profile & PATCH /api/profile
  router.get(
    "/profile",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const profile = await deps.repository.getUserProfile(req.auth!.userId);
        res.status(200).json({ success: true, data: profile });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/profile",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const patch = UpdateProfileSchema.parse(req.body ?? {});
        const updated = await deps.repository.updateUserProfile(
          req.auth!.userId,
          patch
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/profile/avatar & DELETE /api/profile/avatar
  router.post(
    "/profile/avatar",
    express.json({ limit: "4mb" }),
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = UploadAvatarSchema.parse(req.body ?? {});
        const sanitized = validateAndSanitizeImageUpload({
          declaredMime: parsed.mimeType,
          base64Data: parsed.base64Data,
          kind: "avatar",
        });
        const mediaId = `av-${crypto.randomUUID().slice(0, 12)}`;
        const updated = await deps.repository.saveUserAvatar(req.auth!.userId, {
          mediaId,
          mimeType: sanitized.mimeType,
          dataUri: sanitized.dataUri,
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/profile/avatar",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = await deps.repository.removeUserAvatar(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/profile/email/request-change & POST /api/profile/email/confirm-change
  router.post(
    "/profile/email/request-change",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (req.auth!.isGuest) {
          throw new HttpError(
            403,
            "GUEST_NOT_ALLOWED",
            "Guest sessions cannot modify account email identifiers."
          );
        }
        const parsed = RequestEmailChangeSchema.parse(req.body ?? {});
        const profile = await deps.repository.getUserProfile(req.auth!.userId);
        if (
          parsed.confirmCurrentEmail.trim().toLowerCase() !==
          profile.email.trim().toLowerCase()
        ) {
          throw new HttpError(
            403,
            "REAUTH_EMAIL_MISMATCH",
            "Current email confirmation does not match your signed-in account."
          );
        }
        const normalizedNext = parsed.newEmail.trim().toLowerCase();
        if (normalizedNext === profile.email.trim().toLowerCase()) {
          throw new HttpError(
            400,
            "EMAIL_UNCHANGED",
            "New email matches your current account email."
          );
        }

        const rawCode = String(crypto.randomInt(100000, 999999));
        const verificationCodeHash = hashShareToken(rawCode);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

        const updated = await deps.repository.initiateEmailChange(
          req.auth!.userId,
          {
            newEmail: normalizedNext,
            verificationCodeHash,
            expiresAt,
          }
        );

        res.status(200).json({
          success: true,
          data: {
            profile: updated,
            expiresAt: expiresAt.toISOString(),
            verificationDeliveredVia:
              deps.nodeEnv === "production"
                ? "verification_required"
                : "local_test_challenge",
            ...(deps.nodeEnv !== "production"
              ? { previewVerificationCode: rawCode }
              : {}),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/profile/email/confirm-change",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = ConfirmEmailChangeSchema.parse(req.body ?? {});
        const codeHash = hashShareToken(parsed.verificationCode);
        const updated = await deps.repository.confirmEmailChange(
          req.auth!.userId,
          codeHash
        );
        if (!updated) {
          throw new HttpError(
            400,
            "INVALID_VERIFICATION_CODE",
            "Verification code is invalid or expired."
          );
        }
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET/PATCH/POST-reset /api/preferences/travel
  router.get(
    "/preferences/travel",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prefs = await deps.repository.getUserTravelPreferences(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: prefs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/preferences/travel",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const patch = UpdateTravelPreferencesSchema.parse(req.body ?? {});
        const updated = await deps.repository.updateUserTravelPreferences(
          req.auth!.userId,
          patch
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/preferences/travel/reset",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const reset = await deps.repository.resetUserTravelPreferences(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: reset });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET/PATCH /api/preferences/app
  router.get(
    "/preferences/app",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prefs = await deps.repository.getApplicationPreferences(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: prefs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/preferences/app",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const patch = UpdateApplicationPreferencesSchema.parse(req.body ?? {});
        const updated = await deps.repository.updateApplicationPreferences(
          req.auth!.userId,
          patch
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET/PATCH /api/preferences/privacy
  router.get(
    "/preferences/privacy",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prefs = await deps.repository.getPrivacyPreferences(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: prefs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/preferences/privacy",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const patch = UpdatePrivacyPreferencesSchema.parse(req.body ?? {});
        const updated = await deps.repository.updatePrivacyPreferences(
          req.auth!.userId,
          patch
        );
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // Sessions & cross-trip share link management
  router.get(
    "/security/sessions",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const sessions = await deps.repository.listUserSessions(
          req.auth!.userId,
          req.auth!.sessionId
        );
        res.status(200).json({ success: true, data: sessions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/security/sessions/:sessionId",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const revoked = await deps.repository.revokeUserSession(
          req.auth!.userId,
          req.params.sessionId
        );
        if (!revoked) {
          throw new HttpError(
            404,
            "SESSION_NOT_FOUND",
            "Active session not found for this account."
          );
        }
        res.status(200).json({ success: true, data: { revoked: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/security/shares",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const links = await deps.repository.listAllUserShares(req.auth!.userId);
        res.status(200).json({ success: true, data: links });
      } catch (err) {
        next(err);
      }
    }
  );

  // Personal Data Export
  router.post(
    "/privacy/export",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { exportRequest, payloadObject } =
          await AccountExportService.generatePersonalDataExport(
            deps.repository,
            req.auth!.userId
          );
        res.status(201).json({
          success: true,
          data: {
            exportRequest,
            previewSummary: {
              tripsCount: Array.isArray(payloadObject.trips)
                ? payloadObject.trips.length
                : 0,
              draftsCount: Array.isArray(payloadObject.drafts)
                ? payloadObject.drafts.length
                : 0,
            },
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/privacy/export/:exportId/download",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const token =
          typeof req.query.token === "string" ? req.query.token.trim() : "";
        if (!token) {
          throw new HttpError(
            403,
            "MISSING_DOWNLOAD_TOKEN",
            "A valid export download token is required."
          );
        }
        const record = await deps.repository.getDataExportPayloadById(
          req.auth!.userId,
          req.params.exportId,
          hashShareToken(token)
        );
        if (!record) {
          throw new HttpError(
            404,
            "EXPORT_NOT_FOUND",
            "Export archive was not found or has expired."
          );
        }
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="roamai-data-export-${req.params.exportId}.json"`
        );
        res.status(200).type("application/json").send(record.payloadJson);
      } catch (err) {
        next(err);
      }
    }
  );

  // Secure Account Deletion
  router.post(
    "/privacy/delete-account",
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const parsed = DeleteAccountSchema.parse(req.body ?? {});
        const profile = await deps.repository.getUserProfile(userId);
        if (
          parsed.confirmEmail.trim().toLowerCase() !==
          profile.email.trim().toLowerCase()
        ) {
          throw new HttpError(
            403,
            "DELETION_EMAIL_MISMATCH",
            "Confirmation email does not match your signed-in account."
          );
        }
        const result = await deps.repository.deleteEntireAccountCascade({
          userId,
          retentionNotice: DELETION_RETENTION_NOTICE,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  // Support Requests
  router.get(
    "/support/tickets",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const tickets = await deps.repository.listSupportTickets(
          req.auth!.userId
        );
        res.status(200).json({ success: true, data: tickets });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/support/tickets",
    express.json({ limit: "2mb" }),
    requireAuth,
    sensitiveLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = CreateSupportTicketSchema.parse(req.body ?? {});
        let attachmentDataUri: string | null = null;
        let attachmentMimeType: string | null = null;

        if (parsed.attachmentBase64) {
          if (!parsed.attachmentMimeType) {
            throw new HttpError(
              400,
              "MISSING_MIME_TYPE",
              "Attachment MIME type is required."
            );
          }
          const sanitized = validateAndSanitizeImageUpload({
            declaredMime: parsed.attachmentMimeType,
            base64Data: parsed.attachmentBase64,
            kind: "support_attachment",
          });
          attachmentDataUri = sanitized.dataUri;
          attachmentMimeType = sanitized.mimeType;
        }

        const ticket = await deps.repository.createSupportTicket({
          userId: req.auth!.userId,
          category: parsed.category,
          subject: parsed.subject,
          description: parsed.description,
          attachmentName: parsed.attachmentName ?? null,
          attachmentMimeType,
          attachmentDataUri,
          diagnosticsIncluded: Boolean(parsed.diagnosticsIncluded),
          diagnosticsSummary: parsed.diagnosticsIncluded
            ? parsed.diagnosticsSummary ?? null
            : null,
        });
        res.status(201).json({ success: true, data: ticket });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

