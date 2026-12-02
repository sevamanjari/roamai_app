import crypto from "node:crypto";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import type {
  DayWeatherBundleDTO,
  NotificationPreferenceDTO,
  TravelWeatherAlertDTO,
  TripWeatherSnapshotDTO,
  WeatherAlertType,
} from "../types/shared.js";
import { logger } from "../utils/logger.js";
import type { WeatherService } from "./weatherService.js";

export interface PushMessagePayload {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default";
}

export type ExpoPushSender = (
  messages: PushMessagePayload[]
) => Promise<{ invalidTokens: string[] }>;

async function defaultExpoPushSender(
  messages: PushMessagePayload[]
): Promise<{ invalidTokens: string[] }> {
  if (messages.length === 0) return { invalidTokens: [] };
  const invalidTokens: string[] = [];
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(messages),
    });
    const json = (await response.json().catch(() => null)) as {
      data?: { status?: string; details?: { error?: string } }[];
    } | null;
    if (json?.data) {
      json.data.forEach((ticket, idx) => {
        if (
          ticket?.status === "error" &&
          ticket?.details?.error === "DeviceNotRegistered"
        ) {
          invalidTokens.push(messages[idx].to);
        }
      });
    }
  } catch {
    // Non-fatal; notification remains persisted in in-app history
  }
  return { invalidTokens };
}

