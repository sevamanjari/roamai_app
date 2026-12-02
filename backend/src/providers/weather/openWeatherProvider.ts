import type {
  HistoricalClimatePeriod,
  NormalizedWeatherObservation,
  OfficialWeatherAlert,
  WeatherConditionCode,
} from "../../types/shared.js";
import {
  nullableNumber,
  STANDARD_WEATHER_UNITS,
  WeatherProviderError,
  type ForecastRequestParams,
  type HistoricalClimateParams,
  type ProviderForecastResult,
  type WeatherProvider,
  type WeatherProviderPolicy,
} from "./weatherProvider.js";

interface OpenWeatherOneCallPayload {
  lat?: number;
  lon?: number;
  timezone?: string;
  current?: {
    dt?: number;
    temp?: number;
    feels_like?: number;
    humidity?: number;
    visibility?: number;
    wind_speed?: number;
    wind_gust?: number;
    weather?: { id?: number; description?: string }[];
  };
  daily?: {
    dt?: number;
    sunrise?: number;
    sunset?: number;
    temp?: { min?: number; max?: number };
    feels_like?: { day?: number; night?: number };
    humidity?: number;
    wind_speed?: number;
    wind_gust?: number;
    pop?: number;
    rain?: number;
    snow?: number;
    weather?: { id?: number; description?: string }[];
  }[];
  alerts?: {
    sender_name?: string;
    event?: string;
    start?: number;
    end?: number;
    description?: string;
  }[];
}

function mapOpenWeatherCondition(id?: number, desc?: string): {
  conditionCode: WeatherConditionCode;
  conditionLabel: string;
} {
  if (typeof id !== "number") {
    return { conditionCode: "unknown", conditionLabel: desc || "Unavailable" };
  }
  if (id >= 200 && id < 300) {
    return { conditionCode: "thunderstorm", conditionLabel: desc || "Thunderstorm" };
  }
  if (id >= 300 && id < 400) {
    return { conditionCode: "drizzle", conditionLabel: desc || "Drizzle" };
  }
  if (id >= 500 && id < 600) {
    return {
      conditionCode: id >= 502 ? "heavy_rain" : "rain",
      conditionLabel: desc || "Rain",
    };
  }
  if (id >= 600 && id < 700) {
    return {
      conditionCode: id === 602 || id === 622 ? "heavy_snow" : "snow",
      conditionLabel: desc || "Snow",
    };
  }
  if (id >= 700 && id < 800) {
    return { conditionCode: "fog", conditionLabel: desc || "Mist / Fog" };
  }
  if (id === 800) return { conditionCode: "clear", conditionLabel: "Clear" };
  if (id === 801 || id === 802) {
    return { conditionCode: "partly_cloudy", conditionLabel: desc || "Partly cloudy" };
  }
  return { conditionCode: "cloudy", conditionLabel: desc || "Cloudy" };
}

/**
 * Optional OpenWeather One Call 3.0 provider adapter.
 * Activated ONLY when explicitly configured via WEATHER_PROVIDER=openweather and OPENWEATHER_API_KEY.
 */
