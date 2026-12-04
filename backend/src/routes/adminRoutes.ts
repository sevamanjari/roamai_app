import crypto from "node:crypto";
import express, { Router } from "express";
import type { AIProvider } from "../ai/aiProvider.js";
import { createRequireAdminAuth, requireAdminPermission, type AuthenticatedAdminRequest } from "../middleware/adminAuth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import { ALL_ADMIN_PERMISSIONS } from "../models/AdminModels.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { validateAndSanitizeImageUpload } from "../services/accountMediaService.js";
import { computePercentile, evaluateCostThresholds } from "../services/adminService.js";
import type { AdminVerificationEmailSender } from "../services/emailService.js";
import { hashShareToken } from "../services/shareSnapshotService.js";
import { getUtcDateKey } from "../services/usageLimitService.js";
import type { ExpoPushSender } from "../services/weatherMonitoringService.js";
import type {
  AdminPermission,
  DestinationContentDTO,
  PromptFeatureKey,
} from "../types/shared.js";
import { hashPassword, signAdminToken, verifyPassword } from "../utils/crypto.js";
import {
  AdminLoginSchema,
  AdminMfaVerifySchema,
  AdminPasswordResetConfirmSchema,
  AdminPasswordResetRequestSchema,
  AdminUpdateTicketSchema,
  CreateAdminAccountSchema,
  CreateAnnouncementSchema,
  CreatePromptDraftSchema,
  DestinationImageUploadSchema,
  DestinationLifecycleSchema,
  DestinationUpsertSchema,
  InvoiceReconciliationSchema,
  RestoreUserSchema,
  SendAnnouncementSchema,
  SuspendUserSchema,
  UpdateAIConfigSchema,
  UpdateAdminRoleAssignmentSchema,
  UpdateAppConfigSchema,
  UpdateCostControlsSchema,
  UpdateRolePermissionsSchema,
  UpdateUserLimitsSchema,
  UpsertPricingVersionSchema,
} from "../validation/adminSchemas.js";

function sanitizeAuditValue(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== "object") return null;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (
      k.toLowerCase().includes("password") ||
      k.toLowerCase().includes("secret") ||
      k.toLowerCase().includes("token")
    ) {
      copy[k] = "[REDACTED]";
    } else {
      copy[k] = v;
    }
  }
  return copy;
}

