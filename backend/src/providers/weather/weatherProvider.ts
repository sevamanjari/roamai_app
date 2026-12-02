import type {
  HistoricalClimatePeriod,
  NormalizedWeatherObservation,
  OfficialWeatherAlert,
  WeatherConditionCode,
  WeatherUnitsMetadata,
} from "../../types/shared.js";

export const STANDARD_WEATHER_UNITS: WeatherUnitsMetadata = {
  temperature: "C",
  precipitationMm: "mm",
  snowfallCm: "cm",
  snowDepthCm: "cm",
  windSpeedKmh: "km/h",
  visibilityKm: "km",
};

export interface WeatherProviderPolicy {
  providerName: string;
  attributionText: string;
  attributionUrl: string | null;
  attributionRequired: boolean;
  forecastHorizonDays: number;
  supportsHistoricalClimate: boolean;
  supportsOfficialAlerts: boolean;
  supportsSnowDepth: boolean;
  supportsSnowfallProbability: boolean;
  supportsElevation: boolean;
  cacheableByPolicy: boolean;
  maxCacheTtlSeconds: number;
}

export interface WeatherLocationInput {
  locationId: string;
  locationName: string;
  latitude: number;
  longitude: number;
}

export interface ForecastRequestParams {
  locations: WeatherLocationInput[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  includeHourly?: boolean;
}

export interface HistoricalClimateParams {
  location: WeatherLocationInput;
  month: number; // 1..12
}

export interface ProviderForecastResult {
  observationsByLocationId: Record<string, NormalizedWeatherObservation[]>;
  officialAlertsByLocationId: Record<string, OfficialWeatherAlert[]>;
  providerCallsUsed: number;
}

export interface WeatherProvider {
  readonly policy: WeatherProviderPolicy;
  getForecastBatch(
    params: ForecastRequestParams
  ): Promise<ProviderForecastResult>;
  getHistoricalClimate(
    params: HistoricalClimateParams
  ): Promise<HistoricalClimatePeriod>;
}

export class WeatherProviderError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { status?: number; code?: string; retryable?: boolean } = {}
  ) {
    super(message);
    this.name = "WeatherProviderError";
    this.status = options.status ?? 502;
    this.code = options.code ?? "WEATHER_PROVIDER_ERROR";
    this.retryable = options.retryable ?? false;
  }
}

/**
 * Quantizes coordinates (~5 km grid) to deduplicate equivalent nearby weather requests safely.
 */
export function quantizeCoord(value: number, precision = 2): number {
  const factor = Math.pow(10, precision);
  return Math.round(value * factor) / factor;
}

export function nullableNumber(value: unknown, decimals = 1): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function mapWmoWeatherCode(code: unknown): {
  conditionCode: WeatherConditionCode;
  conditionLabel: string;
} {
  if (typeof code !== "number" || !Number.isFinite(code)) {
    return { conditionCode: "unknown", conditionLabel: "Unavailable" };
  }
  const c = Math.round(code);
  if (c === 0) return { conditionCode: "clear", conditionLabel: "Clear sky" };
  if (c === 1 || c === 2) {
    return { conditionCode: "partly_cloudy", conditionLabel: "Partly cloudy" };
  }
  if (c === 3) return { conditionCode: "cloudy", conditionLabel: "Overcast" };
  if (c === 45 || c === 48) {
    return { conditionCode: "fog", conditionLabel: "Fog / Mist" };
  }
  if (c >= 51 && c <= 57) {
    return { conditionCode: "drizzle", conditionLabel: "Drizzle" };
  }
  if (c === 61 || c === 63 || c === 80 || c === 81) {
    return { conditionCode: "rain", conditionLabel: "Rain" };
  }
  if (c === 65 || c === 82) {
    return { conditionCode: "heavy_rain", conditionLabel: "Heavy rain" };
  }
  if (c === 66 || c === 67) {
    return { conditionCode: "sleet", conditionLabel: "Freezing rain" };
  }
  if (c === 71 || c === 73 || c === 77 || c === 85) {
    return { conditionCode: "snow", conditionLabel: "Snowfall" };
  }
  if (c === 75 || c === 86) {
    return { conditionCode: "heavy_snow", conditionLabel: "Heavy snowfall" };
  }
  if (c >= 95 && c <= 99) {
    return { conditionCode: "thunderstorm", conditionLabel: "Thunderstorm" };
  }
  return { conditionCode: "unknown", conditionLabel: "Variable conditions" };
}

