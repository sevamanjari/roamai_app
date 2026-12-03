import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { envConfig } from "../config/env.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { hashShareToken } from "../services/shareSnapshotService.js";
import {
  hashPassword,
  sanitizeUserId,
  signAuthToken,
  verifyPassword,
} from "../utils/crypto.js";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const TokenRequestSchema = z.object({
  email: z.string().trim().email().max(160),
  displayName: z.string().trim().max(80).optional(),
  isGuest: z.boolean().optional(),
  deviceLabel: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(24).optional(),
});

const RegisterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  deviceLabel: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(24).optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  password: z.string().min(1, "Please enter your password.").max(128),
  deviceLabel: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(24).optional(),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be 128 characters or fewer."),
});

const PasswordResetRequestSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(160),
});

const PasswordResetConfirmSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  resetCode: z.string().trim().regex(/^\d{6}$/, "Expected 6-digit reset code."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be 128 characters or fewer."),
});

async function issueSignedSession(params: {
  repository?: PlannerRepository;
  userId: string;
  isGuest: boolean;
  authMethod: "email_token" | "password" | "guest";
  deviceLabel?: string;
  platform?: string;
  secret: string;
}) {
  const sessionId = `sess-${crypto.randomUUID().slice(0, 12)}`;
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  if (params.repository) {
    await params.repository.createUserSession({
      sessionId,
      userId: params.userId,
      deviceLabel: params.deviceLabel || "Mobile App",
      platform: params.platform || "mobile",
      authMethod: params.authMethod,
      expiresAt,
    });
  }
  const token = signAuthToken(
    { sub: params.userId, isGuest: params.isGuest, jti: sessionId },
    params.secret,
    SESSION_TTL_SECONDS
  );
  return { token, sessionId, expiresInSeconds: SESSION_TTL_SECONDS };
}

