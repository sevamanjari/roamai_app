import type {
  HistoricalClimatePeriod,
  HourlyWeatherPoint,
  NormalizedWeatherObservation,
} from "../../types/shared.js";
import {
  mapWmoWeatherCode,
  nullableNumber,
  STANDARD_WEATHER_UNITS,
  WeatherProviderError,
  type ForecastRequestParams,
  type HistoricalClimateParams,
  type ProviderForecastResult,
  type WeatherProvider,
  type WeatherProviderPolicy,
} from "./weatherProvider.js";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface OpenMeteoForecastPayload {
  latitude?: number;
  longitude?: number;
  elevation?: number;
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number | null;
    apparent_temperature?: number | null;
    relative_humidity_2m?: number | null;
    weather_code?: number | null;
    wind_speed_10m?: number | null;
    wind_gusts_10m?: number | null;
    rain?: number | null;
    snowfall?: number | null;
  };
  daily?: {
    time?: string[];
    weather_code?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    apparent_temperature_max?: (number | null)[];
    apparent_temperature_min?: (number | null)[];
    rain_sum?: (number | null)[];
    snowfall_sum?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
    wind_gusts_10m_max?: (number | null)[];
    sunrise?: string[];
    sunset?: string[];
  };
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    apparent_temperature?: (number | null)[];
    precipitation_probability?: (number | null)[];
    rain?: (number | null)[];
    snowfall?: (number | null)[];
    snow_depth?: (number | null)[];
    weather_code?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    visibility?: (number | null)[];
  };
}

interface OpenMeteoArchivePayload {
  latitude?: number;
  longitude?: number;
  elevation?: number;
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    rain_sum?: (number | null)[];
    snowfall_sum?: (number | null)[];
  };
  hourly?: {
    snow_depth?: (number | null)[];
  };
}

export class OpenMeteoWeatherProvider implements WeatherProvider {
  readonly policy: WeatherProviderPolicy = {
    providerName: "open-meteo",
    attributionText: "Weather data by Open-Meteo.com (CC BY 4.0)",
    attributionUrl: "https://open-meteo.com/",
    attributionRequired: true,
    forecastHorizonDays: 16,
    supportsHistoricalClimate: true,
    supportsOfficialAlerts: false,
    supportsSnowDepth: true,
    supportsSnowfallProbability: false,
    supportsElevation: true,
    cacheableByPolicy: true,
    maxCacheTtlSeconds: 60 * 60 * 6,
  };

