import type {
  ForecastHorizonKind,
  NormalizedWeatherObservation,
  TripWeatherSnapshotDTO,
  WeatherAlertSourceKind,
  WeatherConditionCode,
  WeatherImpactLevel,
} from "../types/aiItinerary";

/**
 * Formats a temperature in Celsius without ever substituting null/missing values with 0.
 */
export function formatTempValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return `${Math.round(value)}°C`;
}

export function formatTempRange(
  minC: number | null | undefined,
  maxC: number | null | undefined
): string {
  const hasMin = minC !== null && minC !== undefined && Number.isFinite(minC);
  const hasMax = maxC !== null && maxC !== undefined && Number.isFinite(maxC);
  if (!hasMin && !hasMax) return "Temp unavailable";
  if (hasMin && hasMax) return `${Math.round(minC)}°–${Math.round(maxC)}°C`;
  if (hasMax) return `High ${Math.round(maxC)}°C`;
  return `Low ${Math.round(minC!)}°C`;
}

export function formatPercentage(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return `${Math.round(value)}%`;
}

export function formatMillimeters(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  if (value === 0) return "0 mm";
  return `${value.toFixed(1)} mm`;
}

export function formatCentimeters(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  if (value === 0) return "0 cm";
  return `${value.toFixed(1)} cm`;
}

export function formatWindKmh(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return `${Math.round(value)} km/h`;
}

export function formatShortClock(isoString: string | null | undefined): string {
  if (!isoString) return "Unavailable";
  const match = isoString.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

export function getWeatherConditionIconName(
  code: WeatherConditionCode | null | undefined
):
  | "sunny-outline"
  | "partly-sunny-outline"
  | "cloudy-outline"
  | "rainy-outline"
  | "thunderstorm-outline"
  | "snow-outline"
  | "flag-outline"
  | "cloud-offline-outline" {
  switch (code) {
    case "clear":
      return "sunny-outline";
    case "partly_cloudy":
      return "partly-sunny-outline";
    case "cloudy":
    case "fog":
      return "cloudy-outline";
    case "drizzle":
    case "rain":
    case "heavy_rain":
      return "rainy-outline";
    case "thunderstorm":
      return "thunderstorm-outline";
    case "snow":
    case "heavy_snow":
    case "sleet":
      return "snow-outline";
    case "windy":
      return "flag-outline";
    default:
      return "cloud-offline-outline";
  }
}

export function getHorizonBadgeMeta(horizonKind: ForecastHorizonKind): {
  label: string;
  tone: "teal" | "slate" | "amber";
} {
  switch (horizonKind) {
    case "current":
      return { label: "Live Forecast", tone: "teal" };
    case "short_term_forecast":
      return { label: "Forecast", tone: "teal" };
    case "historical_climate":
      return { label: "Historical Climate", tone: "slate" };
    default:
      return { label: "Unavailable", tone: "amber" };
  }
}

export function getImpactBadgeMeta(level: WeatherImpactLevel): {
  label: string;
  tone: "ok" | "caution" | "alert" | "muted";
} {
  switch (level) {
    case "no_concern":
      return { label: "Favorable", tone: "ok" };
    case "potential_disruption":
      return { label: "Potential Disruption", tone: "caution" };
    case "significant_disruption":
      return { label: "High Disruption", tone: "alert" };
    default:
      return { label: "Check Locally", tone: "muted" };
  }
}

export function getAlertSourceBadgeLabel(sourceKind: WeatherAlertSourceKind): {
  label: string;
  isOfficial: boolean;
} {
  if (sourceKind === "official_warning") {
    return { label: "Official Weather Advisory", isOfficial: true };
  }
  if (sourceKind === "application_impact_assessment") {
    return { label: "Trip Impact Assessment", isOfficial: false };
  }
  return { label: "Forecast Alert", isOfficial: false };
}

export function isWeatherSnapshotStale(
  snapshot: TripWeatherSnapshotDTO | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!snapshot) return false;
  if (!snapshot.expiresAt) return false;
  const expiresMs = new Date(snapshot.expiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return false;
  return nowMs > expiresMs;
}

export function buildObservationRainSummary(
  obs: NormalizedWeatherObservation | null | undefined
): string {
  if (!obs) return "Rain data unavailable";
  const parts: string[] = [];
  if (
    obs.precipitationProbabilityPct !== null &&
    obs.precipitationProbabilityPct !== undefined
  ) {
    parts.push(`${Math.round(obs.precipitationProbabilityPct)}% chance`);
  }
  if (obs.rainfallMm !== null && obs.rainfallMm !== undefined && obs.rainfallMm > 0) {
    parts.push(`${obs.rainfallMm.toFixed(1)} mm`);
  }
  return parts.length > 0 ? parts.join(" · ") : "No forecast rain data";
}

export function buildWeatherModifyPrompt(params: {
  dayNumber: number;
  locationName: string;
  impactSummary: string;
  conditionSummary: string;
}): string {
  return `Day ${params.dayNumber} in ${params.locationName} shows ${params.conditionSummary} (${params.impactSummary}). Suggest practical indoor or weather-resilient activity adjustments for Day ${params.dayNumber} while keeping pacing comfortable.`;
}