export function createAuthRouter(
  repository?: PlannerRepository,
  options?: {
    nodeEnv?: string;
    authTokenSecret?: string;
    adminRepository?: AdminRepository;
  }
) {
  const router = Router();
  const nodeEnv = options?.nodeEnv ?? envConfig.nodeEnv;
  const authSecret = options?.authTokenSecret ?? envConfig.authTokenSecret;
  const authLimiter = createUserRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
  });

  // POST /api/auth/register — Create password-authenticated account
  router.post("/register", authLimiter, async (req, res, next) => {
    try {
      if (!repository) {
        throw new HttpError(
          503,
          "AUTH_UNAVAILABLE",
          "Account repository unavailable."
        );
      }
      const parsed = RegisterSchema.parse(req.body ?? {});
      const normalizedEmail = parsed.email.toLowerCase();
      const userId = sanitizeUserId(normalizedEmail);
      const passwordHash = await hashPassword(parsed.password);

      const registered = await repository.registerPasswordAccount({
        userId,
        email: normalizedEmail,
        displayName: parsed.name,
        passwordHash,
      });

      if (registered.conflict || !registered.profile) {
        throw new HttpError(
          409,
          "ACCOUNT_ALREADY_EXISTS",
          "An account with this email already exists or was deleted."
        );
      }

      const issued = await issueSignedSession({
        repository,
        userId,
        isGuest: false,
        authMethod: "password",
        deviceLabel: parsed.deviceLabel,
        platform: parsed.platform,
        secret: authSecret,
      });

      res.status(201).json({
        success: true,
        data: {
          ...issued,
          userId,
          user: {
            id: userId,
            name: registered.profile.displayName,
            email: registered.profile.email,
            isGuest: false,
            authMethod: "password",
            hasPassword: true,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/login — Authenticate with email & password
  router.post("/login", authLimiter, async (req, res, next) => {
    try {
      if (!repository) {
        throw new HttpError(
          503,
          "AUTH_UNAVAILABLE",
          "Account repository unavailable."
        );
      }
      const parsed = LoginSchema.parse(req.body ?? {});
      const account = await repository.findAccountAuthByEmail(parsed.email);

      if (
        !account ||
        account.isDeleted ||
        !account.hasPassword ||
        !account.passwordHash
      ) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password."
        );
      }

      if (
        options?.adminRepository &&
        (await options.adminRepository.isUserSuspended(account.userId))
      ) {
        throw new HttpError(
          403,
          "ACCOUNT_SUSPENDED",
          "This account has been suspended. Please contact support."
        );
      }

      const valid = await verifyPassword(parsed.password, account.passwordHash);
      if (!valid) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password."
        );
      }

      const issued = await issueSignedSession({
        repository,
        userId: account.userId,
        isGuest: false,
        authMethod: "password",
        deviceLabel: parsed.deviceLabel,
        platform: parsed.platform,
        secret: authSecret,
      });

      res.status(200).json({
        success: true,
        data: {
          ...issued,
          userId: account.userId,
          user: {
            id: account.userId,
            name: account.displayName,
            email: account.email,
            isGuest: false,
            authMethod: "password",
            hasPassword: true,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/change-password — Update password for authenticated user
  router.post(
    "/change-password",
    requireAuth,
    authLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!repository || req.auth!.isGuest) {
          throw new HttpError(
            403,
            "GUEST_NOT_ALLOWED",
            "Guest accounts cannot set or update a password."
          );
        }
        const parsed = ChangePasswordSchema.parse(req.body ?? {});
        const profile = await repository.getUserProfile(req.auth!.userId);
        const authRecord = await repository.findAccountAuthByEmail(profile.email);
        if (!authRecord || authRecord.isDeleted) {
          throw new HttpError(404, "ACCOUNT_NOT_FOUND", "Account not found.");
        }
        if (authRecord.hasPassword && authRecord.passwordHash) {
          if (
            !parsed.currentPassword ||
            !(await verifyPassword(parsed.currentPassword, authRecord.passwordHash))
          ) {
            throw new HttpError(
              401,
              "INVALID_CURRENT_PASSWORD",
              "Current password is incorrect."
            );
          }
        }
        const nextHash = await hashPassword(parsed.newPassword);
        await repository.updateAccountPassword(req.auth!.userId, nextHash);
        res.status(200).json({ success: true, data: { updated: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/auth/password-reset/request & /confirm
  router.post("/password-reset/request", authLimiter, async (req, res, next) => {
    try {
      const parsed = PasswordResetRequestSchema.parse(req.body ?? {});
      let previewResetCode: string | undefined;
      if (repository) {
        const rawCode = String(crypto.randomInt(100000, 999999));
        const resetCodeHash = hashShareToken(rawCode);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        const initiated = await repository.initiatePasswordReset(
          parsed.email,
          resetCodeHash,
          expiresAt
        );
        if (initiated && nodeEnv !== "production") {
          previewResetCode = rawCode;
        }
      }
      res.status(200).json({
        success: true,
        data: {
          accepted: true,
          message:
            "If an account exists for that email, reset instructions have been issued.",
          ...(previewResetCode ? { previewResetCode } : {}),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/password-reset/confirm", authLimiter, async (req, res, next) => {
    try {
      if (!repository) {
        throw new HttpError(
          503,
          "AUTH_UNAVAILABLE",
          "Account repository unavailable."
        );
      }
      const parsed = PasswordResetConfirmSchema.parse(req.body ?? {});
      const nextHash = await hashPassword(parsed.newPassword);
      const result = await repository.confirmPasswordReset(
        parsed.email,
        hashShareToken(parsed.resetCode),
        nextHash
      );
      if (!result) {
        throw new HttpError(
          400,
          "INVALID_RESET_CODE",
          "Reset code is invalid or expired."
        );
      }
      res.status(200).json({ success: true, data: { reset: true } });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/token — Guest sessions in production; email token helper preserved in non-prod/test
  router.post("/token", async (req, res, next) => {
    try {
      const parsed = TokenRequestSchema.parse(req.body);
      if (nodeEnv === "production" && !parsed.isGuest) {
        throw new HttpError(
          403,
          "PASSWORD_AUTH_REQUIRED",
          "Direct token issuance is disabled in production; use /api/auth/login or /api/auth/register."
        );
      }

      const userId = parsed.isGuest
        ? "guest"
        : sanitizeUserId(parsed.email);

      if (repository && (await repository.isAccountDeleted(userId))) {
        throw new HttpError(
          403,
          "ACCOUNT_DELETED",
          "This account has been deleted."
        );
      }

      const authMethod = parsed.isGuest ? "guest" : "email_token";

      if (repository) {
        await repository.getUserProfile(userId, {
          email: parsed.isGuest
            ? "guest@roamai.local"
            : parsed.email.trim().toLowerCase(),
          displayName: parsed.displayName,
          authMethod,
        });
      }

      const issued = await issueSignedSession({
        repository,
        userId,
        isGuest: Boolean(parsed.isGuest),
        authMethod,
        deviceLabel: parsed.deviceLabel,
        platform: parsed.platform,
        secret: authSecret,
      });

      res.status(200).json({
        success: true,
        data: {
          ...issued,
          userId,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/logout — Revoke current session
  router.post(
    "/logout",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const sessionId = req.auth!.sessionId;
        let revoked = false;
        if (repository && sessionId) {
          revoked = await repository.revokeUserSession(userId, sessionId);
        }
        res.status(200).json({ success: true, data: { revoked } });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/auth/logout-all — Revoke all active sessions for account
  router.post(
    "/logout-all",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const revokedCount = repository
          ? await repository.revokeAllUserSessions(userId)
          : 0;
        res.status(200).json({ success: true, data: { revokedCount } });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