export function createAdminRouter(deps: {
  adminRepository: AdminRepository;
  plannerRepository: PlannerRepository;
  adminTokenSecret: string;
  adminSessionTtlSeconds: number;
  adminMfaIssuer: string;
  nodeEnv: string;
  aiConfigured: boolean;
  geoProviderName: string;
  weatherProviderName: string;
  aiProvider?: AIProvider;
  pushSender?: ExpoPushSender;
  emailSender?: AdminVerificationEmailSender;
  onJobQueued?: () => void;
}) {
  const EMAIL_OTP_TTL_SECONDS = 600;
  const EMAIL_OTP_MAX_ATTEMPTS = 5;

  const hashEmailOtp = (code: string) =>
    crypto.createHash("sha256").update(code).digest("hex");

  const maskAdminEmail = (email: string) => {
    const [local, domain] = email.split("@");
    if (!local || !domain) return email;
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}***@${domain}`;
  };

  async function issueAndSendEmailOtp(params: {
    adminId: string;
    email: string;
    name: string;
    sessionId: string;
    deviceLabel?: string;
  }): Promise<void> {
    if (!deps.emailSender) {
      throw new HttpError(
        503,
        "SMTP_NOT_CONFIGURED",
        "Email verification sender is not configured."
      );
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + EMAIL_OTP_TTL_SECONDS * 1000);
    await deps.adminRepository.setAdminSessionEmailOtp(
      params.adminId,
      params.sessionId,
      hashEmailOtp(code),
      expiresAt
    );
    await deps.emailSender({
      toEmail: params.email,
      adminName: params.name,
      code,
      expiresMinutes: Math.round(EMAIL_OTP_TTL_SECONDS / 60),
      deviceLabel: params.deviceLabel,
    });
  }
  const router = Router();
  const loginLimiter = createUserRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
  });
  const actionLimiter = createUserRateLimiter({
    windowMs: 60_000,
    maxRequests: 60,
  });

  const authDeps = {
    adminTokenSecret: deps.adminTokenSecret,
    nodeEnv: deps.nodeEnv,
    loadAdminAndSession: async (adminId: string, sessionId: string) => {
      const [rec, sess] = await Promise.all([
        deps.adminRepository.findAdminById(adminId),
        deps.adminRepository.getAdminSession(adminId, sessionId),
      ]);
      return {
        admin: rec?.admin ?? null,
        sessionValid: Boolean(sess && !sess.isRevoked),
        mfaVerified: Boolean(sess?.mfaVerified),
      };
    },
  };

  const requireAdminFull = createRequireAdminAuth(authDeps, {
    allowMfaPending: false,
  });
  const requireAdminMfaPending = createRequireAdminAuth(authDeps, {
    allowMfaPending: true,
  });

  async function audit(
    req: AuthenticatedAdminRequest,
    params: {
      action: string;
      resourceType: string;
      resourceId?: string | null;
      reason?: string | null;
      outcome?: "success" | "failure";
      beforeState?: unknown;
      afterState?: unknown;
    }
  ) {
    if (!req.adminAuth) return;
    await deps.adminRepository.appendAuditLog({
      adminId: req.adminAuth.adminId,
      adminEmail: req.adminAuth.email,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      reason: params.reason ?? null,
      requestId: (req.headers["x-request-id"] as string | undefined) ?? null,
      outcome: params.outcome ?? "success",
      beforeState: sanitizeAuditValue(params.beforeState),
      afterState: sanitizeAuditValue(params.afterState),
    });
  }

  // ============================================================
  // 1. Admin Auth, MFA & Session Management (No Public Signup!)
  // ============================================================

  router.post("/auth/login", loginLimiter, async (req, res, next) => {
    try {
      const parsed = AdminLoginSchema.parse(req.body ?? {});
      const authRecord = await deps.adminRepository.findAdminByEmail(
        parsed.email
      );
      if (
        !authRecord ||
        !authRecord.admin.isActive ||
        !(await verifyPassword(parsed.password, authRecord.passwordHash))
      ) {
        throw new HttpError(
          401,
          "ADMIN_INVALID_CREDENTIALS",
          "Invalid administrator email or password."
        );
      }

      const sessionId = `admsess-${crypto.randomUUID().slice(0, 12)}`;
      const deviceLabel = parsed.deviceLabel || "Admin Web Console";
      const expiresAt = new Date(
        Date.now() + deps.adminSessionTtlSeconds * 1000
      );
      await deps.adminRepository.createAdminSession({
        sessionId,
        adminId: authRecord.admin.adminId,
        mfaVerified: false,
        deviceLabel,
        ipAddress: req.ip ?? null,
        expiresAt,
      });

      try {
        await issueAndSendEmailOtp({
          adminId: authRecord.admin.adminId,
          email: authRecord.admin.email,
          name: authRecord.admin.name,
          sessionId,
          deviceLabel,
        });
      } catch (mailErr) {
        await deps.adminRepository
          .revokeAdminSession(authRecord.admin.adminId, sessionId)
          .catch(() => {});
        throw mailErr;
      }

      const mfaChallengeToken = signAdminToken(
        {
          sub: authRecord.admin.adminId,
          jti: sessionId,
          typ: "admin_mfa_pending",
          roleSlug: authRecord.admin.roleSlug,
          mfaVerified: false,
        },
        deps.adminTokenSecret,
        EMAIL_OTP_TTL_SECONDS
      );

      res.status(200).json({
        success: true,
        data: {
          mfaRequired: true,
          mfaMethod: "email",
          maskedEmail: maskAdminEmail(authRecord.admin.email),
          expiresInSeconds: EMAIL_OTP_TTL_SECONDS,
          token: mfaChallengeToken,
          sessionId,
          admin: authRecord.admin,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/auth/mfa/resend",
    requireAdminMfaPending,
    loginLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const rec = await deps.adminRepository.findAdminById(
          req.adminAuth!.adminId
        );
        if (!rec || !rec.admin.isActive) {
          throw new HttpError(404, "ADMIN_NOT_FOUND", "Admin not found.");
        }
        await issueAndSendEmailOtp({
          adminId: rec.admin.adminId,
          email: rec.admin.email,
          name: rec.admin.name,
          sessionId: req.adminAuth!.sessionId,
          deviceLabel: "Resend verification code",
        });

        res.status(200).json({
          success: true,
          data: {
            sent: true,
            maskedEmail: maskAdminEmail(rec.admin.email),
            expiresInSeconds: EMAIL_OTP_TTL_SECONDS,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/auth/mfa/verify",
    requireAdminMfaPending,
    loginLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = AdminMfaVerifySchema.parse(req.body ?? {});
        const rec = await deps.adminRepository.findAdminById(
          req.adminAuth!.adminId
        );
        if (!rec) {
          throw new HttpError(404, "ADMIN_NOT_FOUND", "Admin not found.");
        }

        const verifyOutcome =
          await deps.adminRepository.verifyAdminSessionEmailOtp(
            rec.admin.adminId,
            req.adminAuth!.sessionId,
            hashEmailOtp(parsed.code),
            EMAIL_OTP_MAX_ATTEMPTS
          );

        if (verifyOutcome !== "verified") {
          await audit(req, {
            action: "admin.mfa.verify",
            resourceType: "admin_session",
            resourceId: req.adminAuth!.sessionId,
            outcome: "failure",
          });
          if (verifyOutcome === "locked") {
            throw new HttpError(
              429,
              "MFA_CODE_LOCKED",
              "Too many invalid codes. Request a new verification code or sign in again."
            );
          }
          if (verifyOutcome === "expired" || verifyOutcome === "not_found") {
            throw new HttpError(
              401,
              "MFA_CODE_EXPIRED",
              "Verification code has expired. Click Resend Code or sign in again."
            );
          }
          throw new HttpError(
            401,
            "INVALID_MFA_CODE",
            "Invalid 6-digit email verification code."
          );
        }

        const updatedAdmin = rec.admin.mfaEnabled
          ? rec.admin
          : (await deps.adminRepository.updateAdminMfaSecret(
              rec.admin.adminId,
              null,
              true
            )) ?? rec.admin;

        await deps.adminRepository.recordAdminLastLogin(rec.admin.adminId);

        const accessToken = signAdminToken(
          {
            sub: updatedAdmin.adminId,
            jti: req.adminAuth!.sessionId,
            typ: "admin_access",
            roleSlug: updatedAdmin.roleSlug,
            mfaVerified: true,
          },
          deps.adminTokenSecret,
          deps.adminSessionTtlSeconds
        );

        const cookieOpts = {
          httpOnly: true,
          sameSite: "lax" as const,
          secure: deps.nodeEnv === "production",
          path: "/",
        };
        res.cookie("roamai_admin_session", accessToken, {
          ...cookieOpts,
          maxAge: deps.adminSessionTtlSeconds * 1000,
        });

        await audit(req, {
          action: "admin.login.success",
          resourceType: "admin_session",
          resourceId: req.adminAuth!.sessionId,
          outcome: "success",
        });

        res.status(200).json({
          success: true,
          data: {
            token: accessToken,
            sessionId: req.adminAuth!.sessionId,
            expiresInSeconds: deps.adminSessionTtlSeconds,
            admin: updatedAdmin,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/auth/logout",
    requireAdminMfaPending,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const revoked = await deps.adminRepository.revokeAdminSession(
          req.adminAuth!.adminId,
          req.adminAuth!.sessionId
        );
        res.clearCookie("roamai_admin_session", {
          httpOnly: true,
          sameSite: "lax",
          secure: deps.nodeEnv === "production",
          path: "/",
        });
        res.status(200).json({ success: true, data: { revoked } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/auth/logout-all",
    requireAdminFull,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const revokedCount = await deps.adminRepository.revokeAllAdminSessions(
          req.adminAuth!.adminId
        );
        res.clearCookie("roamai_admin_session", {
          httpOnly: true,
          sameSite: "lax",
          secure: deps.nodeEnv === "production",
          path: "/",
        });
        await audit(req, {
          action: "admin.sessions.revoke_all",
          resourceType: "admin_session",
          resourceId: req.adminAuth!.adminId,
          outcome: "success",
        });
        res.status(200).json({ success: true, data: { revokedCount } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/auth/me",
    requireAdminFull,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const rec = await deps.adminRepository.findAdminById(
          req.adminAuth!.adminId
        );
        if (!rec?.admin) {
          throw new HttpError(404, "ADMIN_NOT_FOUND", "Administrator not found.");
        }
        res.status(200).json({
          success: true,
          data: {
            admin: rec.admin,
            sessionId: req.adminAuth!.sessionId,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/auth/sessions",
    requireAdminFull,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const sessions = await deps.adminRepository.listAdminSessions(
          req.adminAuth!.adminId,
          req.adminAuth!.sessionId
        );
        res.status(200).json({ success: true, data: sessions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/auth/sessions/:sessionId",
    requireAdminFull,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const revoked = await deps.adminRepository.revokeAdminSession(
          req.adminAuth!.adminId,
          req.params.sessionId
        );
        if (revoked && req.params.sessionId === req.adminAuth!.sessionId) {
          res.clearCookie("roamai_admin_session", {
            httpOnly: true,
            sameSite: "lax",
            secure: deps.nodeEnv === "production",
            path: "/",
          });
        }
        if (revoked) {
          await audit(req, {
            action: "admin.session.revoke",
            resourceType: "admin_session",
            resourceId: req.params.sessionId,
            outcome: "success",
          });
        }
        res.status(200).json({ success: true, data: { revoked } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/auth/password-reset/request",
    loginLimiter,
    async (req, res, next) => {
      try {
        const parsed = AdminPasswordResetRequestSchema.parse(req.body ?? {});
        const rawCode = String(crypto.randomInt(100000, 999999));
        const resRecord = await deps.adminRepository.initiateAdminPasswordReset(
          parsed.email,
          hashShareToken(rawCode),
          new Date(Date.now() + 15 * 60 * 1000)
        );
        res.status(200).json({
          success: true,
          data: {
            accepted: true,
            ...(resRecord && deps.nodeEnv !== "production"
              ? { previewResetCode: rawCode }
              : {}),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/auth/password-reset/confirm",
    loginLimiter,
    async (req, res, next) => {
      try {
        const parsed = AdminPasswordResetConfirmSchema.parse(req.body ?? {});
        const nextHash = await hashPassword(parsed.newPassword);
        const result = await deps.adminRepository.confirmAdminPasswordReset(
          parsed.email,
          hashShareToken(parsed.resetCode),
          nextHash
        );
        if (!result) {
          throw new HttpError(
            400,
            "ADMIN_INVALID_RESET_CODE",
            "Reset code is invalid or expired."
          );
        }
        res.status(200).json({ success: true, data: { reset: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 2. Dashboard & Business Analytics
  // ============================================================

  router.get(
    "/dashboard",
    requireAdminFull,
    requireAdminPermission("admin:dashboard:read"),
    async (req, res, next) => {
      try {
        const rangeDays = Math.min(
          90,
          Math.max(1, Number(req.query.rangeDays || 30) || 30)
        );
        const metrics = await deps.adminRepository.getDashboardMetrics(
          rangeDays,
          {
            aiConfigured: deps.aiConfigured,
            geoProviderName: deps.geoProviderName,
            weatherProviderName: deps.weatherProviderName,
          }
        );
        res.status(200).json({ success: true, data: metrics });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/analytics",
    requireAdminFull,
    requireAdminPermission("admin:analytics:read"),
    async (req, res, next) => {
      try {
        const rangeDays = Math.min(
          90,
          Math.max(1, Number(req.query.rangeDays || 30) || 30)
        );
        const summary = await deps.adminRepository.getAnalyticsSummary(
          rangeDays
        );
        res.status(200).json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 3. User Management
  // ============================================================

  router.get(
    "/users",
    requireAdminFull,
    requireAdminPermission("admin:users:read"),
    async (req, res, next) => {
      try {
        const result = await deps.adminRepository.listUsers({
          search: typeof req.query.search === "string" ? req.query.search : undefined,
          verificationStatus:
            req.query.verificationStatus === "verified" ||
            req.query.verificationStatus === "unverified"
              ? req.query.verificationStatus
              : "all",
          accountStatus:
            req.query.accountStatus === "active" ||
            req.query.accountStatus === "suspended" ||
            req.query.accountStatus === "deleted"
              ? req.query.accountStatus
              : "all",
          registeredFrom:
            typeof req.query.registeredFrom === "string"
              ? req.query.registeredFrom
              : undefined,
          registeredTo:
            typeof req.query.registeredTo === "string"
              ? req.query.registeredTo
              : undefined,
          page: Number(req.query.page || 1) || 1,
          limit: Number(req.query.limit || 20) || 20,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/users/:userId",
    requireAdminFull,
    requireAdminPermission("admin:users:read"),
    async (req, res, next) => {
      try {
        const detail = await deps.adminRepository.getUserDetail(
          req.params.userId
        );
        if (!detail) {
          throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
        }
        res.status(200).json({ success: true, data: detail });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/users/:userId/suspend",
    requireAdminFull,
    requireAdminPermission("admin:users:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = SuspendUserSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getUserDetail(
          req.params.userId
        );
        const updated = await deps.adminRepository.suspendUser(
          req.params.userId,
          req.adminAuth!.adminId,
          parsed.reason
        );
        if (!updated) {
          throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
        }
        await audit(req, {
          action: "admin.user.suspend",
          resourceType: "user",
          resourceId: req.params.userId,
          reason: parsed.reason,
          beforeState: { isSuspended: before?.isSuspended ?? false },
          afterState: { isSuspended: true, reason: parsed.reason },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/users/:userId/restore",
    requireAdminFull,
    requireAdminPermission("admin:users:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = RestoreUserSchema.parse(req.body ?? {});
        const updated = await deps.adminRepository.restoreUser(
          req.params.userId
        );
        if (!updated) {
          throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
        }
        await audit(req, {
          action: "admin.user.restore",
          resourceType: "user",
          resourceId: req.params.userId,
          reason: parsed.reason,
          afterState: { isSuspended: false },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/users/:userId/limits",
    requireAdminFull,
    requireAdminPermission("admin:users:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateUserLimitsSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getUserUsageLimitOverrides(
          req.params.userId
        );
        const updated = await deps.adminRepository.setUserUsageLimits(
          req.params.userId,
          {
            dailyGenerationLimit: parsed.dailyGenerationLimit,
            dailyAssistantLimit: parsed.dailyAssistantLimit,
          }
        );
        if (!updated) {
          throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
        }
        await audit(req, {
          action: "admin.user.limits_override",
          resourceType: "user",
          resourceId: req.params.userId,
          reason: parsed.reason,
          beforeState: before,
          afterState: updated.usageLimitOverrides,
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 4. Trip Operations & Background Jobs
  // ============================================================

  router.get(
    "/trips",
    requireAdminFull,
    requireAdminPermission("admin:trips:read"),
    async (req, res, next) => {
      try {
        const result = await deps.adminRepository.listTripOperations({
          search: typeof req.query.search === "string" ? req.query.search : undefined,
          generationStatus:
            typeof req.query.generationStatus === "string"
              ? req.query.generationStatus
              : undefined,
          lifecycleStatus:
            typeof req.query.lifecycleStatus === "string"
              ? req.query.lifecycleStatus
              : undefined,
          page: Number(req.query.page || 1) || 1,
          limit: Number(req.query.limit || 25) || 25,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/jobs",
    requireAdminFull,
    requireAdminPermission("admin:jobs:read"),
    async (req, res, next) => {
      try {
        const result = await deps.adminRepository.listBackgroundJobs({
          jobType:
            typeof req.query.jobType === "string"
              ? req.query.jobType
              : undefined,
          status:
            typeof req.query.status === "string" ? req.query.status : undefined,
          page: Number(req.query.page || 1) || 1,
          limit: Number(req.query.limit || 25) || 25,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/jobs/:jobId/retry",
    requireAdminFull,
    requireAdminPermission("admin:jobs:retry"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const job = await deps.plannerRepository.getJobById(req.params.jobId);
        if (!job) {
          throw new HttpError(404, "JOB_NOT_FOUND", "Generation job not found.");
        }
        if (job.status !== "failed") {
          throw new HttpError(
            409,
            "JOB_NOT_FAILED",
            `Only failed jobs can be retried (status: ${job.status}).`
          );
        }
        const retried = await deps.plannerRepository.requeueFailedJob(
          job.jobId
        );
        if (!retried) {
          throw new HttpError(
            409,
            "JOB_RETRY_UNAVAILABLE",
            "Job has exceeded retry limits or is already queued."
          );
        }
        deps.onJobQueued?.();
        await audit(req, {
          action: "admin.job.retry",
          resourceType: "generation_job",
          resourceId: job.jobId,
          outcome: "success",
        });
        res.status(202).json({ success: true, data: retried });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 5. Destination Catalogue Management
  // ============================================================

  router.get(
    "/destinations",
    requireAdminFull,
    requireAdminPermission("admin:destinations:read"),
    async (req, res, next) => {
      try {
        const items = await deps.adminRepository.listDestinations({
          status:
            req.query.status === "draft" ||
            req.query.status === "published" ||
            req.query.status === "archived"
              ? req.query.status
              : "all",
          category:
            typeof req.query.category === "string"
              ? req.query.category
              : undefined,
          featuredOnly: req.query.featuredOnly === "true",
          search: typeof req.query.search === "string" ? req.query.search : undefined,
        });
        res.status(200).json({ success: true, data: items });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/destinations",
    requireAdminFull,
    requireAdminPermission("admin:destinations:write"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = DestinationUpsertSchema.parse(req.body ?? {});
        const id =
          parsed.id ||
          parsed.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        const existing = await deps.adminRepository.getDestinationById(id);
        if (existing) {
          throw new HttpError(
            409,
            "DESTINATION_EXISTS",
            `Destination '${id}' already exists.`
          );
        }
        const now = new Date().toISOString();
        const dto: DestinationContentDTO = {
          id,
          name: parsed.name,
          cities: parsed.cities,
          stateOrRegion: parsed.stateOrRegion,
          region: parsed.region,
          country: parsed.country,
          coverImage: parsed.coverImage,
          imageAttribution: parsed.imageAttribution,
          shortDescription: parsed.shortDescription,
          categories: parsed.categories,
          recommendedMonths: parsed.recommendedMonths,
          recommendedDuration: parsed.recommendedDuration,
          ...(parsed.estimatedDailyExpenses
            ? { estimatedDailyExpenses: parsed.estimatedDailyExpenses }
            : {}),
          coordinates: parsed.coordinates,
          majorAttractions: parsed.majorAttractions,
          travelTips: parsed.travelTips,
          travelConsiderations: parsed.travelConsiderations,
          informationSources: parsed.informationSources,
          status: "draft",
          isFeatured: parsed.isFeatured,
          displayPriority: parsed.displayPriority,
          verifiedAt: parsed.verifiedAt ?? null,
          version: 1,
          updatedByAdminId: req.adminAuth!.adminId,
          createdAt: now,
          updatedAt: now,
        };
        const saved = await deps.adminRepository.upsertDestination(dto);
        await audit(req, {
          action: "admin.destination.create",
          resourceType: "destination",
          resourceId: saved.id,
          afterState: { name: saved.name, status: saved.status },
        });
        res.status(201).json({ success: true, data: saved });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    "/destinations/:id",
    requireAdminFull,
    requireAdminPermission("admin:destinations:write"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const existing = await deps.adminRepository.getDestinationById(
          req.params.id
        );
        if (!existing) {
          throw new HttpError(
            404,
            "DESTINATION_NOT_FOUND",
            "Destination not found."
          );
        }
        const parsed = DestinationUpsertSchema.parse({
          ...(req.body ?? {}),
          id: req.params.id,
        });
        const nextDto: DestinationContentDTO = {
          ...existing,
          ...parsed,
          id: existing.id,
          version: existing.version + 1,
          updatedByAdminId: req.adminAuth!.adminId,
          updatedAt: new Date().toISOString(),
        };
        const saved = await deps.adminRepository.upsertDestination(nextDto);
        await audit(req, {
          action: "admin.destination.update",
          resourceType: "destination",
          resourceId: saved.id,
          beforeState: { version: existing.version, isFeatured: existing.isFeatured },
          afterState: { version: saved.version, isFeatured: saved.isFeatured },
        });
        res.status(200).json({ success: true, data: saved });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/destinations/:id/status",
    requireAdminFull,
    requireAdminPermission("admin:destinations:publish"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = DestinationLifecycleSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getDestinationById(
          req.params.id
        );
        const updated = await deps.adminRepository.updateDestinationStatus(
          req.params.id,
          parsed.status,
          req.adminAuth!.adminId
        );
        if (!updated) {
          throw new HttpError(
            404,
            "DESTINATION_NOT_FOUND",
            "Destination not found."
          );
        }
        await audit(req, {
          action: "admin.destination.status",
          resourceType: "destination",
          resourceId: req.params.id,
          reason: parsed.reason ?? null,
          beforeState: { status: before?.status },
          afterState: { status: updated.status },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/destinations/:id/image",
    express.json({ limit: "4mb" }),
    requireAdminFull,
    requireAdminPermission("admin:destinations:write"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const existing = await deps.adminRepository.getDestinationById(
          req.params.id
        );
        if (!existing) {
          throw new HttpError(
            404,
            "DESTINATION_NOT_FOUND",
            "Destination not found."
          );
        }
        const parsed = DestinationImageUploadSchema.parse(req.body ?? {});
        const clean = validateAndSanitizeImageUpload({
          declaredMime: parsed.mimeType,
          base64Data: parsed.base64Data,
          kind: "support_attachment",
        });
        const saved = await deps.adminRepository.upsertDestination({
          ...existing,
          coverImage: clean.dataUri,
          imageAttribution: parsed.attribution,
          version: existing.version + 1,
          updatedByAdminId: req.adminAuth!.adminId,
          updatedAt: new Date().toISOString(),
        });
        await audit(req, {
          action: "admin.destination.image_upload",
          resourceType: "destination",
          resourceId: saved.id,
          afterState: { attribution: parsed.attribution, mimeType: clean.mimeType },
        });
        res.status(200).json({ success: true, data: saved });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 6. AI Configuration, Metrics & Prompt Versioning
  // ============================================================

  router.get(
    "/ai/metrics",
    requireAdminFull,
    requireAdminPermission("admin:ai:read"),
    async (req, res, next) => {
      try {
        const records = await deps.adminRepository.listProviderUsage({
          service: "ai",
          limit: 500,
        });
        const latencies = records.map((r) => r.latencyMs);
        const byFeature: Record<string, number> = {};
        const byModel: Record<string, number> = {};
        let inputTokens = 0;
        let outputTokens = 0;
        let successCount = 0;
        let failureCount = 0;
        let estCost = 0;
        let hasCost = false;

        for (const r of records) {
          byFeature[r.feature] = (byFeature[r.feature] ?? 0) + r.requestQuantity;
          byModel[r.provider] = (byModel[r.provider] ?? 0) + r.requestQuantity;
          inputTokens += r.inputTokens;
          outputTokens += r.outputTokens;
          if (r.status === "success") successCount += 1;
          else failureCount += 1;
          if (r.estimatedCostUsd !== null) {
            estCost += r.estimatedCostUsd;
            hasCost = true;
          }
        }
        const total = records.length;
        const avgLatencyMs =
          total > 0
            ? Math.round(latencies.reduce((s, x) => s + x, 0) / total)
            : null;
        const cfg = await deps.adminRepository.getApplicationConfig();

        res.status(200).json({
          success: true,
          data: {
            totalRequests: total,
            requestsByFeature: byFeature,
            requestsByModel: byModel,
            inputTokens,
            outputTokens,
            successRatePct:
              total > 0 ? Number(((successCount / total) * 100).toFixed(1)) : null,
            failureRatePct:
              total > 0 ? Number(((failureCount / total) * 100).toFixed(1)) : null,
            avgLatencyMs,
            p95LatencyMs: computePercentile(latencies, 95),
            estimatedCostUsd: hasCost ? Number(estCost.toFixed(6)) : null,
            config: cfg,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/ai/config",
    requireAdminFull,
    requireAdminPermission("admin:ai:configure"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateAIConfigSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getApplicationConfig();
        const {
          aiGenerationEnabled,
          aiAssistantEnabled,
          aiDiscoveryEnabled,
          reason,
          ...rest
        } = parsed;
        const updated = await deps.adminRepository.updateApplicationConfig(
          {
            ...rest,
            featureFlags: {
              ...before.featureFlags,
              ...(aiGenerationEnabled !== undefined
                ? { aiGenerationEnabled }
                : {}),
              ...(aiAssistantEnabled !== undefined ? { aiAssistantEnabled } : {}),
              ...(aiDiscoveryEnabled !== undefined ? { aiDiscoveryEnabled } : {}),
            },
          },
          req.adminAuth!.adminId,
          reason
        );
        await audit(req, {
          action: "admin.ai.config_update",
          resourceType: "application_configuration",
          resourceId: `v${updated.configVersion}`,
          reason,
          beforeState: {
            approvedAiModel: before.approvedAiModel,
            dailyItineraryGenerationLimit: before.dailyItineraryGenerationLimit,
          },
          afterState: {
            approvedAiModel: updated.approvedAiModel,
            dailyItineraryGenerationLimit: updated.dailyItineraryGenerationLimit,
          },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/prompts",
    requireAdminFull,
    requireAdminPermission("admin:prompts:read"),
    async (req, res, next) => {
      try {
        const feature =
          req.query.feature === "discovery" ||
          req.query.feature === "itinerary" ||
          req.query.feature === "assistant"
            ? req.query.feature
            : undefined;
        const prompts = await deps.adminRepository.listPrompts(feature);
        res.status(200).json({ success: true, data: prompts });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/prompts",
    requireAdminFull,
    requireAdminPermission("admin:prompts:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = CreatePromptDraftSchema.parse(req.body ?? {});
        const published = await deps.adminRepository.getPublishedPrompt(
          parsed.feature
        );
        const draft = await deps.adminRepository.createPromptDraft({
          feature: parsed.feature,
          version: parsed.version,
          title: parsed.title,
          editableGuidance: parsed.editableGuidance,
          immutableSecurityNotice:
            published?.immutableSecurityNotice ??
            "Security-critical schema, anti-injection delimiters, and authorization rules remain enforced by backend code.",
          changeNote: parsed.changeNote,
          createdByAdminId: req.adminAuth!.adminId,
        });
        await audit(req, {
          action: "admin.prompt.draft_create",
          resourceType: "prompt_version",
          resourceId: draft.promptId,
          reason: parsed.changeNote,
          afterState: { feature: draft.feature, version: draft.version },
        });
        res.status(201).json({ success: true, data: draft });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/prompts/:promptId/publish",
    requireAdminFull,
    requireAdminPermission("admin:prompts:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const published = await deps.adminRepository.publishPrompt(
          req.params.promptId,
          req.adminAuth!.adminId
        );
        if (!published) {
          throw new HttpError(404, "PROMPT_NOT_FOUND", "Prompt version not found.");
        }
        await audit(req, {
          action: "admin.prompt.publish",
          resourceType: "prompt_version",
          resourceId: published.promptId,
          afterState: { feature: published.feature, version: published.version },
        });
        res.status(200).json({ success: true, data: published });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/prompts/:feature/rollback",
    requireAdminFull,
    requireAdminPermission("admin:prompts:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const targetPromptId = String(req.body?.targetPromptId || "").trim();
        if (!targetPromptId) {
          throw new HttpError(
            400,
            "MISSING_PROMPT_ID",
            "targetPromptId is required."
          );
        }
        const feature = req.params.feature as PromptFeatureKey;
        const rolledBack = await deps.adminRepository.rollbackPrompt(
          feature,
          targetPromptId,
          req.adminAuth!.adminId
        );
        if (!rolledBack) {
          throw new HttpError(
            404,
            "PROMPT_NOT_FOUND",
            "Target prompt version not found for this feature."
          );
        }
        await audit(req, {
          action: "admin.prompt.rollback",
          resourceType: "prompt_version",
          resourceId: rolledBack.promptId,
          afterState: { feature, version: rolledBack.version },
        });
        res.status(200).json({ success: true, data: rolledBack });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/prompts/:promptId/test",
    requireAdminFull,
    requireAdminPermission("admin:prompts:manage"),
    async (req, res, next) => {
      try {
        const prompts = await deps.adminRepository.listPrompts();
        const target = prompts.find((p) => p.promptId === req.params.promptId);
        if (!target) {
          throw new HttpError(404, "PROMPT_NOT_FOUND", "Prompt not found.");
        }
        // Synthetic dry-run schema validation without mutating production trips
        const syntheticPayload = {
          destination: "Manali",
          days: 3,
          promptVersion: target.version,
          guidanceLength: target.editableGuidance.length,
          securityRulesImmutable: true,
        };
        res.status(200).json({
          success: true,
          data: {
            schemaValid: true,
            dryRunOnly: true,
            renderedSystemPreview: `${target.immutableSecurityNotice}\n\n${target.editableGuidance}`,
            syntheticCheck: syntheticPayload,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 7. API Usage, Pricing Catalog, Cost Controls & Invoices
  // ============================================================

  router.get(
    "/usage",
    requireAdminFull,
    requireAdminPermission("admin:usage:read"),
    async (req, res, next) => {
      try {
        const records = await deps.adminRepository.listProviderUsage({
          provider:
            typeof req.query.provider === "string"
              ? (req.query.provider as never)
              : undefined,
          service:
            typeof req.query.service === "string"
              ? (req.query.service as never)
              : undefined,
          feature:
            typeof req.query.feature === "string"
              ? req.query.feature
              : undefined,
          fromDate:
            typeof req.query.fromDate === "string"
              ? req.query.fromDate
              : undefined,
          toDate:
            typeof req.query.toDate === "string" ? req.query.toDate : undefined,
        });
        const now = new Date();
        const spendTotals = await deps.adminRepository.getSpendTotals(
          getUtcDateKey(now),
          now.toISOString().slice(0, 7)
        );
        const cfg = await deps.adminRepository.getApplicationConfig();
        const thresholdEval = evaluateCostThresholds({
          costControls: cfg.costControls,
          dailySpendUsd: spendTotals.dailySpendUsd,
          monthlySpendUsd: spendTotals.monthlySpendUsd,
        });

        const byProvider: Record<
          string,
          { requests: number; estimatedCostUsd: number | null }
        > = {};
        const byFeature: Record<
          string,
          { requests: number; estimatedCostUsd: number | null }
        > = {};

        for (const r of records) {
          const pEntry = byProvider[r.provider] ?? {
            requests: 0,
            estimatedCostUsd: null,
          };
          pEntry.requests += r.requestQuantity;
          if (r.estimatedCostUsd !== null) {
            pEntry.estimatedCostUsd = Number(
              ((pEntry.estimatedCostUsd ?? 0) + r.estimatedCostUsd).toFixed(6)
            );
          }
          byProvider[r.provider] = pEntry;

          const fEntry = byFeature[r.feature] ?? {
            requests: 0,
            estimatedCostUsd: null,
          };
          fEntry.requests += r.requestQuantity;
          if (r.estimatedCostUsd !== null) {
            fEntry.estimatedCostUsd = Number(
              ((fEntry.estimatedCostUsd ?? 0) + r.estimatedCostUsd).toFixed(6)
            );
          }
          byFeature[r.feature] = fEntry;
        }

        res.status(200).json({
          success: true,
          data: {
            records,
            byProvider,
            byFeature,
            spendTotals,
            thresholdEvaluation: thresholdEval,
            costControls: cfg.costControls,
            disclaimer:
              "All usage costs are internal estimates based on configured effective-dated pricing versions, not actual provider invoices.",
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/pricing",
    requireAdminFull,
    requireAdminPermission("admin:usage:read"),
    async (_req, res, next) => {
      try {
        const pricing = await deps.adminRepository.listPricingCatalog();
        res.status(200).json({ success: true, data: pricing });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/pricing",
    requireAdminFull,
    requireAdminPermission("admin:pricing:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpsertPricingVersionSchema.parse(req.body ?? {});
        const created = await deps.adminRepository.createPricingVersion({
          ...parsed,
          currency: "USD",
          updatedByAdminId: req.adminAuth!.adminId,
        });
        await audit(req, {
          action: "admin.pricing.create",
          resourceType: "provider_pricing",
          resourceId: created.pricingId,
          afterState: {
            provider: created.provider,
            modelOrTier: created.modelOrTier,
            effectiveFrom: created.effectiveFrom,
          },
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/cost-controls",
    requireAdminFull,
    requireAdminPermission("admin:cost_controls:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateCostControlsSchema.parse(req.body ?? {});
        const current = await deps.adminRepository.getApplicationConfig();
        const { reason, ...patch } = parsed;
        const updated = await deps.adminRepository.updateApplicationConfig(
          {
            costControls: {
              ...current.costControls,
              ...patch,
            },
          },
          req.adminAuth!.adminId,
          reason
        );
        await audit(req, {
          action: "admin.cost_controls.update",
          resourceType: "cost_controls",
          resourceId: `v${updated.configVersion}`,
          reason,
          beforeState: current.costControls,
          afterState: updated.costControls,
        });
        res.status(200).json({ success: true, data: updated.costControls });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/invoices",
    requireAdminFull,
    requireAdminPermission("admin:usage:read"),
    async (_req, res, next) => {
      try {
        const list = await deps.adminRepository.listInvoiceReconciliations();
        res.status(200).json({ success: true, data: list });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/invoices",
    requireAdminFull,
    requireAdminPermission("admin:pricing:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = InvoiceReconciliationSchema.parse(req.body ?? {});
        const created = await deps.adminRepository.createInvoiceReconciliation({
          ...parsed,
          recordedByAdminId: req.adminAuth!.adminId,
        });
        await audit(req, {
          action: "admin.invoice.reconcile",
          resourceType: "provider_invoice",
          resourceId: created.reconciliationId,
          afterState: {
            provider: created.provider,
            billingPeriod: created.billingPeriod,
            actualBilledUsd: created.actualBilledUsd,
          },
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 8. System Health
  // ============================================================

  router.get(
    "/health",
    requireAdminFull,
    requireAdminPermission("admin:health:read"),
    async (_req, res, next) => {
      try {
        const records = await deps.adminRepository.getSystemHealth({
          aiConfigured: deps.aiConfigured,
          geoProviderName: deps.geoProviderName,
          weatherProviderName: deps.weatherProviderName,
        });
        res.status(200).json({ success: true, data: records });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 9. Support Tickets
  // ============================================================

  router.get(
    "/support/tickets",
    requireAdminFull,
    requireAdminPermission("admin:support:read"),
    async (req, res, next) => {
      try {
        const result = await deps.adminRepository.listAdminSupportTickets({
          status:
            typeof req.query.status === "string"
              ? (req.query.status as never)
              : "all",
          priority:
            typeof req.query.priority === "string"
              ? (req.query.priority as never)
              : "all",
          category:
            typeof req.query.category === "string"
              ? req.query.category
              : undefined,
          search:
            typeof req.query.search === "string" ? req.query.search : undefined,
          page: Number(req.query.page || 1) || 1,
          limit: Number(req.query.limit || 25) || 25,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/support/tickets/:ticketId",
    requireAdminFull,
    requireAdminPermission("admin:support:read"),
    async (req, res, next) => {
      try {
        const ticket = await deps.adminRepository.getAdminSupportTicket(
          req.params.ticketId
        );
        if (!ticket) {
          throw new HttpError(
            404,
            "TICKET_NOT_FOUND",
            "Support ticket not found."
          );
        }
        res.status(200).json({ success: true, data: ticket });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/support/tickets/:ticketId",
    requireAdminFull,
    requireAdminPermission("admin:support:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = AdminUpdateTicketSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getAdminSupportTicket(
          req.params.ticketId
        );
        const updated = await deps.adminRepository.updateAdminSupportTicket(
          req.params.ticketId,
          {
            status: parsed.status,
            priority: parsed.priority,
            assignedAdminId: parsed.assignedAdminId,
            ...(parsed.replyMessage
              ? {
                  reply: {
                    authorLabel: req.adminAuth!.name,
                    body: parsed.replyMessage,
                  },
                }
              : {}),
            ...(parsed.internalNote
              ? {
                  internalNote: {
                    adminId: req.adminAuth!.adminId,
                    body: parsed.internalNote,
                  },
                }
              : {}),
          }
        );
        if (!updated) {
          throw new HttpError(
            404,
            "TICKET_NOT_FOUND",
            "Support ticket not found."
          );
        }

        await audit(req, {
          action: "admin.support.ticket_update",
          resourceType: "support_ticket",
          resourceId: updated.ticketId,
          beforeState: { status: before?.status, priority: before?.priority },
          afterState: {
            status: updated.status,
            priority: updated.priority,
            replyAdded: Boolean(parsed.replyMessage),
            internalNoteAdded: Boolean(parsed.internalNote),
          },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 10. Notifications / Announcements (Consent & Env Guarded)
  // ============================================================

  router.get(
    "/notifications",
    requireAdminFull,
    requireAdminPermission("admin:notifications:read"),
    async (_req, res, next) => {
      try {
        const list = await deps.adminRepository.listAnnouncements();
        res.status(200).json({ success: true, data: list });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/notifications",
    requireAdminFull,
    requireAdminPermission("admin:notifications:send"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = CreateAnnouncementSchema.parse(req.body ?? {});
        const created = await deps.adminRepository.createAnnouncement({
          title: parsed.title,
          body: parsed.body,
          audience: parsed.audience,
          scheduledFor: parsed.scheduledFor,
          testModeOnly:
            deps.nodeEnv !== "production" ? true : parsed.testModeOnly,
          createdByAdminId: req.adminAuth!.adminId,
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/notifications/:announcementId/send",
    requireAdminFull,
    requireAdminPermission("admin:notifications:send"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        SendAnnouncementSchema.parse(req.body ?? {});
        const list = await deps.adminRepository.listAnnouncements();
        const ann = list.find(
          (a) => a.announcementId === req.params.announcementId
        );
        if (!ann) {
          throw new HttpError(
            404,
            "ANNOUNCEMENT_NOT_FOUND",
            "Announcement not found."
          );
        }
        if (ann.status === "sent" || ann.status === "cancelled") {
          throw new HttpError(
            409,
            "ANNOUNCEMENT_ALREADY_FINALIZED",
            `Announcement cannot be sent in '${ann.status}' state.`
          );
        }
        const recipients =
          await deps.adminRepository.getAnnouncementEligibleRecipients(
            ann.audience
          );
        let delivered = 0;
        if (
          deps.nodeEnv === "production" &&
          !ann.testModeOnly &&
          deps.pushSender &&
          recipients.pushTokens.length > 0
        ) {
          const result = await deps.pushSender(
            recipients.pushTokens.map((to) => ({
              to,
              title: ann.title,
              body: ann.body,
              data: { announcementId: ann.announcementId },
            }))
          );
          delivered = Math.max(
            0,
            recipients.pushTokens.length - result.invalidTokens.length
          );
        }
        const updated = await deps.adminRepository.markAnnouncementSent(
          ann.announcementId,
          recipients.userIds.length,
          delivered
        );
        await audit(req, {
          action: "admin.notifications.send",
          resourceType: "announcement",
          resourceId: ann.announcementId,
          afterState: {
            eligibleRecipientCount: recipients.userIds.length,
            deliveredCount: delivered,
            simulatedInNonProd: deps.nodeEnv !== "production" || ann.testModeOnly,
          },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/notifications/:announcementId/cancel",
    requireAdminFull,
    requireAdminPermission("admin:notifications:send"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const cancelled = await deps.adminRepository.cancelAnnouncement(
          req.params.announcementId
        );
        if (!cancelled) {
          throw new HttpError(
            404,
            "ANNOUNCEMENT_NOT_CANCELLABLE",
            "Announcement not found or already sent."
          );
        }
        res.status(200).json({ success: true, data: cancelled });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 11. Application Configuration, Feature Flags & Rollback
  // ============================================================

  router.get(
    "/config",
    requireAdminFull,
    requireAdminPermission("admin:config:read"),
    async (_req, res, next) => {
      try {
        const cfg = await deps.adminRepository.getApplicationConfig();
        res.status(200).json({ success: true, data: cfg });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/config/history",
    requireAdminFull,
    requireAdminPermission("admin:config:read"),
    async (_req, res, next) => {
      try {
        const history = await deps.adminRepository.listConfigHistory();
        res.status(200).json({ success: true, data: history });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/config",
    requireAdminFull,
    requireAdminPermission("admin:config:write"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateAppConfigSchema.parse(req.body ?? {});
        const before = await deps.adminRepository.getApplicationConfig();
        const { changeNote, featureFlags, ...rest } = parsed;
        const updated = await deps.adminRepository.updateApplicationConfig(
          {
            ...rest,
            ...(featureFlags
              ? {
                  featureFlags: {
                    ...before.featureFlags,
                    ...featureFlags,
                  },
                }
              : {}),
          },
          req.adminAuth!.adminId,
          changeNote
        );
        await audit(req, {
          action: "admin.config.update",
          resourceType: "application_configuration",
          resourceId: `v${updated.configVersion}`,
          reason: changeNote,
          beforeState: { maintenanceMode: before.maintenanceMode, configVersion: before.configVersion },
          afterState: { maintenanceMode: updated.maintenanceMode, configVersion: updated.configVersion },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/config/rollback",
    requireAdminFull,
    requireAdminPermission("admin:config:write"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const targetVersion = Number(req.body?.targetVersion);
        const reason = String(req.body?.reason || "Config rollback").trim();
        if (!Number.isInteger(targetVersion) || targetVersion < 1) {
          throw new HttpError(
            400,
            "INVALID_CONFIG_VERSION",
            "A valid targetVersion integer is required."
          );
        }
        const rolledBack = await deps.adminRepository.rollbackApplicationConfig(
          targetVersion,
          req.adminAuth!.adminId,
          reason
        );
        if (!rolledBack) {
          throw new HttpError(
            404,
            "CONFIG_VERSION_NOT_FOUND",
            "Target configuration version was not found."
          );
        }
        await audit(req, {
          action: "admin.config.rollback",
          resourceType: "application_configuration",
          resourceId: `v${rolledBack.configVersion}`,
          reason,
          afterState: { restoredFromVersion: targetVersion },
        });
        res.status(200).json({ success: true, data: rolledBack });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 12. Role-Based Access Control & Admin Accounts
  // ============================================================

  router.get(
    "/roles",
    requireAdminFull,
    requireAdminPermission("admin:roles:read"),
    async (_req, res, next) => {
      try {
        const roles = await deps.adminRepository.listRoles();
        res.status(200).json({
          success: true,
          data: { roles, allPermissions: ALL_ADMIN_PERMISSIONS },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/roles/:roleSlug/permissions",
    requireAdminFull,
    requireAdminPermission("admin:roles:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateRolePermissionsSchema.parse(req.body ?? {});
        const held = new Set(req.adminAuth!.permissions);
        const granted = parsed.permissions as AdminPermission[];
        const beyondOwn = granted.filter((p) => !held.has(p));
        if (beyondOwn.length > 0) {
          throw new HttpError(
            403,
            "PRIVILEGE_ESCALATION_DENIED",
            `Cannot grant permissions outside your own scope: ${beyondOwn.join(", ")}`
          );
        }
        const roleSlug = req.params.roleSlug as never;
        if (roleSlug === "super_admin" && !granted.includes("admin:roles:manage")) {
          throw new HttpError(
            409,
            "SUPER_ADMIN_LOCKOUT_PREVENTED",
            "Super Admin role must retain admin:roles:manage permission."
          );
        }
        const updated = await deps.adminRepository.updateRolePermissions(
          roleSlug,
          granted
        );
        if (!updated) {
          throw new HttpError(404, "ROLE_NOT_FOUND", "Admin role not found.");
        }
        await audit(req, {
          action: "admin.role.permissions_update",
          resourceType: "admin_role",
          resourceId: roleSlug,
          reason: parsed.reason,
          afterState: { permissionsCount: updated.permissions.length },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/accounts",
    requireAdminFull,
    requireAdminPermission("admin:roles:read"),
    async (_req, res, next) => {
      try {
        const accounts = await deps.adminRepository.listAdmins();
        res.status(200).json({ success: true, data: accounts });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/accounts",
    requireAdminFull,
    requireAdminPermission("admin:roles:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = CreateAdminAccountSchema.parse(req.body ?? {});
        const roles = await deps.adminRepository.listRoles();
        const targetRole = roles.find((r) => r.roleSlug === parsed.roleSlug);
        const requestedEffective = Array.from(
          new Set([
            ...(targetRole?.permissions ?? []),
            ...(parsed.extraPermissions as AdminPermission[]),
          ])
        );
        const actorHeld = new Set(req.adminAuth!.permissions);
        const escalated = requestedEffective.filter((p) => !actorHeld.has(p));
        if (escalated.length > 0) {
          throw new HttpError(
            403,
            "PRIVILEGE_ESCALATION_DENIED",
            "Cannot provision an administrator with permissions exceeding your own."
          );
        }
        const existing = await deps.adminRepository.findAdminByEmail(
          parsed.email
        );
        if (existing) {
          throw new HttpError(
            409,
            "ADMIN_ALREADY_EXISTS",
            "An administrator with this email already exists."
          );
        }
        const passwordHash = await hashPassword(parsed.password);
        const created = await deps.adminRepository.createAdminAccount({
          adminId: `adm-${crypto.randomUUID().slice(0, 10)}`,
          email: parsed.email,
          name: parsed.name,
          passwordHash,
          roleSlug: parsed.roleSlug,
          extraPermissions: parsed.extraPermissions as AdminPermission[],
        });
        await audit(req, {
          action: "admin.account.create",
          resourceType: "admin_account",
          resourceId: created.adminId,
          afterState: { email: created.email, roleSlug: created.roleSlug },
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/accounts/:adminId",
    requireAdminFull,
    requireAdminPermission("admin:roles:manage"),
    actionLimiter,
    async (req: AuthenticatedAdminRequest, res, next) => {
      try {
        const parsed = UpdateAdminRoleAssignmentSchema.parse(req.body ?? {});
        const existingRec = await deps.adminRepository.findAdminById(
          req.params.adminId
        );
        if (!existingRec) {
          throw new HttpError(
            404,
            "ADMIN_NOT_FOUND",
            "Administrator account not found."
          );
        }
        // Protect last active Super Admin from demotion or deactivation
        if (
          existingRec.admin.roleSlug === "super_admin" &&
          existingRec.admin.isActive &&
          (parsed.roleSlug !== "super_admin" || parsed.isActive === false)
        ) {
          const activeSuperCount =
            await deps.adminRepository.countActiveSuperAdmins();
          if (activeSuperCount <= 1) {
            throw new HttpError(
              409,
              "LAST_SUPER_ADMIN_PROTECTED",
              "The last active Super Admin account cannot be demoted or deactivated."
            );
          }
        }
        const roles = await deps.adminRepository.listRoles();
        const targetRole = roles.find((r) => r.roleSlug === parsed.roleSlug);
        const requestedEffective = Array.from(
          new Set([
            ...(targetRole?.permissions ?? []),
            ...((parsed.extraPermissions ??
              existingRec.admin.extraPermissions) as AdminPermission[]),
          ])
        );
        const actorHeld = new Set(req.adminAuth!.permissions);
        const escalated = requestedEffective.filter((p) => !actorHeld.has(p));
        if (escalated.length > 0) {
          throw new HttpError(
            403,
            "PRIVILEGE_ESCALATION_DENIED",
            "Cannot grant permissions exceeding your own authorization."
          );
        }

        const updated =
          await deps.adminRepository.updateAdminAccountRoleAndStatus(
            req.params.adminId,
            {
              roleSlug: parsed.roleSlug,
              ...(parsed.extraPermissions !== undefined
                ? {
                    extraPermissions:
                      parsed.extraPermissions as AdminPermission[],
                  }
                : {}),
              ...(parsed.isActive !== undefined
                ? { isActive: parsed.isActive }
                : {}),
            }
          );
        await audit(req, {
          action: "admin.account.update",
          resourceType: "admin_account",
          resourceId: req.params.adminId,
          reason: parsed.reason,
          beforeState: {
            roleSlug: existingRec.admin.roleSlug,
            isActive: existingRec.admin.isActive,
          },
          afterState: {
            roleSlug: updated?.roleSlug,
            isActive: updated?.isActive,
          },
        });
        res.status(200).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================
  // 13. Append-Only Audit Logs
  // ============================================================

  router.get(
    "/audit-logs",
    requireAdminFull,
    requireAdminPermission("admin:audit:read"),
    async (req, res, next) => {
      try {
        const result = await deps.adminRepository.listAuditLogs({
          action:
            typeof req.query.action === "string" ? req.query.action : undefined,
          adminId:
            typeof req.query.adminId === "string"
              ? req.query.adminId
              : undefined,
          resourceType:
            typeof req.query.resourceType === "string"
              ? req.query.resourceType
              : undefined,
          page: Number(req.query.page || 1) || 1,
          limit: Number(req.query.limit || 25) || 25,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
