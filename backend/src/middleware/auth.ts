import type { NextFunction, Request, Response } from "express";
import { envConfig } from "../config/env.js";
import { sanitizeUserId, verifyAuthToken } from "../utils/crypto.js";

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    isGuest: boolean;
    sessionId?: string;
  };
}

type SessionChecker = (
  userId: string,
  sessionId?: string
) => Promise<boolean>;

let registeredSessionChecker: SessionChecker | null = null;
let activeAuthTokenSecret: string | null = null;

export function registerSessionValidator(checker: SessionChecker): void {
  registeredSessionChecker = checker;
}

export function registerAuthTokenSecret(secret: string): void {
  activeAuthTokenSecret = secret;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Missing or invalid authorization token.",
      },
    });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const payload = verifyAuthToken(
    token,
    activeAuthTokenSecret || envConfig.authTokenSecret
  );
  if (!payload) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_TOKEN",
        message: "Your session has expired or is invalid. Please sign in again.",
      },
    });
    return;
  }

  const sanitizedUserId = sanitizeUserId(payload.sub);
  if (registeredSessionChecker) {
    const valid = await registeredSessionChecker(sanitizedUserId, payload.jti);
    if (!valid) {
      res.status(401).json({
        success: false,
        error: {
          code: "SESSION_REVOKED",
          message: "This session has been signed out or the account was removed.",
        },
      });
      return;
    }
  }

  req.auth = {
    userId: sanitizedUserId,
    isGuest: Boolean(payload.isGuest),
    ...(payload.jti ? { sessionId: payload.jti } : {}),
  };
  next();
}
