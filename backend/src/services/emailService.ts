import nodemailer, { type Transporter } from "nodemailer";
import type { EnvConfig } from "../config/env.js";
import { HttpError } from "../middleware/errorHandler.js";
import { logger } from "../utils/logger.js";

export interface AdminVerificationEmailPayload {
  toEmail: string;
  adminName: string;
  code: string;
  expiresMinutes: number;
  deviceLabel?: string;
}

export type AdminVerificationEmailSender = (
  payload: AdminVerificationEmailPayload
) => Promise<void>;

/**
 * Escapes minimal HTML entities before interpolating into transactional email HTML.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Creates a reusable SMTP transporter for RoamAI Admin email verification codes.
 */
export function createSmtpVerificationEmailSender(
  config: Pick<
    EnvConfig,
    "smtpHost" | "smtpPort" | "smtpSecure" | "smtpUser" | "smtpPass" | "smtpFrom"
  >
): AdminVerificationEmailSender {
  let cachedTransporter: Transporter | null = null;

  return async (payload) => {
    if (!config.smtpHost || !config.smtpUser || !config.smtpPass) {
      throw new HttpError(
        503,
        "SMTP_NOT_CONFIGURED",
        "Email verification is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in backend/.env."
      );
    }

    if (!cachedTransporter) {
      cachedTransporter = nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth: {
          user: config.smtpUser,
          pass: config.smtpPass,
        },
        connectionTimeout: 12000,
        greetingTimeout: 12000,
        socketTimeout: 15000,
      });
    }

    const fromAddress = config.smtpFrom || config.smtpUser;
    const deviceInfo = payload.deviceLabel
      ? `Sign-in device: ${payload.deviceLabel}`
      : "Sign-in attempt to RoamAI Admin Console";

    const text = [
      `Hello ${payload.adminName},`,
      "",
      `Your RoamAI Admin verification code is: ${payload.code}`,
      "",
      `This code expires in ${payload.expiresMinutes} minutes.`,
      deviceInfo,
      "",
      "If you did not initiate this sign-in, ignore this email and check your active admin sessions.",
    ].join("\n");

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #17212a;">
        <h2 style="margin: 0 0 8px; color: #0f3d56; font-size: 18px;">RoamAI Admin Verification Code</h2>
        <p style="margin: 0 0 16px; font-size: 14px; color: #475569;">Hello ${escapeHtml(payload.adminName)}, enter the code below to complete your administrator sign-in:</p>
        <div style="background: #f5f8fa; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 8px; color: #0f3d56; margin-bottom: 16px;">
          ${escapeHtml(payload.code)}
        </div>
        <p style="margin: 0 0 8px; font-size: 13px; color: #475569;">Expires in <strong>${payload.expiresMinutes} minutes</strong>.</p>
        <p style="margin: 0 0 12px; font-size: 12px; color: #64748b;">${escapeHtml(deviceInfo)}</p>
        <p style="margin: 0; font-size: 12px; color: #94a3b8;">If you did not request this code, ignore this email and review your active admin sessions.</p>
      </div>
    `;

    try {
      await cachedTransporter.sendMail({
        from: fromAddress,
        to: payload.toEmail,
        subject: `${payload.code} is your RoamAI Admin verification code`,
        text,
        html,
      });
    } catch (err) {
      logger.error("Failed to send admin verification email via SMTP", {
        host: config.smtpHost,
        port: config.smtpPort,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new HttpError(
        502,
        "EMAIL_DELIVERY_FAILED",
        "Unable to send verification code email. Check SMTP credentials and mail server connectivity."
      );
    }
  };
}
