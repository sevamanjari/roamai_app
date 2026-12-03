import type { NextFunction, Request, Response } from "express";
import type {
  AdminAccountDTO,
  AdminPermission,
  AdminRoleSlug,
} from "../types/shared.js";
import { verifyAdminToken } from "../utils/crypto.js";

export interface AuthenticatedAdminRequest extends Request {
  adminAuth?: {
    adminId: string;
    email: string;
    name: string;
    roleSlug: AdminRoleSlug;
    permissions: AdminPermission[];
    sessionId: string;
    mfaVerified: boolean;
    tokenType: "admin_access" | "admin_mfa_pending";
  };
}

export interface AdminAuthVerifierDeps {
  adminTokenSecret: string;
  nodeEnv: string;
  loadAdminAndSession: (
    adminId: string,
    sessionId: string
  ) => Promise<{
    admin: AdminAccountDTO | null;
    sessionValid: boolean;
    mfaVerified: boolean;
  }>;
}

export function extractAdminCookieOrBearer(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice("Bearer ".length).trim();
    if (token) return token;
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const [k, ...rest] = part.trim().split("=");
      if (k === "roamai_admin_session" && rest.length > 0) {
        return decodeURIComponent(rest.join("="));
      }
    }
  }
  return null;
}

export function createRequireAdminAuth(
  deps: AdminAuthVerifierDeps,
  options?: { allowMfaPending?: boolean }
) {
  return async (
    req: AuthenticatedAdminRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const rawToken = extractAdminCookieOrBearer(req);
    if (!rawToken) {
      res.status(401).json({
        success: false,
        error: {
          code: "ADMIN_UNAUTHORIZED",
          message: "Administrator authentication required.",
        },
      });
      return;
    }

    const payload = verifyAdminToken(rawToken, deps.adminTokenSecret);
    if (!payload) {
      res.status(401).json({
        success: false,
        error: {
          code: "ADMIN_TOKEN_INVALID",
          message: "Administrator session is invalid or expired.",
        },
      });
      return;
    }

    const { admin, sessionValid, mfaVerified } =
      await deps.loadAdminAndSession(payload.sub, payload.jti);

    if (!admin || !admin.isActive || !sessionValid) {
      res.status(401).json({
        success: false,
        error: {
          code: "ADMIN_SESSION_REVOKED",
          message: "Administrator account is inactive or session was revoked.",
        },
      });
      return;
    }

    if (!options?.allowMfaPending) {
      if (payload.typ !== "admin_access" || !mfaVerified) {
        res.status(403).json({
          success: false,
          error: {
            code: "ADMIN_MFA_REQUIRED",
            message:
              "Multi-factor authentication verification is required before accessing admin resources.",
          },
        });
        return;
      }
    }

    req.adminAuth = {
      adminId: admin.adminId,
      email: admin.email,
      name: admin.name,
      roleSlug: admin.roleSlug,
      permissions: admin.effectivePermissions,
      sessionId: payload.jti,
      mfaVerified,
      tokenType: payload.typ,
    };
    next();
  };
}

export function requireAdminPermission(...required: AdminPermission[]) {
  return (
    req: AuthenticatedAdminRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.adminAuth) {
      res.status(401).json({
        success: false,
        error: {
          code: "ADMIN_UNAUTHORIZED",
          message: "Administrator authentication required.",
        },
      });
      return;
    }

    const held = new Set(req.adminAuth.permissions);
    const missing = required.filter((perm) => !held.has(perm));
    if (missing.length > 0) {
      res.status(403).json({
        success: false,
        error: {
          code: "ADMIN_FORBIDDEN",
          message: `Insufficient administrative permission (missing: ${missing.join(", ")}).`,
        },
      });
      return;
    }
    next();
  };
}
