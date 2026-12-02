import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { OpenMeteoWeatherProvider } from "../src/providers/weather/openMeteoProvider.js";
import {
  STANDARD_WEATHER_UNITS,
  type WeatherProvider,
} from "../src/providers/weather/weatherProvider.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import { WeatherImpactService } from "../src/services/weatherImpactService.js";
import type { PushMessagePayload } from "../src/services/weatherMonitoringService.js";
import type {
  AssistantMessageDTO,
  HistoricalClimatePeriod,
  ItineraryModificationProposalDTO,
  OfflineTripPackageDTO,
  TravelWeatherAlertDTO,
  TripWeatherSnapshotDTO,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

function isoDatePlusDays(daysFromNow: number): string {
  const dt = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

function buildMockOpenMeteoFetch(options?: {
  includeNullFields?: boolean;
  heavyRain?: boolean;
}) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const urlStr = typeof input === "string" ? input : input.toString();
    calls.push(urlStr);

    if (urlStr.includes("archive-api.open-meteo.com")) {
      return new Response(
        JSON.stringify({
          elevation: 2050,
          daily: {
            time: ["2023-07-01", "2023-07-02", "2023-07-03", "2023-07-04"],
            temperature_2m_min: [11.5, 12.0, 10.5, 11.0],
            temperature_2m_max: [23.5, 24.0, 22.5, 23.0],
            rain_sum: [14.0, 0.2, 8.5, 19.0],
            snowfall_sum: [0, 0, 0, 0],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const u = new URL(urlStr);
    const lats = (u.searchParams.get("latitude") || "32.2432").split(",");
    const startDate = u.searchParams.get("start_date") || isoDatePlusDays(1);
    const endDate = u.searchParams.get("end_date") || isoDatePlusDays(3);

    const dayDates: string[] = [];
    const cur = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    while (cur <= end && dayDates.length < 10) {
      dayDates.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    const payloads = lats.map((_, locIdx) => ({
      latitude: 32.24 + locIdx * 0.05,
      longitude: 77.18 + locIdx * 0.05,
      elevation: 2050 + locIdx * 400,
      timezone: "Asia/Kolkata",
      current: {
        time: `${dayDates[0]}T09:00`,
        temperature_2m: locIdx === 0 ? 4.2 : 1.0,
        apparent_temperature: 1.5,
        relative_humidity_2m: 78,
        weather_code: options?.heavyRain ? 95 : 73,
        wind_speed_10m: options?.includeNullFields ? null : 24,
        wind_gusts_10m: 58,
        rain: options?.includeNullFields ? null : 18.5,
        snowfall: 3.5,
      },
      daily: {
        time: dayDates,
        weather_code: dayDates.map(() => (options?.heavyRain ? 95 : 73)),
        temperature_2m_max: dayDates.map(() => (options?.heavyRain ? 18 : 6)),
        temperature_2m_min: dayDates.map(() => (options?.heavyRain ? 10 : -3)),
        apparent_temperature_max: dayDates.map(() => 5),
        apparent_temperature_min: dayDates.map(() => -6),
        rain_sum: dayDates.map(() =>
          options?.includeNullFields ? null : options?.heavyRain ? 42 : 4
        ),
        snowfall_sum: dayDates.map(() => (options?.heavyRain ? 0 : 3.5)),
        precipitation_probability_max: dayDates.map(() =>
          options?.includeNullFields ? null : 88
        ),
        wind_speed_10m_max: dayDates.map(() =>
          options?.includeNullFields ? null : 46
        ),
        wind_gusts_10m_max: dayDates.map(() => 64),
        sunrise: dayDates.map((d) => `${d}T06:55`),
        sunset: dayDates.map((d) => `${d}T17:20`),
      },
      hourly: {
        time: dayDates.flatMap((d) => [`${d}T09:00`, `${d}T15:00`]),
        temperature_2m: dayDates.flatMap(() => [2.5, 4.0]),
        apparent_temperature: dayDates.flatMap(() => [-1.0, 1.0]),
        precipitation_probability: dayDates.flatMap(() => [70, 85]),
        rain: dayDates.flatMap(() =>
          options?.includeNullFields ? [null, null] : [6.2, 8.4]
        ),
        snowfall: dayDates.flatMap(() => [1.5, 2.0]),
        snow_depth: dayDates.flatMap(() => [0.18, 0.21]),
        weather_code: dayDates.flatMap(() => [73, 75]),
        wind_speed_10m: dayDates.flatMap(() => [22, 30]),
        wind_gusts_10m: dayDates.flatMap(() => [45, 58]),
        relative_humidity_2m: dayDates.flatMap(() => [82, 86]),
        visibility: dayDates.flatMap(() => [4000, 3500]),
      },
    }));

    return new Response(
      JSON.stringify(lats.length === 1 ? payloads[0] : payloads),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  return { fetchImpl, calls };
}

test("OpenMeteoWeatherProvider preserves null metrics, batches locations, converts snow depth m->cm without inferring snowfall prob", async () => {
  const { fetchImpl, calls } = buildMockOpenMeteoFetch({
    includeNullFields: true,
  });
  const provider = new OpenMeteoWeatherProvider({ fetchImpl });

  const startDate = isoDatePlusDays(1);
  const endDate = isoDatePlusDays(2);
  const res = await provider.getForecastBatch({
    locations: [
      {
        locationId: "loc-1",
        locationName: "Manali",
        latitude: 32.2432,
        longitude: 77.1892,
      },
      {
        locationId: "loc-2",
        locationName: "Solang Valley",
        latitude: 32.3161,
        longitude: 77.158,
      },
    ],
    startDate,
    endDate,
  });

  assert.equal(calls.length, 1, "Both coordinates must be batched in a single HTTP request");
  const obs1 = res.observationsByLocationId["loc-1"]?.[0];
  assert.ok(obs1);
  assert.equal(obs1.rainfallMm, null, "Null rainfall must remain null and never convert to 0");
  assert.equal(obs1.precipitationProbabilityPct, null);
  assert.equal(obs1.windSpeedKmh, null);
  assert.equal(
    obs1.snowfallProbabilityPct,
    null,
    "Open-Meteo does not report separate snowfall probability"
  );
  assert.equal(obs1.snowfallCm, 3.5);
  assert.equal(obs1.snowDepthCm, 21);
  assert.equal(obs1.elevationMeters, 2050);
  assert.match(obs1.attributionText, /Open-Meteo\.com/);
});

test("WeatherImpactService scores outdoor disruptions deterministically and keeps missing data transparent", () => {
  const baseObs = {
    locationId: "loc-manali",
    locationName: "Manali",
    latitude: 32.24,
    longitude: 77.19,
    elevationMeters: 2050,
    timezone: "Asia/Kolkata",
    forecastDate: isoDatePlusDays(2),
    horizonKind: "short_term_forecast" as const,
    dataStatus: "available" as const,
    currentTempC: 1,
    tempMinC: -2,
    tempMaxC: 6,
    apparentTempMinC: -5,
    apparentTempMaxC: 3,
    conditionCode: "snow" as const,
    conditionLabel: "Snow",
    precipitationProbabilityPct: 85,
    rainfallMm: 22,
    snowfallCm: 6,
    snowfallProbabilityPct: null,
    snowDepthCm: 15,
    windSpeedKmh: 48,
    windGustKmh: 62,
    humidityPct: 88,
    visibilityKm: 3.5,
    sunriseIso: null,
    sunsetIso: null,
    hourly: [],
    providerSource: "open-meteo",
    attributionText: "Weather data by Open-Meteo.com (CC BY 4.0)",
    attributionUrl: "https://open-meteo.com/",
    forecastGeneratedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    units: STANDARD_WEATHER_UNITS,
  };

  const trek = WeatherImpactService.assessActivityImpact({
    activity: {
      id: "act-trek",
      name: "Solang Ridge Trek",
      description: "High trail hike",
      category: "Trekking",
      location: "Solang Valley",
      estimatedDurationMinutes: 180,
      isMandatory: false,
      verificationStatus: "curated_partial",
    },
    observation: baseObs,
    officialAlerts: [],
  });

  const museum = WeatherImpactService.assessActivityImpact({
    activity: {
      id: "act-museum",
      name: "Himalayan Culture Museum",
      description: "Indoor museum exhibition",
      category: "Museum",
      location: "Manali",
      estimatedDurationMinutes: 90,
      isMandatory: false,
      verificationStatus: "curated_partial",
    },
    observation: baseObs,
    officialAlerts: [],
  });

  const drive = WeatherImpactService.assessActivityImpact({
    activity: {
      id: "act-drive",
      name: "Atal Tunnel Mountain Drive",
      description: "Scenic mountain pass road drive",
      category: "Sightseeing",
      location: "Rohtang Pass",
      estimatedDurationMinutes: 120,
      isMandatory: false,
      verificationStatus: "curated_partial",
    },
    observation: baseObs,
    officialAlerts: [],
  });

  assert.equal(trek.impactLevel, "significant_disruption");
  assert.equal(museum.impactLevel, "no_concern");
  assert.equal(drive.impactLevel, "significant_disruption");
  assert.match(drive.officialAdvisoryNotice, /automated weather assessment only/i);

  const missing = WeatherImpactService.assessActivityImpact({
    activity: {
      id: "act-boat",
      name: "Kayak Tour",
      description: "Lake kayaking",
      category: "Water Sports",
      location: "Manali",
      estimatedDurationMinutes: 90,
      isMandatory: false,
      verificationStatus: "curated_partial",
    },
    observation: null,
    officialAlerts: [],
  });
  assert.equal(missing.impactLevel, "insufficient_data");
});

test("Component 12 end-to-end: short-term forecast, >16d climate fallback, packing suggestions, offline package, assistant context, and monitoring alerts", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "weather-test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    WEATHER_DAILY_REFRESH_LIMIT: "2",
  });

  const { fetchImpl } = buildMockOpenMeteoFetch({ heavyRain: true });
  const weatherProvider = new OpenMeteoWeatherProvider({ fetchImpl });

  const sentPushes: PushMessagePayload[][] = [];
  let pushCallCount = 0;
  const pushSender = async (messages: PushMessagePayload[]) => {
    pushCallCount += 1;
    sentPushes.push(messages);
    return {
      invalidTokens:
        pushCallCount === 1 && messages[0] ? [messages[0].to] : [],
    };
  };

  let lastAssistantPrompt = "";
  const sampleReq = makeSampleRequest({
    dates: {
      dateMode: "fixed",
      startDate: isoDatePlusDays(1),
      endDate: isoDatePlusDays(2),
      flexibleDays: 2,
      preferredMonth: null,
      computedDays: 2,
    },
  });

  const aiProvider: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>(params: {
      prompt: string;
      systemInstruction: string;
    }) {
      if (params.systemInstruction.includes("Intent Classifier")) {
        return {
          data: {
            intent: "day_modification",
            confidence: 0.94,
            needsClarification: false,
            clarificationQuestions: [],
            affectedDays: [1],
            targetActivityId: null,
            explicitConfirmationForCompleted: false,
          } as T,
          usage: {
            inputTokens: 40,
            outputTokens: 30,
            latencyMs: 10,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (!params.prompt.includes("Generate a practical, structured")) {
        lastAssistantPrompt = params.prompt;
        return {
          data: {
            summary: "Add indoor museum option for Day 1 rain.",
            assistantReply:
              "I prepared an indoor museum backup for Day 1 while keeping pacing balanced.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "add_activity",
                dayNumber: 1,
                newActivity: {
                  name: "Indoor Folk Art Museum",
                  description: "Sheltered cultural museum visit",
                  category: "Museum",
                  location: "Manali",
                  schedule: {
                    period: "evening",
                    startTime: "18:30",
                    endTime: "19:30",
                  },
                  estimatedDurationMinutes: 60,
                  estimatedCost: {
                    amount: 350,
                    currency: "INR",
                    scope: "per-person",
                  },
                  isMandatory: false,
                },
                reason: "Sheltered museum swap for Day 1 rain",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: ["Keep afternoon cafe flexible if rain continues"],
          } as T,
          usage: {
            inputTokens: 100,
            outputTokens: 140,
            latencyMs: 15,
            model: "gemini-2.5-flash",
          },
        };
      }

      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 120,
          outputTokens: 320,
          latencyMs: 25,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker, weatherMonitoringService } = createApp({
    repository,
    aiProvider,
    weatherProvider,
    pushSender,
    env,
    autoProcessJobs: false,
  });

  const ownerRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "weather-owner@roamai.com" },
  });
  const intruderRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "intruder@roamai.com" },
  });
  const ownerToken = ownerRes.json.data.token;
  const intruderToken = intruderRes.json.data.token;

  const createRes = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: sampleReq,
  });
  assert.equal(createRes.status, 202);
  await worker.processNextJob();
  const jobRes = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${createRes.json.data.jobId}`,
    token: ownerToken,
  });
  const nearTripId = jobRes.json.data.itineraryId;

  // 1. Short-term forecast endpoint & packing suggestions
  const weatherRes = await invokeExpressApp<{ data: TripWeatherSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${nearTripId}/weather`,
      token: ownerToken,
    }
  );
  assert.equal(weatherRes.status, 200);
  assert.equal(weatherRes.json.data.days[0].horizonKind, "short_term_forecast");
  assert.ok(weatherRes.json.data.packingSuggestions.length > 0);
  assert.ok(
    weatherRes.json.data.packingSuggestions.some((s) => s.trigger === "rain"),
    "Heavy rain must suggest waterproof gear"
  );

  // Ownership check on weather route
  const intruderWeather = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${nearTripId}/weather`,
    token: intruderToken,
  });
  assert.equal(intruderWeather.status, 403);

  // 2. Offline package embeds weatherSnapshot when cacheableByPolicy is true
  const offlineRes = await invokeExpressApp<{ data: OfflineTripPackageDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${nearTripId}/offline-package`,
      token: ownerToken,
    }
  );
  assert.equal(offlineRes.status, 200);
  assert.ok(offlineRes.json.data.weatherSnapshot);
  assert.equal(
    offlineRes.json.data.weatherSnapshot?.days[0].horizonKind,
    "short_term_forecast"
  );

  // 3. Far-future trip (>16d) uses historical climate fallback
  const farReq = makeSampleRequest({
    requestId: "req-far-1",
    dates: {
      dateMode: "fixed",
      startDate: isoDatePlusDays(45),
      endDate: isoDatePlusDays(46),
      flexibleDays: 2,
      preferredMonth: null,
      computedDays: 2,
    },
  });
  const farJobCreate = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: farReq,
  });
  await worker.processNextJob();
  const farJob = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${farJobCreate.json.data.jobId}`,
    token: ownerToken,
  });
  const farWeatherRes = await invokeExpressApp<{ data: TripWeatherSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${farJob.json.data.itineraryId}/weather`,
      token: ownerToken,
    }
  );
  assert.equal(farWeatherRes.status, 200);
  assert.equal(farWeatherRes.json.data.days[0].horizonKind, "historical_climate");
  assert.ok(farWeatherRes.json.data.horizonCoverageSummary.historicalDaysCount >= 1);

  // 4. Assistant injects cached weather summary cleanly
  const assistRes = await invokeExpressApp<{
    data: {
      assistantMessage: AssistantMessageDTO;
      proposal?: ItineraryModificationProposalDTO | null;
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${nearTripId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "Day 1 looks rainy, suggest an indoor alternative.",
      context: { entrySource: "day", selectedDayNumber: 1 },
    },
  });
  assert.equal(
    assistRes.status,
    201,
    `Expected 201 from assistant, got ${assistRes.status}: ${JSON.stringify(assistRes.json)}`
  );
  assert.match(lastAssistantPrompt, /Forecast/i);
  assert.ok(assistRes.json.data.proposal);

  // 5. Register push tokens + preferences + run WeatherMonitoringService sweep
  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/notifications/tokens",
    token: ownerToken,
    body: { token: "ExponentPushToken[bad-device-1]", platform: "android" },
  });
  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/alerts/preferences",
    token: ownerToken,
    body: {
      pushEnabled: true,
      heavyPrecipitation: true,
      quietHoursStart: null,
      quietHoursEnd: null,
    },
  });

  const nearRec = await repository.getItineraryById(nearTripId);
  assert.ok(nearRec);
  await repository.saveTripWeatherSnapshot({
    userId: nearRec.userId,
    itineraryId: nearTripId,
    itineraryVersion: nearRec.itineraryVersion,
    snapshot: weatherRes.json.data,
    nextRefreshDueAt: new Date(Date.now() - 10_000),
    expiresAt: new Date(Date.now() + 60_000),
  });

  const sweep1 = await weatherMonitoringService.runMonitoringSweep();
  assert.ok(sweep1.refreshedTrips >= 1);
  assert.ok(sweep1.alertsEmitted >= 1);
  assert.ok(sentPushes.length >= 1);
  assert.ok(!sentPushes[0][0].body.includes("INR"));
  assert.ok(!sentPushes[0][0].body.includes("API_KEY"));

  const remainingTokens = await repository.listValidDevicePushTokens(nearRec.userId);
  assert.equal(
    remainingTokens.length,
    0,
    "Invalid DeviceNotRegistered token must be removed after push failure"
  );

  // Deduplication check: immediate second sweep emits 0 duplicate alerts
  await repository.saveTripWeatherSnapshot({
    userId: nearRec.userId,
    itineraryId: nearTripId,
    itineraryVersion: nearRec.itineraryVersion,
    snapshot: weatherRes.json.data,
    nextRefreshDueAt: new Date(Date.now() - 10_000),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const sweep2 = await weatherMonitoringService.runMonitoringSweep();
  assert.equal(sweep2.alertsEmitted, 0, "Alert dedupKey must suppress duplicates");

  const alertsListRes = await invokeExpressApp<{ data: TravelWeatherAlertDTO[] }>(
    app,
    { method: "GET", path: `/api/alerts?tripId=${nearTripId}`, token: ownerToken }
  );
  assert.equal(alertsListRes.status, 200);
  assert.ok(alertsListRes.json.data.length >= 1);
  const firstAlertId = alertsListRes.json.data[0].alertId;
  const markReadRes = await invokeExpressApp<{ data: TravelWeatherAlertDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/alerts/${firstAlertId}/read`,
      token: ownerToken,
    }
  );
  assert.equal(markReadRes.status, 200);
  assert.equal(markReadRes.json.data.isRead, true);

  // 6. Completed/Archived trips are skipped by monitoring worker
  await repository.updateTripLifecycleState({
    userId: nearRec.userId,
    itineraryId: nearTripId,
    patch: { lifecycleStatus: "completed" },
  });
  await repository.updateTripLifecycleState({
    userId: nearRec.userId,
    itineraryId: farJob.json.data.itineraryId,
    patch: { isArchived: true },
  });
  await repository.saveTripWeatherSnapshot({
    userId: nearRec.userId,
    itineraryId: nearTripId,
    itineraryVersion: nearRec.itineraryVersion,
    snapshot: weatherRes.json.data,
    nextRefreshDueAt: new Date(Date.now() - 10_000),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const sweepAfterArchive = await weatherMonitoringService.runMonitoringSweep();
  assert.equal(
    sweepAfterArchive.refreshedTrips,
    0,
    "Completed and archived trips must not consume weather monitoring quota"
  );

  // 7. Manual refresh daily quota limit (limit = 2)
  const r1 = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${nearTripId}/weather/refresh`,
    token: ownerToken,
  });
  const r2 = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${nearTripId}/weather/refresh`,
    token: ownerToken,
  });
  const r3 = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${nearTripId}/weather/refresh`,
    token: ownerToken,
  });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
});

