import dotenv from "dotenv";
import { logger } from "../utils/logger.js";

dotenv.config();

export type GeoProviderChoice = "curated" | "geoapify" | "google";

export interface EnvConfig {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  mongoUri: string;
  authTokenSecret: string;
  adminTokenSecret: string;
  adminSessionTtlSeconds: number;
  adminCorsOrigin: string;
  adminMfaIssuer: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  geminiApiKey: string;
  geminiModel: string;
  aiMaxOutputTokens: number;
  aiRequestTimeoutMs: number;
  aiMaxRetries: number;
  aiDailyGenerationLimit: number;
  aiDailyAssistantLimit: number;
  aiAssistantMaxInstructionChars: number;
  aiMaxTripDays: number;
  aiRateLimitWindowMs: number;
  aiRateLimitMaxRequests: number;
  jobLeaseTimeoutMs: number;
  geoProvider: GeoProviderChoice;
  geoapifyApiKey: string;
  googleMapsApiKey: string;
  geoRequestTimeoutMs: number;
  geoMaxRetries: number;
  geoMaxWaypoints: number;
  geoDailyCreditLimit: number;
  geoRateLimitWindowMs: number;
  geoRateLimitMaxRequests: number;
  geoLocationCacheTtlHours: number;
  geoRouteCacheTtlHours: number;
  weatherProvider: "open-meteo" | "openweather";
  openMeteoForecastUrl: string;
  openMeteoArchiveUrl: string;
  openMeteoApiKey: string;
  openWeatherApiKey: string;
  weatherRequestTimeoutMs: number;
  weatherMaxRetries: number;
  weatherForecastHorizonDays: number;
  weatherCacheTtlMinutes: number;
  weatherHistoricalCacheTtlHours: number;
  weatherMonitorIntervalMs: number;
  weatherDailyRefreshLimit: number;
  weatherRateLimitWindowMs: number;
  weatherRateLimitMaxRequests: number;
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  name: string
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid environment variable ${name}: expected positive integer.`);
  }
  return parsed;
}

function validateFlashModel(model: string): string {
  const trimmed = model.trim();
  if (!trimmed.toLowerCase().includes("flash")) {
    throw new Error(
      `GEMINI_MODEL must target a supported Gemini Flash-series model (received "${trimmed}").`
    );
  }
  return trimmed;
}

function validateGeoProvider(raw?: string): GeoProviderChoice {
  const val = (raw?.trim().toLowerCase() || "curated") as GeoProviderChoice;
  if (val !== "curated" && val !== "geoapify" && val !== "google") {
    throw new Error(
      `Invalid GEO_PROVIDER "${raw}": expected curated, geoapify, or google.`
    );
  }
  return val;
}

export function loadEnvConfig(env: NodeJS.ProcessEnv = process.env): EnvConfig {
  const nodeEnv = env.NODE_ENV?.trim() || "development";
  const authSecret =
    env.AUTH_TOKEN_SECRET?.trim() ||
    (nodeEnv === "production"
      ? ""
      : "roamai-dev-only-token-secret-change-in-prod");

  if (!authSecret) {
    throw new Error("AUTH_TOKEN_SECRET must be set in production.");
  }

  const adminSecret =
    env.ADMIN_TOKEN_SECRET?.trim() ||
    (nodeEnv === "production"
      ? `${authSecret}::admin-isolated`
      : "roamai-dev-only-admin-secret-change-in-prod");

  return {
    port: parsePositiveInt(env.PORT, 4000, "PORT"),
    nodeEnv,
    corsOrigin: env.CORS_ORIGIN?.trim() || "*",
    mongoUri: env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/roamai",
    authTokenSecret: authSecret,
    adminTokenSecret: adminSecret,
    adminSessionTtlSeconds: parsePositiveInt(
      env.ADMIN_SESSION_TTL_SECONDS,
      28800,
      "ADMIN_SESSION_TTL_SECONDS"
    ),
    adminCorsOrigin:
      env.ADMIN_CORS_ORIGIN?.trim() || "http://localhost:3000",
    adminMfaIssuer: env.ADMIN_MFA_ISSUER?.trim() || "RoamAI Admin",
    smtpHost: env.SMTP_HOST?.trim() || "",
    smtpPort: parsePositiveInt(env.SMTP_PORT, 465, "SMTP_PORT"),
    smtpSecure:
      env.SMTP_SECURE?.trim().toLowerCase() === "true"
        ? true
        : env.SMTP_SECURE?.trim().toLowerCase() === "false"
          ? false
          : parsePositiveInt(env.SMTP_PORT, 465, "SMTP_PORT") === 465,
    smtpUser: env.SMTP_USER?.trim() || "",
    smtpPass: env.SMTP_PASS?.trim() || "",
    smtpFrom:
      env.SMTP_FROM?.trim() ||
      (env.SMTP_USER?.trim() ? `RoamAI Admin <${env.SMTP_USER.trim()}>` : ""),
    geminiApiKey: env.GEMINI_API_KEY?.trim() || "",
    geminiModel: validateFlashModel(
      env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
    ),
    aiMaxOutputTokens: parsePositiveInt(
      env.AI_MAX_OUTPUT_TOKENS,
      8192,
      "AI_MAX_OUTPUT_TOKENS"
    ),
    aiRequestTimeoutMs: parsePositiveInt(
      env.AI_REQUEST_TIMEOUT_MS,
      45000,
      "AI_REQUEST_TIMEOUT_MS"
    ),
    aiMaxRetries: Math.min(
      parsePositiveInt(env.AI_MAX_RETRIES, 2, "AI_MAX_RETRIES"),
      5
    ),
    aiDailyGenerationLimit: parsePositiveInt(
      env.AI_DAILY_GENERATION_LIMIT,
      15,
      "AI_DAILY_GENERATION_LIMIT"
    ),
    aiDailyAssistantLimit: parsePositiveInt(
      env.AI_DAILY_ASSISTANT_LIMIT,
      40,
      "AI_DAILY_ASSISTANT_LIMIT"
    ),
    aiAssistantMaxInstructionChars: Math.min(
      parsePositiveInt(
        env.AI_ASSISTANT_MAX_INSTRUCTION_CHARS,
        1000,
        "AI_ASSISTANT_MAX_INSTRUCTION_CHARS"
      ),
      2000
    ),
    aiMaxTripDays: parsePositiveInt(
      env.AI_MAX_TRIP_DAYS,
      14,
      "AI_MAX_TRIP_DAYS"
    ),
    aiRateLimitWindowMs: parsePositiveInt(
      env.AI_RATE_LIMIT_WINDOW_MS,
      60000,
      "AI_RATE_LIMIT_WINDOW_MS"
    ),
    aiRateLimitMaxRequests: parsePositiveInt(
      env.AI_RATE_LIMIT_MAX_REQUESTS,
      10,
      "AI_RATE_LIMIT_MAX_REQUESTS"
    ),
    jobLeaseTimeoutMs: parsePositiveInt(
      env.JOB_LEASE_TIMEOUT_MS,
      90000,
      "JOB_LEASE_TIMEOUT_MS"
    ),
    geoProvider: validateGeoProvider(env.GEO_PROVIDER),
    geoapifyApiKey: env.GEOAPIFY_API_KEY?.trim() || "",
    googleMapsApiKey: env.GOOGLE_MAPS_API_KEY?.trim() || "",
    geoRequestTimeoutMs: parsePositiveInt(
      env.GEO_REQUEST_TIMEOUT_MS,
      10000,
      "GEO_REQUEST_TIMEOUT_MS"
    ),
    geoMaxRetries: Math.min(
      parsePositiveInt(env.GEO_MAX_RETRIES, 1, "GEO_MAX_RETRIES"),
      3
    ),
    geoMaxWaypoints: Math.min(
      parsePositiveInt(env.GEO_MAX_WAYPOINTS, 12, "GEO_MAX_WAYPOINTS"),
      25
    ),
    geoDailyCreditLimit: parsePositiveInt(
      env.GEO_DAILY_CREDIT_LIMIT,
      300,
      "GEO_DAILY_CREDIT_LIMIT"
    ),
    geoRateLimitWindowMs: parsePositiveInt(
      env.GEO_RATE_LIMIT_WINDOW_MS,
      60000,
      "GEO_RATE_LIMIT_WINDOW_MS"
    ),
    geoRateLimitMaxRequests: parsePositiveInt(
      env.GEO_RATE_LIMIT_MAX_REQUESTS,
      30,
      "GEO_RATE_LIMIT_MAX_REQUESTS"
    ),
    geoLocationCacheTtlHours: parsePositiveInt(
      env.GEO_LOCATION_CACHE_TTL_HOURS,
      168,
      "GEO_LOCATION_CACHE_TTL_HOURS"
    ),
    geoRouteCacheTtlHours: parsePositiveInt(
      env.GEO_ROUTE_CACHE_TTL_HOURS,
      24,
      "GEO_ROUTE_CACHE_TTL_HOURS"
    ),
    weatherProvider:
      env.WEATHER_PROVIDER?.trim().toLowerCase() === "openweather"
        ? "openweather"
        : "open-meteo",
    openMeteoForecastUrl:
      env.OPEN_METEO_FORECAST_URL?.trim() ||
      "https://api.open-meteo.com/v1/forecast",
    openMeteoArchiveUrl:
      env.OPEN_METEO_ARCHIVE_URL?.trim() ||
      "https://archive-api.open-meteo.com/v1/archive",
    openMeteoApiKey: env.OPEN_METEO_API_KEY?.trim() || "",
    openWeatherApiKey: env.OPENWEATHER_API_KEY?.trim() || "",
    weatherRequestTimeoutMs: parsePositiveInt(
      env.WEATHER_REQUEST_TIMEOUT_MS,
      10000,
      "WEATHER_REQUEST_TIMEOUT_MS"
    ),
    weatherMaxRetries: Math.min(
      parsePositiveInt(env.WEATHER_MAX_RETRIES, 1, "WEATHER_MAX_RETRIES"),
      3
    ),
    weatherForecastHorizonDays: Math.min(
      parsePositiveInt(
        env.WEATHER_FORECAST_HORIZON_DAYS,
        16,
        "WEATHER_FORECAST_HORIZON_DAYS"
      ),
      16
    ),
    weatherCacheTtlMinutes: parsePositiveInt(
      env.WEATHER_CACHE_TTL_MINUTES,
      180,
      "WEATHER_CACHE_TTL_MINUTES"
    ),
    weatherHistoricalCacheTtlHours: parsePositiveInt(
      env.WEATHER_HISTORICAL_CACHE_TTL_HOURS,
      168,
      "WEATHER_HISTORICAL_CACHE_TTL_HOURS"
    ),
    weatherMonitorIntervalMs: parsePositiveInt(
      env.WEATHER_MONITOR_INTERVAL_MS,
      900000,
      "WEATHER_MONITOR_INTERVAL_MS"
    ),
    weatherDailyRefreshLimit: parsePositiveInt(
      env.WEATHER_DAILY_REFRESH_LIMIT,
      40,
      "WEATHER_DAILY_REFRESH_LIMIT"
    ),
    weatherRateLimitWindowMs: parsePositiveInt(
      env.WEATHER_RATE_LIMIT_WINDOW_MS,
      60000,
      "WEATHER_RATE_LIMIT_WINDOW_MS"
    ),
    weatherRateLimitMaxRequests: parsePositiveInt(
      env.WEATHER_RATE_LIMIT_MAX_REQUESTS,
      20,
      "WEATHER_RATE_LIMIT_MAX_REQUESTS"
    ),
  };
}

export const envConfig = loadEnvConfig();

/**
 * Verifies required hosting environment variables before starting the HTTP server in production.
 */
export function validateProductionStartupEnv(config: EnvConfig): void {
  if (config.nodeEnv !== "production") return;

  if (
    !config.mongoUri ||
    config.mongoUri.includes("127.0.0.1") ||
    config.mongoUri.includes("localhost")
  ) {
    throw new Error(
      "MONGODB_URI must point to a hosted MongoDB instance (not localhost) when NODE_ENV=production."
    );
  }

  if (config.authTokenSecret.length < 32) {
    throw new Error(
      "AUTH_TOKEN_SECRET must be at least 32 characters in production."
    );
  }

  if (!config.geminiApiKey) {
    logger.warn(
      "GEMINI_API_KEY is not set; AI generation and assistant endpoints will fail until configured."
    );
  }
}