  private readonly forecastUrl: string;
  private readonly archiveUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: {
    forecastUrl?: string;
    archiveUrl?: string;
    apiKey?: string;
    timeoutMs?: number;
    maxRetries?: number;
    fetchImpl?: typeof fetch;
  } = {}) {
    this.forecastUrl =
      options.forecastUrl || "https://api.open-meteo.com/v1/forecast";
    this.archiveUrl =
      options.archiveUrl || "https://archive-api.open-meteo.com/v1/archive";
    this.apiKey = options.apiKey || "";
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.maxRetries = options.maxRetries ?? 1;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async fetchJson<T>(url: string): Promise<T> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < this.maxRetries) {
            await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
            continue;
          }
          throw new WeatherProviderError(
            `Open-Meteo returned HTTP ${response.status}.`,
            { status: response.status, retryable }
          );
        }
        return (await response.json()) as T;
      } catch (err) {
        if (err instanceof WeatherProviderError) {
          lastError = err;
          if (!err.retryable || attempt >= this.maxRetries) throw err;
        } else {
          lastError =
            err instanceof Error ? err : new Error("Weather request failed.");
          if (attempt >= this.maxRetries) {
            throw new WeatherProviderError(lastError.message, {
              status: 503,
              code: "WEATHER_NETWORK_ERROR",
              retryable: true,
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError ?? new WeatherProviderError("Weather request failed.");
  }

  async getForecastBatch(
    params: ForecastRequestParams
  ): Promise<ProviderForecastResult> {
    if (params.locations.length === 0) {
      return {
        observationsByLocationId: {},
        officialAlertsByLocationId: {},
        providerCallsUsed: 0,
      };
    }

    const url = new URL(this.forecastUrl);
    url.searchParams.set(
      "latitude",
      params.locations.map((l) => l.latitude.toFixed(4)).join(",")
    );
    url.searchParams.set(
      "longitude",
      params.locations.map((l) => l.longitude.toFixed(4)).join(",")
    );
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("start_date", params.startDate);
    url.searchParams.set("end_date", params.endDate);
    url.searchParams.set(
      "current",
      "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,rain,snowfall"
    );
    url.searchParams.set(
      "daily",
      "weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,rain_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset"
    );
    if (params.includeHourly !== false) {
      url.searchParams.set(
        "hourly",
        "temperature_2m,apparent_temperature,precipitation_probability,rain,snowfall,snow_depth,weather_code,wind_speed_10m,wind_gusts_10m,relative_humidity_2m,visibility"
      );
    }
    if (this.apiKey) {
      url.searchParams.set("apikey", this.apiKey);
    }

    const raw = await this.fetchJson<
      OpenMeteoForecastPayload | OpenMeteoForecastPayload[]
    >(url.toString());
    const payloadList = Array.isArray(raw) ? raw : [raw];
    const generatedAt = new Date().toISOString();
    const observationsByLocationId: Record<
      string,
      NormalizedWeatherObservation[]
    > = {};
    const officialAlertsByLocationId: Record<string, []> = {};

    params.locations.forEach((loc, idx) => {
      const payload = payloadList[idx] ?? payloadList[0];
      observationsByLocationId[loc.locationId] = payload
        ? this.normalizePayload(loc, payload, generatedAt)
        : [];
      officialAlertsByLocationId[loc.locationId] = [];
    });

    return {
      observationsByLocationId,
      officialAlertsByLocationId,
      providerCallsUsed: Math.max(1, params.locations.length),
    };
  }

  private normalizePayload(
    loc: ForecastRequestParams["locations"][number],
    payload: OpenMeteoForecastPayload,
    generatedAt: string
  ): NormalizedWeatherObservation[] {
    const dailyTimes = payload.daily?.time ?? [];
    const hourlyTimes = payload.hourly?.time ?? [];
    const todayStr = generatedAt.slice(0, 10);
    const timezone = payload.timezone || "UTC";

    const hourlyByDate = new Map<string, HourlyWeatherPoint[]>();
    for (let i = 0; i < hourlyTimes.length; i += 1) {
      const timeIso = hourlyTimes[i];
      const dateKey = timeIso.slice(0, 10);
      const codeInfo = mapWmoWeatherCode(payload.hourly?.weather_code?.[i]);
      const snowDepthMeters = payload.hourly?.snow_depth?.[i];
      const visMeters = payload.hourly?.visibility?.[i];

      const point: HourlyWeatherPoint = {
        timeIso,
        temperatureC: nullableNumber(payload.hourly?.temperature_2m?.[i]),
        apparentTemperatureC: nullableNumber(
          payload.hourly?.apparent_temperature?.[i]
        ),
        conditionCode: codeInfo.conditionCode,
        conditionLabel: codeInfo.conditionLabel,
        precipitationProbabilityPct: nullableNumber(
          payload.hourly?.precipitation_probability?.[i],
          0
        ),
        rainfallMm: nullableNumber(payload.hourly?.rain?.[i]),
        snowfallCm: nullableNumber(payload.hourly?.snowfall?.[i]),
        snowDepthCm:
          typeof snowDepthMeters === "number" && Number.isFinite(snowDepthMeters)
            ? nullableNumber(snowDepthMeters * 100)
            : null,
        windSpeedKmh: nullableNumber(payload.hourly?.wind_speed_10m?.[i]),
        windGustKmh: nullableNumber(payload.hourly?.wind_gusts_10m?.[i]),
        humidityPct: nullableNumber(payload.hourly?.relative_humidity_2m?.[i], 0),
        visibilityKm:
          typeof visMeters === "number" && Number.isFinite(visMeters)
            ? nullableNumber(visMeters / 1000)
            : null,
      };
      const arr = hourlyByDate.get(dateKey) ?? [];
      arr.push(point);
      hourlyByDate.set(dateKey, arr);
    }

    return dailyTimes.map((dateStr, idx) => {
      const codeInfo = mapWmoWeatherCode(payload.daily?.weather_code?.[idx]);
      const dayHourly = hourlyByDate.get(dateStr) ?? [];

      const validSnowDepths = dayHourly
        .map((h) => h.snowDepthCm)
        .filter((v): v is number => v !== null);
      const maxSnowDepthCm =
        validSnowDepths.length > 0 ? Math.max(...validSnowDepths) : null;

      const validHumidities = dayHourly
        .map((h) => h.humidityPct)
        .filter((v): v is number => v !== null);
      const avgHumidityPct =
        validHumidities.length > 0
          ? Math.round(
              validHumidities.reduce((s, v) => s + v, 0) / validHumidities.length
            )
          : dateStr === todayStr
            ? nullableNumber(payload.current?.relative_humidity_2m, 0)
            : null;

      const validVis = dayHourly
        .map((h) => h.visibilityKm)
        .filter((v): v is number => v !== null);
      const minVisKm = validVis.length > 0 ? Math.min(...validVis) : null;

      const currentTempC =
        dateStr === todayStr
          ? nullableNumber(payload.current?.temperature_2m)
          : null;

      return {
        locationId: loc.locationId,
        locationName: loc.locationName,
        latitude: nullableNumber(payload.latitude ?? loc.latitude, 4),
        longitude: nullableNumber(payload.longitude ?? loc.longitude, 4),
        elevationMeters: nullableNumber(payload.elevation, 0),
        timezone,
        forecastDate: dateStr,
        horizonKind: dateStr === todayStr ? "current" : "short_term_forecast",
        dataStatus: "available",
        currentTempC,
        tempMinC: nullableNumber(payload.daily?.temperature_2m_min?.[idx]),
        tempMaxC: nullableNumber(payload.daily?.temperature_2m_max?.[idx]),
        apparentTempMinC: nullableNumber(
          payload.daily?.apparent_temperature_min?.[idx]
        ),
        apparentTempMaxC: nullableNumber(
          payload.daily?.apparent_temperature_max?.[idx]
        ),
        conditionCode: codeInfo.conditionCode,
        conditionLabel: codeInfo.conditionLabel,
        precipitationProbabilityPct: nullableNumber(
          payload.daily?.precipitation_probability_max?.[idx],
          0
        ),
        rainfallMm: nullableNumber(payload.daily?.rain_sum?.[idx]),
        snowfallCm: nullableNumber(payload.daily?.snowfall_sum?.[idx]),
        // Open-Meteo does not emit a separate snowfall probability; keep null instead of inferring.
        snowfallProbabilityPct: null,
        snowDepthCm: maxSnowDepthCm,
        windSpeedKmh: nullableNumber(payload.daily?.wind_speed_10m_max?.[idx]),
        windGustKmh: nullableNumber(payload.daily?.wind_gusts_10m_max?.[idx]),
        humidityPct: avgHumidityPct,
        visibilityKm: minVisKm,
        sunriseIso: payload.daily?.sunrise?.[idx] ?? null,
        sunsetIso: payload.daily?.sunset?.[idx] ?? null,
        hourly: dayHourly,
        providerSource: this.policy.providerName,
        attributionText: this.policy.attributionText,
        attributionUrl: this.policy.attributionUrl,
        forecastGeneratedAt: generatedAt,
        lastUpdatedAt: generatedAt,
        units: STANDARD_WEATHER_UNITS,
      };
    });
  }

  async getHistoricalClimate(
    params: HistoricalClimateParams
  ): Promise<HistoricalClimatePeriod> {
    const month = Math.max(1, Math.min(12, Math.round(params.month)));
    const monthIdx = month - 1;
    const monthLabel = MONTH_NAMES[monthIdx];
    const nowYear = new Date().getUTCFullYear();
    const endYear = nowYear - 1;
    const startYear = endYear - 4;
    const monthStr = String(month).padStart(2, "0");
    const lastDay = new Date(Date.UTC(endYear, month, 0)).getUTCDate();

    const url = new URL(this.archiveUrl);
    url.searchParams.set("latitude", params.location.latitude.toFixed(4));
    url.searchParams.set("longitude", params.location.longitude.toFixed(4));
    url.searchParams.set("start_date", `${startYear}-${monthStr}-01`);
    url.searchParams.set(
      "end_date",
      `${endYear}-${monthStr}-${String(lastDay).padStart(2, "0")}`
    );
    url.searchParams.set(
      "daily",
      "temperature_2m_max,temperature_2m_min,rain_sum,snowfall_sum"
    );
    url.searchParams.set("timezone", "auto");
    if (this.apiKey) {
      url.searchParams.set("apikey", this.apiKey);
    }

    const raw = await this.fetchJson<OpenMeteoArchivePayload>(url.toString());
    const times = raw.daily?.time ?? [];
    const targetMonthPrefix = `-${monthStr}-`;

    const mins: number[] = [];
    const maxs: number[] = [];
    const rainsByYear = new Map<string, number>();
    const snowsByYear = new Map<string, number>();
    let rainyDays = 0;
    const distinctYears = new Set<string>();

    for (let i = 0; i < times.length; i += 1) {
      const dStr = times[i];
      if (!dStr.includes(targetMonthPrefix)) continue;
      const yr = dStr.slice(0, 4);
      distinctYears.add(yr);
      const tMin = raw.daily?.temperature_2m_min?.[i];
      const tMax = raw.daily?.temperature_2m_max?.[i];
      const rain = raw.daily?.rain_sum?.[i];
      const snow = raw.daily?.snowfall_sum?.[i];
      if (typeof tMin === "number" && Number.isFinite(tMin)) mins.push(tMin);
      if (typeof tMax === "number" && Number.isFinite(tMax)) maxs.push(tMax);
      if (typeof rain === "number" && Number.isFinite(rain)) {
        rainsByYear.set(yr, (rainsByYear.get(yr) ?? 0) + rain);
        if (rain >= 2) rainyDays += 1;
      }
      if (typeof snow === "number" && Number.isFinite(snow)) {
        snowsByYear.set(yr, (snowsByYear.get(yr) ?? 0) + snow);
      }
    }

    const yearsCount = Math.max(1, distinctYears.size);
    const meanTempMinC =
      mins.length > 0
        ? nullableNumber(mins.reduce((a, b) => a + b, 0) / mins.length)
        : null;
    const meanTempMaxC =
      maxs.length > 0
        ? nullableNumber(maxs.reduce((a, b) => a + b, 0) / maxs.length)
        : null;

    const totalRain = Array.from(rainsByYear.values()).reduce((a, b) => a + b, 0);
    const avgMonthlyRainfallMm =
      rainsByYear.size > 0 ? nullableNumber(totalRain / yearsCount, 0) : null;

    const totalSnow = Array.from(snowsByYear.values()).reduce((a, b) => a + b, 0);
    const avgSnowfallCm =
      snowsByYear.size > 0 ? nullableNumber(totalSnow / yearsCount, 1) : null;

    const avgRainyDays =
      rainsByYear.size > 0 ? Math.round(rainyDays / yearsCount) : null;

    const considerations: string[] = [
      `Historical climate guidance only (${startYear}–${endYear} ${monthLabel} baseline), not a date-specific future weather forecast.`,
    ];
    if (avgMonthlyRainfallMm !== null && avgMonthlyRainfallMm >= 120) {
      considerations.push(
        `Typically wet season (~${avgMonthlyRainfallMm} mm avg monthly rain); plan waterproof gear and flexible indoor backups.`
      );
    }
    if (avgSnowfallCm !== null && avgSnowfallCm >= 5) {
      considerations.push(
        `Historical snowfall observed in ${monthLabel} (~${avgSnowfallCm} cm avg monthly snowfall); winter traction and pass checks advised.`
      );
    }
    if (meanTempMaxC !== null && meanTempMaxC >= 35) {
      considerations.push(
        `Warm daytime highs typical (~${meanTempMaxC}°C); schedule outdoor walks early morning or evening.`
      );
    }
    if (meanTempMinC !== null && meanTempMinC <= 4) {
      considerations.push(
        `Chilly overnight lows (~${meanTempMinC}°C); pack insulated thermal layers.`
      );
    }

    const snowfallPatternNote =
      avgSnowfallCm !== null && avgSnowfallCm > 0.5
        ? `Historical ${monthLabel} snowfall averages ~${avgSnowfallCm} cm across recent years (snow accumulation varies by elevation and storm systems).`
        : "Minimal or no significant snowfall recorded in recent baseline years for this coordinate grid.";

    return {
      locationName: params.location.locationName,
      latitude: nullableNumber(raw.latitude ?? params.location.latitude, 4),
      longitude: nullableNumber(raw.longitude ?? params.location.longitude, 4),
      elevationMeters: nullableNumber(raw.elevation, 0),
      month,
      monthLabel,
      referencePeriodLabel: `${startYear}–${endYear} ERA5 Reanalysis`,
      meanTempMinC,
      meanTempMaxC,
      avgMonthlyRainfallMm,
      avgSnowfallCm,
      avgSnowDepthCm: null,
      rainyDaysEstimate: avgRainyDays,
      snowfallPatternNote,
      travelConsiderations: considerations,
      providerSource: this.policy.providerName,
      attributionText: "Historical climate by Open-Meteo Archive / ERA5 (CC BY 4.0)",
      isHistoricalGuidance: true,
      lastUpdatedAt: new Date().toISOString(),
    };
  }
}