test("Non-cacheable weather provider policy excludes weatherSnapshot from offline package", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "non-cacheable-secret",
  });

  const nonCacheProvider: WeatherProvider = {
    policy: {
      providerName: "restricted-test-provider",
      attributionText: "Restricted Provider",
      attributionUrl: null,
      attributionRequired: true,
      forecastHorizonDays: 7,
      supportsHistoricalClimate: false,
      supportsOfficialAlerts: false,
      supportsSnowDepth: false,
      supportsSnowfallProbability: false,
      supportsElevation: false,
      cacheableByPolicy: false,
      maxCacheTtlSeconds: 0,
    },
    async getForecastBatch() {
      return {
        observationsByLocationId: {},
        officialAlertsByLocationId: {},
        providerCallsUsed: 1,
      };
    },
    async getHistoricalClimate(): Promise<HistoricalClimatePeriod> {
      return {
        locationName: "Manali",
        latitude: 32.24,
        longitude: 77.18,
        elevationMeters: null,
        month: 7,
        monthLabel: "July",
        referencePeriodLabel: "Unavailable",
        meanTempMinC: null,
        meanTempMaxC: null,
        avgMonthlyRainfallMm: null,
        avgSnowfallCm: null,
        avgSnowDepthCm: null,
        rainyDaysEstimate: null,
        snowfallPatternNote: "Historical climate data unavailable for this provider.",
        travelConsiderations: [],
        providerSource: "restricted-test-provider",
        attributionText: "Restricted Provider",
        isHistoricalGuidance: true,
        lastUpdatedAt: new Date().toISOString(),
      };
    },
  };

  const sampleReq = makeSampleRequest();
  const aiProvider: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 10,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker } = createApp({
    repository,
    aiProvider,
    weatherProvider: nonCacheProvider,
    env,
    autoProcessJobs: false,
  });

  const authRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "policy-test@roamai.com" },
  });
  const token = authRes.json.data.token;

  const jobCreate = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: sampleReq,
  });
  await worker.processNextJob();
  const job = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${jobCreate.json.data.jobId}`,
    token,
  });

  await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${job.json.data.itineraryId}/weather`,
    token,
  });
  const pkgRes = await invokeExpressApp<{ data: OfflineTripPackageDTO }>(app, {
    method: "GET",
    path: `/api/itineraries/${job.json.data.itineraryId}/offline-package`,
    token,
  });
  assert.equal(pkgRes.status, 200);
  assert.equal(
    pkgRes.json.data.weatherSnapshot ?? null,
    null,
    "Non-cacheable provider data must never persist in offline packages"
  );
});
