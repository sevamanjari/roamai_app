import { CURATED_INDIAN_DESTINATIONS } from "../data/curatedDestinations.js";
import { HttpError } from "../middleware/errorHandler.js";
import {
  quantizeCoord,
  type WeatherLocationInput,
  type WeatherProvider,
} from "../providers/weather/weatherProvider.js";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import type {
  DayWeatherBundleDTO,
  ForecastHorizonKind,
  HistoricalClimatePeriod,
  LocationDayWeatherEntry,
  NormalizedWeatherObservation,
  OfficialWeatherAlert,
  TripWeatherSnapshotDTO,
} from "../types/shared.js";
import type { GeoVerificationService } from "./geoVerificationService.js";
import { getUtcDateKey } from "./usageLimitService.js";
import {
  summarizeDayOverallImpact,
  WeatherImpactService,
} from "./weatherImpactService.js";

const MONTH_NAME_TO_NUM: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function addDaysIso(isoDate: string, offsetDays: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function diffCalendarDays(targetIso: string, baseIso: string): number {
  const t = Date.parse(`${targetIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${baseIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((t - b) / (24 * 60 * 60 * 1000));
}

function parsePreferredMonth(raw?: string | null): number {
  if (!raw) return new Date().getUTCMonth() + 1;
  const cleaned = raw.trim().toLowerCase();
  if (MONTH_NAME_TO_NUM[cleaned]) return MONTH_NAME_TO_NUM[cleaned];
  for (const [key, num] of Object.entries(MONTH_NAME_TO_NUM)) {
    if (cleaned.includes(key)) return num;
  }
  return new Date().getUTCMonth() + 1;
}

export class WeatherService {
  private readonly provider: WeatherProvider;
  private readonly repository: PlannerRepository;
  private readonly geoVerificationService?: GeoVerificationService;
  private readonly forecastCacheTtlMs: number;
  private readonly climateCacheTtlMs: number;
  private readonly dailyRefreshLimit: number;

  constructor(options: {
    provider: WeatherProvider;
    repository: PlannerRepository;
    geoVerificationService?: GeoVerificationService;
    cacheTtlMinutes?: number;
    historicalCacheTtlHours?: number;
    dailyRefreshLimit?: number;
  }) {
    this.provider = options.provider;
    this.repository = options.repository;
    this.geoVerificationService = options.geoVerificationService;
    this.forecastCacheTtlMs = (options.cacheTtlMinutes ?? 180) * 60 * 1000;
    this.climateCacheTtlMs = (options.historicalCacheTtlHours ?? 168) * 60 * 60 * 1000;
    this.dailyRefreshLimit = options.dailyRefreshLimit ?? 40;
  }

  private forecastCacheKey(
    lat: number,
    lon: number,
    startDate: string,
    endDate: string
  ): string {
    return `wf:${this.provider.policy.providerName}:${quantizeCoord(lat, 2)}:${quantizeCoord(lon, 2)}:${startDate}:${endDate}`;
  }

  private climateCacheKey(lat: number, lon: number, month: number): string {
    return `wc:${this.provider.policy.providerName}:${quantizeCoord(lat, 2)}:${quantizeCoord(lon, 2)}:m${month}`;
  }

  async getCurrentWeather(params: {
    latitude: number;
    longitude: number;
    locationName?: string;
  }): Promise<{
    observation: NormalizedWeatherObservation | null;
    officialAlerts: OfficialWeatherAlert[];
  }> {
    const today = new Date().toISOString().slice(0, 10);
    const res = await this.getForecastForLocation({
      latitude: params.latitude,
      longitude: params.longitude,
      locationName: params.locationName || "Selected Location",
      startDate: today,
      endDate: today,
    });
    return {
      observation: res.observations[0] ?? null,
      officialAlerts: res.officialAlerts,
    };
  }

  async getForecastForLocation(params: {
    locationId?: string;
    locationName: string;
    latitude: number;
    longitude: number;
    startDate: string;
    endDate: string;
  }): Promise<{
    observations: NormalizedWeatherObservation[];
    officialAlerts: OfficialWeatherAlert[];
    cacheHit: boolean;
  }> {
    const today = new Date().toISOString().slice(0, 10);
    const maxHorizonDate = addDaysIso(
      today,
      this.provider.policy.forecastHorizonDays - 1
    );
    const clampedStart = params.startDate < today ? today : params.startDate;
    const clampedEnd =
      params.endDate > maxHorizonDate ? maxHorizonDate : params.endDate;

    if (clampedEnd < clampedStart) {
      return { observations: [], officialAlerts: [], cacheHit: true };
    }

    const locId =
      params.locationId ||
      `coord:${quantizeCoord(params.latitude, 2)},${quantizeCoord(params.longitude, 2)}`;
    const cKey = this.forecastCacheKey(
      params.latitude,
      params.longitude,
      clampedStart,
      clampedEnd
    );

    if (this.provider.policy.cacheableByPolicy) {
      const cached = await this.repository.getWeatherCache<{
        observations: NormalizedWeatherObservation[];
        officialAlerts: OfficialWeatherAlert[];
      }>(cKey);
      if (cached) {
        return {
          observations: cached.observations.map((o) => ({
            ...o,
            locationName: params.locationName,
          })),
          officialAlerts: cached.officialAlerts,
          cacheHit: true,
        };
      }
    }

    const result = await this.provider.getForecastBatch({
      locations: [
        {
          locationId: locId,
          locationName: params.locationName,
          latitude: params.latitude,
          longitude: params.longitude,
        },
      ],
      startDate: clampedStart,
      endDate: clampedEnd,
      includeHourly: true,
    });

    const observations = result.observationsByLocationId[locId] ?? [];
    const officialAlerts = result.officialAlertsByLocationId[locId] ?? [];

    if (this.provider.policy.cacheableByPolicy && observations.length > 0) {
      const ttlMs = Math.min(
        this.forecastCacheTtlMs,
        this.provider.policy.maxCacheTtlSeconds * 1000
      );
      await this.repository.setWeatherCache({
        cacheKey: cKey,
        kind: "forecast",
        provider: this.provider.policy.providerName,
        payload: { observations, officialAlerts },
        ttlMs,
      });
    }

    return { observations, officialAlerts, cacheHit: false };
  }

  async getHistoricalClimate(params: {
    latitude: number;
    longitude: number;
    month: number;
    locationName?: string;
  }): Promise<HistoricalClimatePeriod> {
    const key = this.climateCacheKey(
      params.latitude,
      params.longitude,
      params.month
    );
    if (this.provider.policy.cacheableByPolicy) {
      const cached =
        await this.repository.getWeatherCache<HistoricalClimatePeriod>(key);
      if (cached) {
        return {
          ...cached,
          locationName: params.locationName || cached.locationName,
        };
      }
    }

    const climate = await this.provider.getHistoricalClimate({
      location: {
        locationId: `coord:${quantizeCoord(params.latitude, 2)},${quantizeCoord(params.longitude, 2)}`,
        locationName: params.locationName || "Destination",
        latitude: params.latitude,
        longitude: params.longitude,
      },
      month: params.month,
    });

    if (this.provider.policy.cacheableByPolicy) {
      await this.repository.setWeatherCache({
        cacheKey: key,
        kind: "climate",
        provider: this.provider.policy.providerName,
        payload: climate,
        ttlMs: this.climateCacheTtlMs,
      });
    }

    return climate;
  }

  async resolveCoordinatesForName(
    userId: string,
    rawName: string,
    routeWaypoints?: {
      displayName: string;
      latitude: number | null;
      longitude: number | null;
    }[]
  ): Promise<{ latitude: number; longitude: number; resolvedName: string } | null> {
    const cleaned = rawName.trim();
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();

    // 1. Existing itinerary route verified waypoints
    if (routeWaypoints) {
      const wpMatch = routeWaypoints.find(
        (w) =>
          w.latitude !== null &&
          w.longitude !== null &&
          (w.displayName.toLowerCase() === lower ||
            w.displayName.toLowerCase().includes(lower) ||
            lower.includes(w.displayName.split(",")[0].trim().toLowerCase()))
      );
      if (
        wpMatch &&
        wpMatch.latitude !== null &&
        wpMatch.longitude !== null
      ) {
        return {
          latitude: wpMatch.latitude,
          longitude: wpMatch.longitude,
          resolvedName: cleaned,
        };
      }
    }

    // 2. Curated destination catalogue
    const curated = CURATED_INDIAN_DESTINATIONS.find(
      (d) =>
        d.name.toLowerCase() === lower ||
        lower.includes(d.name.toLowerCase()) ||
        d.cities.some((c) => c.toLowerCase() === lower)
    );
    if (curated) {
      return {
        latitude: curated.coordinates.latitude,
        longitude: curated.coordinates.longitude,
        resolvedName: cleaned,
      };
    }

    // 3. Verified geocoding service (returns null if unresolvable; never substitutes unrelated city)
    if (this.geoVerificationService) {
      try {
        const resolved = await this.geoVerificationService.verifyLocation({
          userId,
          name: cleaned,
          category: "destination",
        });
        if (
          resolved &&
          resolved.latitude !== null &&
          resolved.longitude !== null
        ) {
          return {
            latitude: resolved.latitude,
            longitude: resolved.longitude,
            resolvedName: cleaned,
          };
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  async getOrRefreshTripWeather(input: {
    userId: string;
    record: StoredItineraryRecord;
    forceRefresh?: boolean;
    respectRefreshLimit?: boolean;
    refreshCadenceMs?: number;
  }): Promise<TripWeatherSnapshotDTO> {
    const { userId, record, forceRefresh = false } = input;
    const now = new Date();

    if (!forceRefresh) {
      const cached = await this.repository.getTripWeatherSnapshot(
        userId,
        record.id
      );
      if (
        cached &&
        cached.snapshot.itineraryVersion === (record.itineraryVersion ?? 1) &&
        cached.expiresAt.getTime() > now.getTime()
      ) {
        return cached.snapshot;
      }
    } else if (input.respectRefreshLimit) {
      const todayKey = getUtcDateKey(now);
      const count = await this.repository.getDailyWeatherRefreshCount(
        userId,
        todayKey
      );
      if (count >= this.dailyRefreshLimit) {
        throw new HttpError(
          429,
          "WEATHER_REFRESH_LIMIT_REACHED",
          `Daily manual weather refresh limit (${this.dailyRefreshLimit}) reached. Cached forecast remains available.`
        );
      }
    }

    const [userState, routeRecord] = await Promise.all([
      this.repository.getItineraryUserState(userId, record.id),
      this.repository.getItineraryRoute(userId, record.id),
    ]);

    const { itinerary, tripRequest } = record;
    const todayIso = now.toISOString().slice(0, 10);
    const horizonDays = this.provider.policy.forecastHorizonDays;

    // Collect distinct locations per day (primary destination, overnight area, intermediate activity stops)
    const coordByLocationName = new Map<
      string,
      { latitude: number; longitude: number; resolvedName: string } | null
    >();

    // Seed from TripPlanningRequest verified coordinates
    if (tripRequest.origin?.coordinates) {
      coordByLocationName.set(tripRequest.origin.name.trim().toLowerCase(), {
        latitude: tripRequest.origin.coordinates.latitude,
        longitude: tripRequest.origin.coordinates.longitude,
        resolvedName: tripRequest.origin.name,
      });
    }
    for (const d of tripRequest.destinations) {
      if (d.coordinates) {
        coordByLocationName.set(d.name.trim().toLowerCase(), {
          latitude: d.coordinates.latitude,
          longitude: d.coordinates.longitude,
          resolvedName: d.name,
        });
      }
    }

    const getCoord = async (name: string) => {
      const key = name.trim().toLowerCase();
      if (!key) return null;
      if (coordByLocationName.has(key)) {
        return coordByLocationName.get(key) ?? null;
      }
      const res = await this.resolveCoordinatesForName(
        userId,
        name,
        routeRecord?.waypoints
      );
      coordByLocationName.set(key, res);
      return res;
    };

    const isFixedDates =
      tripRequest.dates.dateMode === "fixed" &&
      Boolean(tripRequest.dates.startDate);

    // Collect unique location forecast requests & climate requests
    const forecastBatchTargets = new Map<string, WeatherLocationInput>();
    const dayDateByNumber = new Map<number, string | null>();
    const dayLocationPlans = new Map<
      number,
      {
        locationName: string;
        role: LocationDayWeatherEntry["role"];
        locationKey: string;
        coords: { latitude: number; longitude: number } | null;
      }[]
    >();

    let minForecastDate: string | null = null;
    let maxForecastDate: string | null = null;

    for (const day of itinerary.days) {
      const dayDate = isFixedDates
        ? addDaysIso(tripRequest.dates.startDate!, day.dayNumber - 1)
        : null;
      dayDateByNumber.set(day.dayNumber, dayDate);

      const candidates: {
        name: string;
        role: LocationDayWeatherEntry["role"];
      }[] = [{ name: day.primaryDestination, role: "primary" }];
      if (day.overnightStay?.area) {
        candidates.push({ name: day.overnightStay.area, role: "overnight" });
      }
      for (const act of day.activities) {
        if (act.location) {
          candidates.push({ name: act.location, role: "activity" });
        }
      }

      const entries: {
        locationName: string;
        role: LocationDayWeatherEntry["role"];
        locationKey: string;
        coords: { latitude: number; longitude: number } | null;
      }[] = [];
      const seenCoordKeyOnDay = new Set<string>();

      for (const cand of candidates) {
        const coords = await getCoord(cand.name);
        const locKey = coords
          ? `${quantizeCoord(coords.latitude, 2)},${quantizeCoord(coords.longitude, 2)}`
          : `unresolved:${cand.name.trim().toLowerCase()}`;

        if (seenCoordKeyOnDay.has(locKey)) continue;
        seenCoordKeyOnDay.add(locKey);

        entries.push({
          locationName: cand.name.trim(),
          role: cand.role,
          locationKey: locKey,
          coords,
        });

        if (coords && dayDate) {
          const daysOut = diffCalendarDays(dayDate, todayIso);
          if (daysOut >= 0 && daysOut < horizonDays) {
            if (!minForecastDate || dayDate < minForecastDate) {
              minForecastDate = dayDate;
            }
            if (!maxForecastDate || dayDate > maxForecastDate) {
              maxForecastDate = dayDate;
            }
            if (!forecastBatchTargets.has(locKey)) {
              forecastBatchTargets.set(locKey, {
                locationId: locKey,
                locationName: cand.name.trim(),
                latitude: coords.latitude,
                longitude: coords.longitude,
              });
            }
          }
        }
      }

      dayLocationPlans.set(day.dayNumber, entries);
    }

    // Batch fetch short-term forecasts (checking per-coord cache first)
    const obsMap = new Map<string, NormalizedWeatherObservation[]>();
    const alertsByLocKey = new Map<string, OfficialWeatherAlert[]>();
    let callsUsed = 0;

    if (
      minForecastDate &&
      maxForecastDate &&
      forecastBatchTargets.size > 0
    ) {
      const uncached: WeatherLocationInput[] = [];
      for (const target of forecastBatchTargets.values()) {
        const cKey = this.forecastCacheKey(
          target.latitude,
          target.longitude,
          minForecastDate,
          maxForecastDate
        );
        const hit =
          !input.forceRefresh && this.provider.policy.cacheableByPolicy
            ? await this.repository.getWeatherCache<{
                observations: NormalizedWeatherObservation[];
                officialAlerts: OfficialWeatherAlert[];
              }>(cKey)
            : null;
        if (hit) {
          obsMap.set(target.locationId, hit.observations);
          alertsByLocKey.set(target.locationId, hit.officialAlerts);
        } else {
          uncached.push(target);
        }
      }

      if (uncached.length > 0) {
        try {
          const batchRes = await this.provider.getForecastBatch({
            locations: uncached,
            startDate: minForecastDate,
            endDate: maxForecastDate,
            includeHourly: true,
          });
          callsUsed += batchRes.providerCallsUsed;
          for (const target of uncached) {
            const obsList =
              batchRes.observationsByLocationId[target.locationId] ?? [];
            const alList =
              batchRes.officialAlertsByLocationId[target.locationId] ?? [];
            obsMap.set(target.locationId, obsList);
            alertsByLocKey.set(target.locationId, alList);
            if (this.provider.policy.cacheableByPolicy && obsList.length > 0) {
              const cKey = this.forecastCacheKey(
                target.latitude,
                target.longitude,
                minForecastDate,
                maxForecastDate
              );
              await this.repository.setWeatherCache({
                cacheKey: cKey,
                kind: "forecast",
                provider: this.provider.policy.providerName,
                payload: { observations: obsList, officialAlerts: alList },
                ttlMs: Math.min(
                  this.forecastCacheTtlMs,
                  this.provider.policy.maxCacheTtlSeconds * 1000
                ),
              });
            }
          }
        } catch {
          // Provider failure handled gracefully with unavailable status per day
        }
      }
    }

    if (input.forceRefresh && input.respectRefreshLimit) {
      await this.repository.recordWeatherRefreshUsage(
        userId,
        getUtcDateKey(now),
        this.provider.policy.providerName,
        1
      );
    }

    // Build day bundles + historical guidance fallback where outside forecast horizon
    let forecastDaysCount = 0;
    let historicalDaysCount = 0;
    let unavailableDaysCount = 0;
    const tripOfficialAlerts = new Map<string, OfficialWeatherAlert>();
    const daysOut: DayWeatherBundleDTO[] = [];

    for (const day of itinerary.days) {
      const dayDate = dayDateByNumber.get(day.dayNumber) ?? null;
      const entries = dayLocationPlans.get(day.dayNumber) ?? [];
      const dayLocEntries: LocationDayWeatherEntry[] = [];
      const dayObsList: NormalizedWeatherObservation[] = [];

      const daysUntil = dayDate ? diffCalendarDays(dayDate, todayIso) : null;
      const inForecastWindow =
        daysUntil !== null && daysUntil >= 0 && daysUntil < horizonDays;

      let resolvedDayHorizon: ForecastHorizonKind = "unavailable";

      for (const entry of entries) {
        let obs: NormalizedWeatherObservation | null = null;
        let historical: HistoricalClimatePeriod | null = null;
        const locAlerts = alertsByLocKey.get(entry.locationKey) ?? [];
        locAlerts.forEach((a) => tripOfficialAlerts.set(a.id, a));

        if (entry.coords && dayDate && inForecastWindow) {
          const list = obsMap.get(entry.locationKey) ?? [];
          const found = list.find((o) => o.forecastDate === dayDate);
          if (found) {
            obs = {
              ...found,
              locationName: entry.locationName,
            };
            resolvedDayHorizon =
              found.horizonKind === "current"
                ? "current"
                : "short_term_forecast";
            dayObsList.push(obs);
          }
        } else if (
          entry.coords &&
          this.provider.policy.supportsHistoricalClimate
        ) {
          const targetMonth = dayDate
            ? Number(dayDate.slice(5, 7))
            : parsePreferredMonth(tripRequest.dates.preferredMonth);
          try {
            historical = await this.getHistoricalClimate({
              latitude: entry.coords.latitude,
              longitude: entry.coords.longitude,
              month: targetMonth,
              locationName: entry.locationName,
            });
            if (resolvedDayHorizon === "unavailable") {
              resolvedDayHorizon = "historical_climate";
            }
          } catch {
            historical = null;
          }
        }

        dayLocEntries.push({
          locationKey: entry.locationKey,
          locationName: entry.locationName,
          role: entry.role,
          observation: obs,
          historicalGuidance: historical,
          officialAlerts: locAlerts,
        });
      }

      if (
        resolvedDayHorizon === "current" ||
        resolvedDayHorizon === "short_term_forecast"
      ) {
        forecastDaysCount += 1;
      } else if (resolvedDayHorizon === "historical_climate") {
        historicalDaysCount += 1;
      } else {
        unavailableDaysCount += 1;
      }

      const activityImpacts = day.activities.map((act) => {
        const matchedLoc =
          dayLocEntries.find(
            (l) =>
              l.locationName.toLowerCase() ===
              act.location.trim().toLowerCase()
          ) ?? dayLocEntries[0];
        return WeatherImpactService.assessActivityImpact({
          activity: act,
          observation: matchedLoc?.observation ?? null,
          officialAlerts: matchedLoc?.officialAlerts ?? [],
          transportMode: tripRequest.transport.mode,
        });
      });

      const overall = summarizeDayOverallImpact(activityImpacts);
      const snowfallInsight = WeatherImpactService.buildSnowfallInsight(dayObsList);

      daysOut.push({
        dayNumber: day.dayNumber,
        dateLabel: dayDate,
        horizonKind: resolvedDayHorizon,
        primaryLocationName: day.primaryDestination,
        locations: dayLocEntries,
        overallImpactLevel: overall.level,
        impactSummary: overall.summary,
        snowfallInsight,
        activityImpacts,
      });
    }

    const packingSuggestions = WeatherImpactService.generatePackingSuggestions({
      days: daysOut,
      itinerary,
      existingBuiltInItems: itinerary.packingChecklist,
      existingCustomItems: userState.customPackingItems,
    });

    const horizonNote =
      forecastDaysCount > 0 && historicalDaysCount > 0
        ? `Live forecasts shown for ${forecastDaysCount} day(s) within ${horizonDays}-day horizon; remaining days show historical seasonal climate guidance.`
        : forecastDaysCount > 0
          ? `Short-term forecasts retrieved for ${forecastDaysCount} day(s) within ${horizonDays}-day provider horizon.`
          : historicalDaysCount > 0
            ? `Trip is beyond the ${horizonDays}-day forecast horizon or uses flexible dates; historical climate guidance is shown.`
            : "Weather forecasts could not be retrieved for these coordinates/dates.";

    const snapshot: TripWeatherSnapshotDTO = {
      itineraryId: record.id,
      itineraryVersion: record.itineraryVersion ?? 1,
      providerSource: this.provider.policy.providerName,
      attributionText: this.provider.policy.attributionText,
      attributionUrl: this.provider.policy.attributionUrl,
      cacheableByPolicy: this.provider.policy.cacheableByPolicy,
      forecastHorizonDays: horizonDays,
      horizonCoverageSummary: {
        forecastDaysCount,
        historicalDaysCount,
        unavailableDaysCount,
        note: horizonNote,
      },
      days: daysOut,
      packingSuggestions,
      officialAlerts: Array.from(tripOfficialAlerts.values()),
      disclaimers: [
        this.provider.policy.attributionText,
        "Weather assessments do not guarantee road accessibility or activity safety; always check official meteorological warnings and local operator advisories.",
        "Historical climate values represent multi-year seasonal patterns, not specific future daily forecasts.",
      ],
      generatedAt: now.toISOString(),
      lastUpdatedAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + (input.refreshCadenceMs ?? this.forecastCacheTtlMs)
      ).toISOString(),
    };

    const cadenceMs = input.refreshCadenceMs ?? this.forecastCacheTtlMs;
    await this.repository.saveTripWeatherSnapshot({
      userId,
      itineraryId: record.id,
      itineraryVersion: record.itineraryVersion ?? 1,
      snapshot,
      nextRefreshDueAt: new Date(now.getTime() + cadenceMs),
      expiresAt: new Date(now.getTime() + cadenceMs),
    });

    return snapshot;
  }
}