export class OpenWeatherProvider implements WeatherProvider {
  readonly policy: WeatherProviderPolicy = {
    providerName: "openweather",
    attributionText: "Weather data by OpenWeather",
    attributionUrl: "https://openweathermap.org/",
    attributionRequired: true,
    forecastHorizonDays: 8,
    supportsHistoricalClimate: false,
    supportsOfficialAlerts: true,
    supportsSnowDepth: false,
    supportsSnowfallProbability: false,
    supportsElevation: false,
    cacheableByPolicy: true,
    maxCacheTtlSeconds: 60 * 60 * 3,
  };

  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: {
    apiKey: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }) {
    if (!options.apiKey) {
      throw new WeatherProviderError(
        "OPENWEATHER_API_KEY is required when WEATHER_PROVIDER=openweather.",
        { status: 503, code: "WEATHER_NOT_CONFIGURED" }
      );
    }
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async getForecastBatch(
    params: ForecastRequestParams
  ): Promise<ProviderForecastResult> {
    const observationsByLocationId: Record<
      string,
      NormalizedWeatherObservation[]
    > = {};
    const officialAlertsByLocationId: Record<string, OfficialWeatherAlert[]> =
      {};
    let calls = 0;

    for (const loc of params.locations) {
      const url = new URL("https://api.openweathermap.org/data/3.0/onecall");
      url.searchParams.set("lat", loc.latitude.toFixed(4));
      url.searchParams.set("lon", loc.longitude.toFixed(4));
      url.searchParams.set("units", "metric");
      url.searchParams.set("exclude", "minutely,hourly");
      url.searchParams.set("appid", this.apiKey);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await this.fetchImpl(url.toString(), {
          method: "GET",
          signal: controller.signal,
        });
        calls += 1;
        if (!res.ok) {
          throw new WeatherProviderError(
            `OpenWeather returned HTTP ${res.status}.`,
            { status: res.status, retryable: res.status >= 500 || res.status === 429 }
          );
        }
        const payload = (await res.json()) as OpenWeatherOneCallPayload;
        const generatedAt = new Date().toISOString();
        const todayStr = generatedAt.slice(0, 10);

        observationsByLocationId[loc.locationId] = (payload.daily ?? []).map(
          (d) => {
            const dateStr = d.dt
              ? new Date(d.dt * 1000).toISOString().slice(0, 10)
              : todayStr;
            const cond = mapOpenWeatherCondition(
              d.weather?.[0]?.id,
              d.weather?.[0]?.description
            );
            return {
              locationId: loc.locationId,
              locationName: loc.locationName,
              latitude: nullableNumber(payload.lat ?? loc.latitude, 4),
              longitude: nullableNumber(payload.lon ?? loc.longitude, 4),
              elevationMeters: null,
              timezone: payload.timezone || "UTC",
              forecastDate: dateStr,
              horizonKind:
                dateStr === todayStr ? "current" : "short_term_forecast",
              dataStatus: "available",
              currentTempC:
                dateStr === todayStr ? nullableNumber(payload.current?.temp) : null,
              tempMinC: nullableNumber(d.temp?.min),
              tempMaxC: nullableNumber(d.temp?.max),
              apparentTempMinC: nullableNumber(d.feels_like?.night),
              apparentTempMaxC: nullableNumber(d.feels_like?.day),
              conditionCode: cond.conditionCode,
              conditionLabel: cond.conditionLabel,
              precipitationProbabilityPct:
                typeof d.pop === "number" ? Math.round(d.pop * 100) : null,
              rainfallMm: nullableNumber(d.rain),
              // OpenWeather reports snow volume in mm; convert 10mm water eq -> ~1cm conservative note
              snowfallCm:
                typeof d.snow === "number" ? nullableNumber(d.snow / 10) : null,
              snowfallProbabilityPct: null,
              snowDepthCm: null,
              windSpeedKmh:
                typeof d.wind_speed === "number"
                  ? nullableNumber(d.wind_speed * 3.6)
                  : null,
              windGustKmh:
                typeof d.wind_gust === "number"
                  ? nullableNumber(d.wind_gust * 3.6)
                  : null,
              humidityPct: nullableNumber(d.humidity, 0),
              visibilityKm:
                dateStr === todayStr &&
                typeof payload.current?.visibility === "number"
                  ? nullableNumber(payload.current.visibility / 1000)
                  : null,
              sunriseIso: d.sunrise
                ? new Date(d.sunrise * 1000).toISOString()
                : null,
              sunsetIso: d.sunset
                ? new Date(d.sunset * 1000).toISOString()
                : null,
              hourly: [],
              providerSource: this.policy.providerName,
              attributionText: this.policy.attributionText,
              attributionUrl: this.policy.attributionUrl,
              forecastGeneratedAt: generatedAt,
              lastUpdatedAt: generatedAt,
              units: STANDARD_WEATHER_UNITS,
            };
          }
        );

        officialAlertsByLocationId[loc.locationId] = (payload.alerts ?? []).map(
          (a, idx) => ({
            id: `ow-${loc.locationId}-${idx}-${a.start ?? 0}`,
            senderName: a.sender_name || "Meteorological Agency",
            event: a.event || "Weather Advisory",
            severity: "warning",
            startIso: a.start
              ? new Date(a.start * 1000).toISOString()
              : generatedAt,
            endIso: a.end ? new Date(a.end * 1000).toISOString() : generatedAt,
            description: a.description || "Check official meteorological guidance.",
            source: "OpenWeather Official Alerts",
          })
        );
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      observationsByLocationId,
      officialAlertsByLocationId,
      providerCallsUsed: calls,
    };
  }

  async getHistoricalClimate(
    params: HistoricalClimateParams
  ): Promise<HistoricalClimatePeriod> {
    throw new WeatherProviderError(
      `OpenWeather free/standard adapter does not support historical climate lookup for ${params.location.locationName}.`,
      { status: 501, code: "UNSUPPORTED_CAPABILITY" }
    );
  }
}

