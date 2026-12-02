import { HttpError } from "../middleware/errorHandler.js";
import type { GeoProvider } from "../providers/geo/geoProvider.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type {
  DayRouteSummary,
  GeneratedItinerary,
  ItineraryRouteRecord,
  ResolvedLocation,
  RouteSegment,
  RouteVerificationStatus,
  RoutingTransportMode,
  TripPlanningRequest,
} from "../types/shared.js";
import type { GeoVerificationService } from "./geoVerificationService.js";
import { evaluateRouteFeasibility } from "./routeFeasibilityService.js";
import { getUtcDateKey } from "./usageLimitService.js";

function segmentCacheKey(
  providerName: string,
  from: ResolvedLocation,
  to: ResolvedLocation,
  mode: RoutingTransportMode
): string {
  const fromPart =
    from.latitude !== null && from.longitude !== null
      ? `${from.latitude.toFixed(4)},${from.longitude.toFixed(4)}`
      : from.internalId;
  const toPart =
    to.latitude !== null && to.longitude !== null
      ? `${to.latitude.toFixed(4)},${to.longitude.toFixed(4)}`
      : to.internalId;
  return `seg:${providerName}:${mode}:${fromPart}->${toPart}`;
}

export class RouteCalculationService {
  private readonly provider: GeoProvider;
  private readonly repository: PlannerRepository;
  private readonly verificationService: GeoVerificationService;
  private readonly maxWaypoints: number;
  private readonly dailyCreditLimit: number;
  private readonly routeCacheTtlMs: number;

  constructor(options: {
    provider: GeoProvider;
    repository: PlannerRepository;
    verificationService: GeoVerificationService;
    maxWaypoints: number;
    dailyCreditLimit: number;
    routeCacheTtlHours: number;
  }) {
    this.provider = options.provider;
    this.repository = options.repository;
    this.verificationService = options.verificationService;
    this.maxWaypoints = options.maxWaypoints;
    this.dailyCreditLimit = options.dailyCreditLimit;
    this.routeCacheTtlMs = options.routeCacheTtlHours * 60 * 60 * 1000;
  }

  async calculateSegment(params: {
    userId: string;
    from: ResolvedLocation;
    to: ResolvedLocation;
    mode: RoutingTransportMode;
    dayNumber?: number;
  }): Promise<RouteSegment> {
    const key = segmentCacheKey(
      this.provider.policy.providerName,
      params.from,
      params.to,
      params.mode
    );

    if (this.provider.policy.cacheableByPolicy) {
      const cached = await this.repository.getCachedRouteSegment(key);
      if (cached) {
        await this.repository.recordProviderUsage({
          userId: params.userId,
          dateKey: getUtcDateKey(),
          provider: this.provider.policy.providerName,
          operation: "route",
          creditsUsed: 0,
          cacheHit: true,
          latencyMs: 0,
          status: "success",
        });
        return {
          ...cached,
          dayNumber: params.dayNumber,
          fromInternalId: params.from.internalId,
          toInternalId: params.to.internalId,
          fromLabel: params.from.displayName,
          toLabel: params.to.displayName,
        };
      }
    }

    const willConsumeCredits =
      this.provider.policy.supportsRoadRouting &&
      (params.mode === "car" || params.mode === "bike" || params.mode === "walk") &&
      params.from.latitude !== null &&
      params.to.latitude !== null;

    if (willConsumeCredits) {
      const used = await this.repository.getDailyProviderCredits(
        params.userId,
        getUtcDateKey()
      );
      if (used + 1 > this.dailyCreditLimit) {
        throw new HttpError(
          429,
          "GEO_DAILY_LIMIT_EXCEEDED",
          `Daily map & routing credit quota (${this.dailyCreditLimit}) reached.`
        );
      }
    }

    const started = Date.now();
    try {
      const res = await this.provider.calculateRouteSegment(params);
      await this.repository.recordProviderUsage({
        userId: params.userId,
        dateKey: getUtcDateKey(),
        provider: this.provider.policy.providerName,
        operation: "route",
        creditsUsed: res.creditsUsed,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "success",
      });

      if (
        this.provider.policy.cacheableByPolicy &&
        res.segment.verificationStatus === "provider_verified"
      ) {
        await this.repository.setCachedRouteSegment(
          key,
          res.segment,
          params.from.internalId,
          params.to.internalId,
          this.routeCacheTtlMs
        );
      }

      return res.segment;
    } catch {
      await this.repository.recordProviderUsage({
        userId: params.userId,
        dateKey: getUtcDateKey(),
        provider: this.provider.policy.providerName,
        operation: "route",
        creditsUsed: 0,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "failed",
      });
      return {
        id: `seg-${params.from.internalId}-to-${params.to.internalId}`,
        dayNumber: params.dayNumber,
        fromInternalId: params.from.internalId,
        toInternalId: params.to.internalId,
        fromLabel: params.from.displayName,
        toLabel: params.to.displayName,
        mode: params.mode,
        distanceMeters: null,
        durationSeconds: null,
        encodedPolyline: null,
        polylinePoints: [],
        tollEstimate: null,
        providerName: this.provider.policy.providerName,
        calculatedAt: new Date().toISOString(),
        verificationStatus: "provider_unavailable",
        attributionText: this.provider.policy.attributionText,
        note: "Routing request failed; segment distance and duration unavailable.",
      };
    }
  }