function isWithinQuietHours(
  pref: NotificationPreferenceDTO,
  now: Date = new Date()
): boolean {
  if (!pref.quietHoursStart || !pref.quietHoursEnd) return false;
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  const start = toMin(pref.quietHoursStart);
  const end = toMin(pref.quietHoursEnd);
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (start <= end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

function isAlertTypeEnabled(
  pref: NotificationPreferenceDTO,
  type: WeatherAlertType
): boolean {
  if (!pref.weatherAlerts) {
    return false;
  }
  switch (type) {
    case "forecast_available":
      return pref.forecastAvailable;
    case "significant_forecast_change":
      return pref.significantChanges;
    case "heavy_precipitation":
      return pref.heavyPrecipitation;
    case "snowfall":
      return pref.snowfall;
    case "extreme_temperature":
      return pref.extremeTemperatures;
    case "strong_winds":
      return pref.strongWinds;
    case "official_weather_warning":
      return pref.officialWarnings;
    case "activity_disruption":
      return pref.activityDisruptions;
    case "pre_departure_summary":
      return pref.tripReminders && pref.preDepartureSummary;
    default:
      return true;
  }
}

export class WeatherMonitoringService {
  readonly workerId: string;
  private readonly repository: PlannerRepository;
  private readonly weatherService: WeatherService;
  private readonly pushSender: ExpoPushSender;
  private readonly leaseDurationMs: number;
  private isSweeping = false;

  constructor(options: {
    workerId?: string;
    repository: PlannerRepository;
    weatherService: WeatherService;
    pushSender?: ExpoPushSender;
    leaseDurationMs?: number;
  }) {
    this.workerId =
      options.workerId || `wmon-${crypto.randomUUID().slice(0, 8)}`;
    this.repository = options.repository;
    this.weatherService = options.weatherService;
    this.pushSender = options.pushSender ?? defaultExpoPushSender;
    this.leaseDurationMs = options.leaseDurationMs ?? 60_000;
  }

  /**
   * Determines adaptive refresh interval based on lifecycle & departure proximity.
   */
  computeRefreshCadenceMs(
    record: StoredItineraryRecord,
    lifecycleStatus: string,
    now: Date = new Date()
  ): number {
    if (lifecycleStatus === "ongoing") {
      return 3 * 60 * 60 * 1000; // 3 hours
    }
    const startDate = record.tripRequest.dates.startDate;
    if (record.tripRequest.dates.dateMode === "fixed" && startDate) {
      const daysUntil =
        (Date.parse(`${startDate.slice(0, 10)}T00:00:00Z`) - now.getTime()) /
        (24 * 60 * 60 * 1000);
      if (daysUntil <= 2) return 3 * 60 * 60 * 1000;
      if (daysUntil <= 7) return 6 * 60 * 60 * 1000;
      if (daysUntil <= 16) return 12 * 60 * 60 * 1000;
    }
    return 24 * 60 * 60 * 1000;
  }

  async runMonitoringSweep(): Promise<{
    scannedTrips: number;
    refreshedTrips: number;
    alertsEmitted: number;
  }> {
    if (this.isSweeping) {
      return { scannedTrips: 0, refreshedTrips: 0, alertsEmitted: 0 };
    }
    this.isSweeping = true;

    const lockAcquired = await this.repository.acquireWeatherMonitorLock(
      "weather-monitor-global",
      this.workerId,
      this.leaseDurationMs
    );
    if (!lockAcquired) {
      this.isSweeping = false;
      return { scannedTrips: 0, refreshedTrips: 0, alertsEmitted: 0 };
    }

    let scannedTrips = 0;
    let refreshedTrips = 0;
    let alertsEmitted = 0;

    try {
      const records =
        await this.repository.listAllItinerariesForWeatherMonitoring();
      const now = new Date();

      for (const rec of records) {
        scannedTrips += 1;
        if (await this.repository.isAccountDeleted(rec.userId)) {
          continue;
        }
        const userState = await this.repository.getItineraryUserState(
          rec.userId,
          rec.id
        );

        // Stop monitoring completed, archived, or cancelled trips immediately
        if (
          userState.isArchived ||
          userState.lifecycleStatus === "completed" ||
          userState.lifecycleStatus === "cancelled"
        ) {
          continue;
        }

        const existingSnap = await this.repository.getTripWeatherSnapshot(
          rec.userId,
          rec.id
        );
        if (
          existingSnap &&
          existingSnap.nextRefreshDueAt.getTime() > now.getTime()
        ) {
          continue;
        }

        const cadenceMs = this.computeRefreshCadenceMs(
          rec,
          userState.lifecycleStatus ?? "planned",
          now
        );

        const nextSnapshot = await this.weatherService.getOrRefreshTripWeather({
          userId: rec.userId,
          record: rec,
          forceRefresh: true,
          respectRefreshLimit: false,
          refreshCadenceMs: cadenceMs,
        });
        refreshedTrips += 1;

        const created = await this.evaluateAndDispatchAlerts({
          userId: rec.userId,
          record: rec,
          previousSnapshot: existingSnap?.snapshot ?? null,
          currentSnapshot: nextSnapshot,
        });
        alertsEmitted += created.length;
      }

      return { scannedTrips, refreshedTrips, alertsEmitted };
    } catch (err) {
      logger.error("Weather monitoring sweep error", {
        error: err instanceof Error ? err : String(err),
      });
      return { scannedTrips, refreshedTrips, alertsEmitted };
    } finally {
      await this.repository
        .releaseWeatherMonitorLock("weather-monitor-global", this.workerId)
        .catch(() => {});
      this.isSweeping = false;
    }
  }

  async evaluateAndDispatchAlerts(input: {
    userId: string;
    record: StoredItineraryRecord;
    previousSnapshot: TripWeatherSnapshotDTO | null;
    currentSnapshot: TripWeatherSnapshotDTO;
  }): Promise<TravelWeatherAlertDTO[]> {
    const { userId, record, previousSnapshot, currentSnapshot } = input;
    const pref = await this.repository.getNotificationPreferences(userId);
    const emitted: TravelWeatherAlertDTO[] = [];
    const now = new Date();

    const maybeRecord = async (candidate: {
      dedupKey: string;
      alertType: WeatherAlertType;
      sourceKind: TravelWeatherAlertDTO["sourceKind"];
      sourceLabel: string;
      severity: TravelWeatherAlertDTO["severity"];
      affectedDestination: string;
      affectedDate: string | null;
      dayNumber: number | null;
      title: string;
      message: string;
      preparationGuidance: string[];
    }) => {
      if (!isAlertTypeEnabled(pref, candidate.alertType)) return;
      const res = await this.repository.upsertWeatherAlert({
        userId,
        tripId: record.id,
        ...candidate,
      });
      if (res.shouldNotify) {
        emitted.push(res.alert);
      }
    };

    // 1. Forecast newly available when trip enters forecast window
    if (
      currentSnapshot.horizonCoverageSummary.forecastDaysCount > 0 &&
      (!previousSnapshot ||
        previousSnapshot.horizonCoverageSummary.forecastDaysCount === 0)
    ) {
      await maybeRecord({
        dedupKey: `forecast-avail:${record.id}:v${record.itineraryVersion}`,
        alertType: "forecast_available",
        sourceKind: "provider_forecast",
        sourceLabel: `${currentSnapshot.providerSource} Forecast`,
        severity: "info",
        affectedDestination:
          record.itinerary.destinationSequence[0] || record.itinerary.title,
        affectedDate: currentSnapshot.days[0]?.dateLabel ?? null,
        dayNumber: 1,
        title: "Live weather forecast now available",
        message: `Date-specific forecasts are now available for ${record.itinerary.destinationSequence.join(", ")}.`,
        preparationGuidance: [
          "Open your itinerary weather tab to review day-by-day timings.",
        ],
      });
    }

    // 2. Pre-departure summary within 48h of fixed startDate
    const startDate = record.tripRequest.dates.startDate;
    if (
      record.tripRequest.dates.dateMode === "fixed" &&
      startDate &&
      currentSnapshot.horizonCoverageSummary.forecastDaysCount > 0
    ) {
      const hoursUntil =
        (Date.parse(`${startDate.slice(0, 10)}T06:00:00Z`) - now.getTime()) /
        (60 * 60 * 1000);
      if (hoursUntil >= 0 && hoursUntil <= 48) {
        const d1 = currentSnapshot.days[0];
        const obs1 = d1?.locations[0]?.observation;
        await maybeRecord({
          dedupKey: `pre-departure:${record.id}:${startDate}`,
          alertType: "pre_departure_summary",
          sourceKind: "provider_forecast",
          sourceLabel: `${currentSnapshot.providerSource} Forecast`,
          severity: "info",
          affectedDestination:
            d1?.primaryLocationName || record.itinerary.destinationSequence[0],
          affectedDate: startDate,
          dayNumber: 1,
          title: "Pre-departure weather summary",
          message: obs1
            ? `${obs1.locationName}: ${obs1.conditionLabel} (${obs1.tempMinC ?? "?"}°C – ${obs1.tempMaxC ?? "?"}°C).`
            : `Review weather and packing items before departure on ${startDate}.`,
          preparationGuidance: currentSnapshot.packingSuggestions
            .slice(0, 3)
            .map((p) => `Pack: ${p.item}`),
        });
      }
    }

    // 3. Official meteorological alerts (only from providers supporting official CAP alerts)
    for (const oa of currentSnapshot.officialAlerts) {
      await maybeRecord({
        dedupKey: `official:${record.id}:${oa.id}`,
        alertType: "official_weather_warning",
        sourceKind: "official_warning",
        sourceLabel: oa.source,
        severity:
          oa.severity === "extreme" || oa.severity === "warning"
            ? "critical"
            : "warning",
        affectedDestination:
          record.itinerary.destinationSequence[0] || "Trip area",
        affectedDate: oa.startIso.slice(0, 10),
        dayNumber: null,
        title: `Official Weather Warning: ${oa.event}`,
        message: `${oa.senderName}: ${oa.description}`,
        preparationGuidance: [
          "Follow official local authority advisories before travelling.",
        ],
      });
    }

    // 4. Day-level weather conditions, forecast changes, and disruption assessments
    for (const day of currentSnapshot.days) {
      const prevDay: DayWeatherBundleDTO | undefined =
        previousSnapshot?.days.find((d) => d.dayNumber === day.dayNumber);
      const primaryObs = day.locations[0]?.observation;
      const prevObs = prevDay?.locations[0]?.observation;

      if (primaryObs && primaryObs.dataStatus !== "unavailable") {
        // Significant forecast change check
        if (prevObs && prevObs.dataStatus !== "unavailable") {
          const tempDelta =
            primaryObs.tempMaxC !== null && prevObs.tempMaxC !== null
              ? Math.abs(primaryObs.tempMaxC - prevObs.tempMaxC)
              : 0;
          const severeShift =
            (primaryObs.conditionCode === "heavy_rain" ||
              primaryObs.conditionCode === "thunderstorm" ||
              primaryObs.conditionCode === "heavy_snow") &&
            prevObs.conditionCode !== primaryObs.conditionCode;

          if (tempDelta >= 5 || severeShift) {
            await maybeRecord({
              dedupKey: `shift:${record.id}:d${day.dayNumber}:${primaryObs.conditionCode}:${Math.round(primaryObs.tempMaxC ?? 0)}`,
              alertType: "significant_forecast_change",
              sourceKind: "provider_forecast",
              sourceLabel: `${currentSnapshot.providerSource} Forecast`,
              severity: "warning",
              affectedDestination: primaryObs.locationName,
              affectedDate: day.dateLabel,
              dayNumber: day.dayNumber,
              title: `Forecast updated for Day ${day.dayNumber}`,
              message: `${primaryObs.locationName} shifted to ${primaryObs.conditionLabel} (${primaryObs.tempMinC ?? "?"}°C–${primaryObs.tempMaxC ?? "?"}°C).`,
              preparationGuidance: [
                "Review outdoor timings on this day and confirm flexible backups.",
              ],
            });
          }
        }

        // Heavy precipitation
        if (
          (primaryObs.rainfallMm !== null && primaryObs.rainfallMm >= 20) ||
          primaryObs.conditionCode === "thunderstorm"
        ) {
          await maybeRecord({
            dedupKey: `rain:${record.id}:d${day.dayNumber}:${primaryObs.conditionCode}`,
            alertType: "heavy_precipitation",
            sourceKind: "provider_forecast",
            sourceLabel: `${currentSnapshot.providerSource} Forecast`,
            severity:
              primaryObs.conditionCode === "thunderstorm"
                ? "critical"
                : "warning",
            affectedDestination: primaryObs.locationName,
            affectedDate: day.dateLabel,
            dayNumber: day.dayNumber,
            title: `Heavy rain / storm forecast on Day ${day.dayNumber}`,
            message: `${primaryObs.locationName}: ${primaryObs.conditionLabel} (~${primaryObs.rainfallMm ?? "N/A"} mm rain, ${primaryObs.precipitationProbabilityPct ?? "?"}% prob).`,
            preparationGuidance: [
              "Carry waterproof gear and avoid exposed valley/water crossings.",
            ],
          });
        }

        // Snowfall alert
        if (primaryObs.snowfallCm !== null && primaryObs.snowfallCm >= 1) {
          await maybeRecord({
            dedupKey: `snow:${record.id}:d${day.dayNumber}:${Math.round(primaryObs.snowfallCm)}`,
            alertType: "snowfall",
            sourceKind: "provider_forecast",
            sourceLabel: `${currentSnapshot.providerSource} Forecast`,
            severity: primaryObs.snowfallCm >= 5 ? "critical" : "warning",
            affectedDestination: primaryObs.locationName,
            affectedDate: day.dateLabel,
            dayNumber: day.dayNumber,
            title: `Snowfall forecasted for Day ${day.dayNumber}`,
            message: `${primaryObs.locationName}: ~${primaryObs.snowfallCm} cm fresh snowfall forecast. Check local pass/road conditions independently.`,
            preparationGuidance: [
              "Pack thermal layers and waterproof footwear.",
              "Confirm local mountain road advisories before departing.",
            ],
          });
        }

        // Extreme temperatures
        if (
          (primaryObs.tempMaxC !== null && primaryObs.tempMaxC >= 38) ||
          (primaryObs.tempMinC !== null && primaryObs.tempMinC <= 0)
        ) {
          const isFreeze = primaryObs.tempMinC !== null && primaryObs.tempMinC <= 0;
          await maybeRecord({
            dedupKey: `temp:${record.id}:d${day.dayNumber}:${isFreeze ? "freeze" : "heat"}`,
            alertType: "extreme_temperature",
            sourceKind: "provider_forecast",
            sourceLabel: `${currentSnapshot.providerSource} Forecast`,
            severity: "warning",
            affectedDestination: primaryObs.locationName,
            affectedDate: day.dateLabel,
            dayNumber: day.dayNumber,
            title: isFreeze
              ? `Freezing temperatures on Day ${day.dayNumber}`
              : `High heat expected on Day ${day.dayNumber}`,
            message: isFreeze
              ? `${primaryObs.locationName}: overnight lows around ${primaryObs.tempMinC}°C.`
              : `${primaryObs.locationName}: daytime highs near ${primaryObs.tempMaxC}°C.`,
            preparationGuidance: [
              isFreeze
                ? "Prepare sub-zero base layers and watch for morning frost."
                : "Carry hydration/electrolytes and avoid midday sun exposure.",
            ],
          });
        }

        // Strong winds
        const gust = Math.max(
          primaryObs.windSpeedKmh ?? 0,
          primaryObs.windGustKmh ?? 0
        );
        if (gust >= 50) {
          await maybeRecord({
            dedupKey: `wind:${record.id}:d${day.dayNumber}:${Math.round(gust / 10) * 10}`,
            alertType: "strong_winds",
            sourceKind: "provider_forecast",
            sourceLabel: `${currentSnapshot.providerSource} Forecast`,
            severity: "warning",
            affectedDestination: primaryObs.locationName,
            affectedDate: day.dateLabel,
            dayNumber: day.dayNumber,
            title: `Strong winds forecasted on Day ${day.dayNumber}`,
            message: `${primaryObs.locationName}: wind gusts up to ${gust} km/h.`,
            preparationGuidance: [
              "Confirm boating, ropeway, or outdoor adventure status with operators.",
            ],
          });
        }
      }

      // Activity disruption alert (explicitly labeled application assessment, NOT government warning)
      const significantImpacts = day.activityImpacts.filter(
        (i) => i.impactLevel === "significant_disruption"
      );
      if (significantImpacts.length > 0) {
        await maybeRecord({
          dedupKey: `impact:${record.id}:d${day.dayNumber}:${significantImpacts.map((i) => i.activityId).join(",")}`,
          alertType: "activity_disruption",
          sourceKind: "application_impact_assessment",
          sourceLabel: "RoamAI Weather Impact Assessment",
          severity: "warning",
          affectedDestination: day.primaryLocationName,
          affectedDate: day.dateLabel,
          dayNumber: day.dayNumber,
          title: `Activity weather caution on Day ${day.dayNumber}`,
          message: `${significantImpacts.map((i) => i.activityName).slice(0, 2).join(", ")} may be disrupted: ${significantImpacts[0].reasons[0]}`,
          preparationGuidance: [
            "Consider asking RoamAI Assistant for indoor/flexible alternatives.",
            "Check local operator and official advisories.",
          ],
        });
      }
    }

    // Dispatch privacy-safe lock-screen push notifications when opted in & outside quiet hours
    if (
      emitted.length > 0 &&
      pref.pushEnabled &&
      !isWithinQuietHours(pref, now)
    ) {
      const tokens = await this.repository.listValidDevicePushTokens(userId);
      if (tokens.length > 0) {
        const topAlert = emitted[0];
        // Privacy check: lock-screen push payload excludes personal notes, participant names, or financial data
        const pushMessages: PushMessagePayload[] = tokens.map((t) => ({
          to: t.token,
          title: `RoamAI Travel Weather Update`,
          body: `${topAlert.affectedDestination}: ${topAlert.title}`,
          sound: "default",
          data: {
            tripId: record.id,
            dayNumber: topAlert.dayNumber,
            alertId: topAlert.alertId,
            targetTab: "itinerary",
          },
        }));
        const dispatchRes = await this.pushSender(pushMessages);
        for (const badToken of dispatchRes.invalidTokens) {
          await this.repository.invalidateDevicePushToken(badToken);
        }
      }
    }

    return emitted;
  }
}

