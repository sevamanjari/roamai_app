const SENSITIVE_KEY_PATTERN =
  /(api[-_]?key|authorization|token|secret|password|gemini)/i;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._-]+/gi;
const GEMINI_KEY_PATTERN = /AIza[0-9A-Za-z\-_]{20,}/g;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function sanitizeString(input: string): string {
  return input
    .replace(BEARER_PATTERN, "Bearer [REDACTED]")
    .replace(GEMINI_KEY_PATTERN, "[REDACTED_API_KEY]")
    .replace(EMAIL_PATTERN, "[REDACTED_EMAIL]");
}

export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return sanitizeString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (meta) {
      console.log(`[INFO] ${sanitizeString(message)}`, sanitizeForLog(meta));
    } else {
      console.log(`[INFO] ${sanitizeString(message)}`);
    }
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (meta) {
      console.warn(`[WARN] ${sanitizeString(message)}`, sanitizeForLog(meta));
    } else {
      console.warn(`[WARN] ${sanitizeString(message)}`);
    }
  },
  error(message: string, meta?: Record<string, unknown>) {
    if (meta) {
      console.error(`[ERROR] ${sanitizeString(message)}`, sanitizeForLog(meta));
    } else {
      console.error(`[ERROR] ${sanitizeString(message)}`);
    }
  },
};