  async calculateAdhocRoute(params: {
    userId: string;
    stops: ResolvedLocation[];
    mode: RoutingTransportMode;
  }) {
    if (params.stops.length > this.maxWaypoints) {
      throw new HttpError(
        400,
        "TOO_MANY_WAYPOINTS",
        `Maximum ${this.maxWaypoints} waypoints allowed per calculation.`
      );
    }
    const segments: RouteSegment[] = [];
    for (let i = 0; i < params.stops.length - 1; i += 1) {
      const seg = await this.calculateSegment({
        userId: params.userId,
        from: params.stops[i],
        to: params.stops[i + 1],
        mode: params.mode,
      });
      segments.push(seg);
    }

    const knownDist = segments.filter((s) => s.distanceMeters !== null);
    const knownDur = segments.filter((s) => s.durationSeconds !== null);
    const allKnown =
      segments.length > 0 &&
      knownDist.length === segments.length &&
      knownDur.length === segments.length;

    return {
      mode: params.mode,
      waypoints: params.stops,
      segments,
      totalDistanceMeters: allKnown
        ? knownDist.reduce((s, x) => s + x.distanceMeters!, 0)
        : null,
      totalDrivingSeconds: allKnown
        ? knownDur.reduce((s, x) => s + x.durationSeconds!, 0)
        : null,
      attributionText: this.provider.policy.attributionText,
      calculatedAt: new Date().toISOString(),
    };
  }

