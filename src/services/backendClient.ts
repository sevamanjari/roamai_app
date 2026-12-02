import type { AuthUser } from "../types/navigation";

const DEFAULT_API_BASE_URL = "http://localhost:4000";
const AUTH_SESSION_STORAGE_KEY = "roamai_auth_session_v1";

interface SecureStoreModule {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

function getOptionalSecureStore(): SecureStoreModule | null {
  try {
    // Dynamic require preserves compatibility with pure Node unit tests.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as Partial<SecureStoreModule>;
    if (
      typeof mod?.getItemAsync === "function" &&
      typeof mod?.setItemAsync === "function" &&
      typeof mod?.deleteItemAsync === "function"
    ) {
      return mod as SecureStoreModule;
    }
    return null;
  } catch {
    return null;
  }
}

export class BackendApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  return (configured || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

const tokenCache = new Map<string, string>();

function getSessionCacheKey(user?: AuthUser | null): string {
  if (!user || user.isGuest || !user.email) return "guest";
  return user.email.trim().toLowerCase();
}

export async function setActiveSessionToken(
  user: AuthUser,
  token: string
): Promise<void> {
  tokenCache.set(getSessionCacheKey(user), token);
  if (!user.isGuest) {
    const store = getOptionalSecureStore();
    if (store) {
      await store
        .setItemAsync(
          AUTH_SESSION_STORAGE_KEY,
          JSON.stringify({ user, token })
        )
        .catch(() => {});
    }
  }
}

export async function loadPersistedSession(): Promise<{
  user: AuthUser;
  token: string;
} | null> {
  const store = getOptionalSecureStore();
  if (!store) return null;
  try {
    const raw = await store.getItemAsync(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: AuthUser; token?: string };
    if (parsed?.user?.email && parsed?.token) {
      tokenCache.set(getSessionCacheKey(parsed.user), parsed.token);
      return { user: parsed.user, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearAuthTokenCache(user?: AuthUser | null): void {
  if (user) {
    tokenCache.delete(getSessionCacheKey(user));
  } else {
    tokenCache.clear();
  }
  if (!user || !user.isGuest) {
    const store = getOptionalSecureStore();
    store?.deleteItemAsync(AUTH_SESSION_STORAGE_KEY).catch(() => {});
  }
}

export async function getActiveBearerToken(
  user?: AuthUser | null
): Promise<string> {
  return fetchAuthToken(user);
}

export async function authJsonRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
  } = {}
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? "POST",
    headers: { "Content-Type": "application/json" },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new BackendApiError(
      response.status || 500,
      payload?.error?.code || "AUTH_REQUEST_FAILED",
      payload?.error?.message || "Unable to complete authentication request."
    );
  }
  return payload.data as T;
}

async function fetchAuthToken(user?: AuthUser | null): Promise<string> {
  const cacheKey = getSessionCacheKey(user);
  const cached = tokenCache.get(cacheKey);
  if (cached) return cached;

  if (user && !user.isGuest) {
    const persisted = await loadPersistedSession();
    if (
      persisted &&
      getSessionCacheKey(persisted.user) === cacheKey &&
      persisted.token
    ) {
      return persisted.token;
    }
  }

  const email =
    !user || user.isGuest || !user.email
      ? "guest@roamai.local"
      : user.email.trim().toLowerCase();

  const runtimePlatform =
    typeof navigator !== "undefined" && navigator.product === "ReactNative"
      ? "mobile"
      : "web";

  const response = await fetch(`${getApiBaseUrl()}/api/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      displayName: user?.name?.trim() || undefined,
      isGuest: Boolean(!user || user.isGuest),
      platform: runtimePlatform,
      deviceLabel: `RoamAI (${runtimePlatform})`,
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success || !payload?.data?.token) {
    throw new BackendApiError(
      response.status || 500,
      payload?.error?.code || "AUTH_TOKEN_ERROR",
      payload?.error?.message ||
        "Unable to establish an authenticated backend session."
    );
  }

  tokenCache.set(cacheKey, payload.data.token as string);
  return payload.data.token as string;
}

export async function backendRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
    user?: AuthUser | null;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const { method = "GET", body, headers = {}, user, signal } = options;
  let token = await fetchAuthToken(user);

  const execute = async (bearerToken: string) => {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearerToken}`,
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json().catch(() => null);
    return { response, json };
  };

  let { response, json } = await execute(token);

  if (response.status === 401) {
    if (user && !user.isGuest) {
      clearAuthTokenCache(user);
      throw new BackendApiError(
        401,
        "SESSION_EXPIRED",
        "Your session has expired or been revoked. Please sign in again."
      );
    }
    tokenCache.delete(getSessionCacheKey(user));
    token = await fetchAuthToken(user);
    ({ response, json } = await execute(token));
  }

  if (!response.ok || !json?.success) {
    throw new BackendApiError(
      response.status || 500,
      json?.error?.code || "REQUEST_FAILED",
      json?.error?.message || "Unable to reach RoamAI backend service."
    );
  }

  return json.data as T;
}
