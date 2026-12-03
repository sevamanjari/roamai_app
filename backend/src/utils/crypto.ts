import crypto from "node:crypto";

export interface AuthTokenPayload {
  sub: string;
  isGuest: boolean;
  jti?: string;
  aud?: string;
  iat: number;
  exp: number;
}

export interface AdminTokenPayload {
  sub: string;
  jti: string;
  aud: "roamai-admin";
  typ: "admin_access" | "admin_mfa_pending";
  roleSlug: string;
  mfaVerified: boolean;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  return Buffer.from(normalized, "base64").toString("utf8");
}

export function signAuthToken(
  payload: Omit<AuthTokenPayload, "iat" | "exp">,
  secret: string,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AuthTokenPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadPart = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerPart}.${payloadPart}`;
  const sig = base64UrlEncode(
    crypto.createHmac("sha256", secret).update(data).digest()
  );
  return `${data}.${sig}`;
}

export function verifyAuthToken(
  token: string,
  secret: string
): AuthTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  const data = `${headerPart}.${payloadPart}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", secret).update(data).digest()
  );

  const a = Buffer.from(sigPart);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadPart)) as AuthTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !parsed.sub ||
      parsed.aud === "roamai-admin" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < nowSec
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signAdminToken(
  payload: Omit<AdminTokenPayload, "iat" | "exp" | "aud">,
  secret: string,
  ttlSeconds = 60 * 60 * 8
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AdminTokenPayload = {
    ...payload,
    aud: "roamai-admin",
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadPart = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerPart}.${payloadPart}`;
  const sig = base64UrlEncode(
    crypto.createHmac("sha256", secret).update(data).digest()
  );
  return `${data}.${sig}`;
}

export function verifyAdminToken(
  token: string,
  secret: string
): AdminTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  const data = `${headerPart}.${payloadPart}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", secret).update(data).digest()
  );

  const a = Buffer.from(sigPart);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadPart)) as AdminTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !parsed.sub ||
      !parsed.jti ||
      parsed.aud !== "roamai-admin" ||
      (parsed.typ !== "admin_access" && parsed.typ !== "admin_mfa_pending") ||
      typeof parsed.exp !== "number" ||
      parsed.exp < nowSec
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeUserId(rawAccount: string): string {
  return rawAccount.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "_");
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Hashes a user password with a random 16-byte salt using Node's built-in scrypt KDF.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) {
    return false;
  }
  try {
    const expected = Buffer.from(hexDigest, "hex");
    const derived = await scryptAsync(password, salt, expected.length, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    });
    return (
      expected.length === derived.length &&
      crypto.timingSafeEqual(expected, derived)
    );
  } catch {
    return false;
  }
}

export function hashCanonicalObject(value: unknown): string {
  const normalized = canonicalStringify(value);
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`)
    .join(",")}}`;
}