  async computeOrGetItineraryRoute(params: {
    userId: string;
    itineraryId: string;
    itineraryVersion: number;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    forceRecalculate?: boolean;
    previewOnly?: boolean;
  }): Promise<ItineraryRouteRecord> {
    if (!params.forceRecalculate && !params.previewOnly) {
      const existing = await this.repository.getItineraryRoute(
        params.userId,
        params.itineraryId
      );
      if (existing && existing.itineraryVersion === params.itineraryVersion) {
        return existing;
      }
    }

    const originResolved = (
      await this.verificationService.resolveLocationStops(
        params.userId,
        [params.tripRequest.origin],
        "origin"
      )
    )[0];

    const resolvedStops = await this.verificationService.resolveLocationStops(
      params.userId,
      params.tripRequest.destinations,
      "destination"
    );

    const dayWaypointsByDay = new Map<number, ResolvedLocation>();
    for (const day of params.itinerary.days) {
      const matched = resolvedStops.find(
        (s) =>
          s.displayName.toLowerCase().includes(day.primaryDestination.toLowerCase()) ||
          day.primaryDestination.toLowerCase().includes((s.city || s.displayName).toLowerCase())
      );
      if (matched) {
        dayWaypointsByDay.set(day.dayNumber, matched);
      } else {
        const verified = await this.verificationService.verifyLocation({
          userId: params.userId,
          name: day.primaryDestination,
          category: "destination",
        });
        dayWaypointsByDay.set(day.dayNumber, verified);
      }
    }

    const orderedWaypoints: ResolvedLocation[] = [originResolved];
    for (const day of params.itinerary.days) {
      const wp = dayWaypointsByDay.get(day.dayNumber)!;
      const prev = orderedWaypoints[orderedWaypoints.length - 1];
      if (!prev || prev.displayName.toLowerCase() !== wp.displayName.toLowerCase()) {
        orderedWaypoints.push(wp);
      }
    }
    if (params.tripRequest.journeyType === "round-trip") {
      orderedWaypoints.push({
        ...originResolved,
        internalId: `${originResolved.internalId}-return`,
      });
    }

    const cappedWaypoints = orderedWaypoints.slice(0, this.maxWaypoints);
    const mode = params.tripRequest.transport.mode;
    const segments: RouteSegment[] = [];
    const daySummaries: DayRouteSummary[] = [];

    let previousLoc = originResolved;
    for (let idx = 0; idx < params.itinerary.days.length; idx += 1) {
      const day = params.itinerary.days[idx];
      const dayTarget = dayWaypointsByDay.get(day.dayNumber)!;
      const daySegs: RouteSegment[] = [];

      if (
        previousLoc.displayName.toLowerCase() !==
        dayTarget.displayName.toLowerCase()
      ) {
        daySegs.push(
          await this.calculateSegment({
            userId: params.userId,
            from: previousLoc,
            to: dayTarget,
            mode,
            dayNumber: day.dayNumber,
          })
        );
      }

      const isLastDay = idx === params.itinerary.days.length - 1;
      if (
        isLastDay &&
        params.tripRequest.journeyType === "round-trip" &&
        dayTarget.displayName.toLowerCase() !==
          originResolved.displayName.toLowerCase()
      ) {
        daySegs.push(
          await this.calculateSegment({
            userId: params.userId,
            from: dayTarget,
            to: {
              ...originResolved,
              internalId: `${originResolved.internalId}-return`,
            },
            mode,
            dayNumber: day.dayNumber,
          })
        );
      }

      segments.push(...daySegs);
      previousLoc = dayTarget;

      const activityAndRestSeconds =
        day.activities.reduce(
          (sum, act) => sum + ((act.estimatedDurationMinutes ?? 45) * 60),
          0
        ) + (daySegs.length > 0 ? 45 * 60 : 0);

      const allVerified =
        daySegs.length === 0 ||
        daySegs.every((s) => s.verificationStatus === "provider_verified");

      const drivingDurationSeconds = allVerified
        ? daySegs.reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0)
        : null;
      const totalDistanceMeters = allVerified
        ? daySegs.reduce((sum, s) => sum + (s.distanceMeters ?? 0), 0)
        : null;

      daySummaries.push({
        dayNumber: day.dayNumber,
        waypointIds: [previousLoc.internalId],
        segmentIds: daySegs.map((s) => s.id),
        totalDistanceMeters,
        drivingDurationSeconds,
        activityAndRestDurationSeconds: activityAndRestSeconds,
        totalJourneyDurationSeconds:
          drivingDurationSeconds !== null
            ? drivingDurationSeconds + activityAndRestSeconds
            : null,
        verificationStatus:
          daySegs[0]?.verificationStatus ??
          (mode === "train" || mode === "flight" || mode === "bus"
            ? "transit_schedule_unavailable"
            : "provider_verified"),
        warnings: [],
      });
    }

    const totalActivityAndRestSeconds = daySummaries.reduce(
      (sum, d) => sum + d.activityAndRestDurationSeconds,
      0
    );

    const anySeg = segments.length > 0;
    const allSegsVerified =
      anySeg && segments.every((s) => s.verificationStatus === "provider_verified");

    const totalDistanceMeters = allSegsVerified
      ? segments.reduce((sum, s) => sum + (s.distanceMeters ?? 0), 0)
      : null;
    const totalDrivingSeconds = allSegsVerified
      ? segments.reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0)
      : null;

    const overallStatus: RouteVerificationStatus = !anySeg
      ? "provider_verified"
      : allSegsVerified
        ? "provider_verified"
        : segments[0].verificationStatus;

    const feasibility = evaluateRouteFeasibility({
      request: params.tripRequest,
      itinerary: params.itinerary,
      daySummaries,
      waypoints: cappedWaypoints,
    });

    const limitations: string[] = [];
    if (orderedWaypoints.length > this.maxWaypoints) {
      limitations.push(
        `Waypoints capped at ${this.maxWaypoints} per provider policy.`
      );
    }
    if (!allSegsVerified && anySeg) {
      limitations.push(
        segments[0].note ||
          "Some route distances and travel times are unverified because live routing or transit schedules are unavailable."
      );
    }

    const toSave: Omit<ItineraryRouteRecord, "id"> = {
      userId: params.userId,
      itineraryId: params.itineraryId,
      itineraryVersion: params.itineraryVersion,
      mode,
      waypoints: cappedWaypoints,
      segments,
      daySummaries,
      totalDistanceMeters,
      totalDrivingSeconds,
      totalActivityAndRestSeconds,
      totalJourneySeconds:
        totalDrivingSeconds !== null
          ? totalDrivingSeconds + totalActivityAndRestSeconds
          : null,
      verificationStatus: overallStatus,
      feasibility,
      attributionText: this.provider.policy.attributionText,
      limitations,
      calculatedAt: new Date().toISOString(),
    };

    if (params.previewOnly) {
      return {
        id: "preview",
        ...toSave,
      };
    }

    return this.repository.saveItineraryRoute(toSave);
  }
}
