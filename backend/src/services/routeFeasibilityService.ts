import type {
  DayRouteSummary,
  FeasibilityIssue,
  FeasibilityReport,
  GeneratedItinerary,
  ResolvedLocation,
  TripPlanningRequest,
} from "../types/shared.js";

const DEFAULT_MAX_DRIVING_HOURS_PER_DAY = 8;
const MAX_DAILY_TOTAL_ACTIVE_HOURS = 14;
const SAFETY_DISCLAIMER =
  "Geographical and route feasibility checks do not verify live road closures, mountain passes, weather alerts, or attraction opening hours.";

function parseTimeToMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function bearingVector(a: ResolvedLocation, b: ResolvedLocation) {
  if (
    a.latitude === null ||
    a.longitude === null ||
    b.latitude === null ||
    b.longitude === null
  ) {
    return null;
  }
  return {
    dx: b.longitude - a.longitude,
    dy: b.latitude - a.latitude,
  };
}

/**
 * Detects acute backtracking reversals (> 135 degree reversal) across consecutive verified coordinates.
 */
export function detectGeographicalBacktracking(
  waypoints: ResolvedLocation[]
): boolean {
  const withCoords = waypoints.filter(
    (w) => w.latitude !== null && w.longitude !== null
  );
  if (withCoords.length < 3) return false;

  // Exclude final return leg back to origin on round trips when checking intermediate zigzagging
  const chain =
    withCoords.length > 3 &&
    withCoords[0].displayName === withCoords[withCoords.length - 1].displayName
      ? withCoords.slice(0, -1)
      : withCoords;

  for (let i = 0; i < chain.length - 2; i += 1) {
    const v1 = bearingVector(chain[i], chain[i + 1]);
    const v2 = bearingVector(chain[i + 1], chain[i + 2]);
    if (!v1 || !v2) continue;
    const len1 = Math.hypot(v1.dx, v1.dy);
    const len2 = Math.hypot(v2.dx, v2.dy);
    if (len1 < 0.05 || len2 < 0.05) continue;
    const cosTheta = (v1.dx * v2.dx + v1.dy * v2.dy) / (len1 * len2);
    if (cosTheta < -0.7) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic feasibility validator checking driving limits, rest breaks,
 * overnight accommodation coverage, activity time conflicts, and return legs.
 */
export function evaluateRouteFeasibility(params: {
  request: TripPlanningRequest;
  itinerary: GeneratedItinerary;
  daySummaries: DayRouteSummary[];
  waypoints: ResolvedLocation[];
}): FeasibilityReport {
  const { request, itinerary, daySummaries, waypoints } = params;
  const issues: FeasibilityIssue[] = [];
  const unrealisticDays: number[] = [];
  const recommendedOvernightStops: FeasibilityReport["recommendedOvernightStops"] = [];

  const parsedLimit = Number(
    request.transport?.vehicleDetails?.maxDrivingHoursPerDay
  );
  const maxDrivingHours =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? parsedLimit
      : DEFAULT_MAX_DRIVING_HOURS_PER_DAY;
  const maxDrivingSeconds = maxDrivingHours * 3600;

  const isRoadMode =
    request.transport.mode === "car" ||
    request.transport.mode === "bike" ||
    request.transport.mode === "mixed";

  for (let idx = 0; idx < itinerary.days.length; idx += 1) {
    const day = itinerary.days[idx];
    const daySummary = daySummaries.find((s) => s.dayNumber === day.dayNumber);
    const isLastDay = idx === itinerary.days.length - 1;

    // 1. Driving hours check
    if (
      isRoadMode &&
      daySummary?.drivingDurationSeconds !== null &&
      daySummary?.drivingDurationSeconds !== undefined
    ) {
      if (daySummary.drivingDurationSeconds > maxDrivingSeconds) {
        const hrs = (daySummary.drivingDurationSeconds / 3600).toFixed(1);
        unrealisticDays.push(day.dayNumber);
        issues.push({
          code: "MAX_DRIVING_HOURS_EXCEEDED",
          severity: "critical",
          dayNumber: day.dayNumber,
          message: `Day ${day.dayNumber} estimated driving time (${hrs}h) exceeds your ${maxDrivingHours}h daily driving limit.`,
          recommendation:
            "Split this leg with an intermediate overnight stop to keep daily driving safe.",
        });
        recommendedOvernightStops.push({
          dayNumber: day.dayNumber,
          suggestedArea: `Midpoint en route to ${day.primaryDestination}`,
          reason: `Reduces ${hrs}h drive within ${maxDrivingHours}h/day comfort limit.`,
          verificationStatus: "unresolved",
        });
      }

      // 2. Rest & meal break check on long drives (> 4h)
      const hasRestOrFood = day.activities.some(
        (a) =>
          a.category.toLowerCase().includes("food") ||
          a.category.toLowerCase().includes("rest")
      );
      if (daySummary.drivingDurationSeconds > 4 * 3600 && !hasRestOrFood) {
        issues.push({
          code: "MISSING_REST_BREAK",
          severity: "warning",
          dayNumber: day.dayNumber,
          message: `Day ${day.dayNumber} has over 4 hours of driving without a scheduled meal or rest stop.`,
          recommendation: "Plan a 45–60 minute rest/meal break mid-route.",
        });
      }
    }

    // 3. Total daily journey duration & sightseeing balance
    if (
      daySummary?.totalJourneyDurationSeconds !== null &&
      daySummary?.totalJourneyDurationSeconds !== undefined &&
      daySummary.totalJourneyDurationSeconds > MAX_DAILY_TOTAL_ACTIVE_HOURS * 3600
    ) {
      if (!unrealisticDays.includes(day.dayNumber)) {
        unrealisticDays.push(day.dayNumber);
      }
      const totalHrs = (daySummary.totalJourneyDurationSeconds / 3600).toFixed(
        1
      );
      issues.push({
        code: "OVERLOADED_DAY_SCHEDULE",
        severity: "warning",
        dayNumber: day.dayNumber,
        message: `Day ${day.dayNumber} total transit plus activities spans ${totalHrs}h, leaving little buffer.`,
        recommendation: "Move optional activities or trim stops on this day.",
      });
    }

    // 4. Activity schedule conflict check
    const windows: { start: number; end: number; name: string }[] = [];
    for (const act of day.activities) {
      const start = parseTimeToMinutes(act.schedule?.startTime);
      const end = parseTimeToMinutes(act.schedule?.endTime);
      if (start !== null && end !== null) {
        for (const prev of windows) {
          if (start < prev.end && end > prev.start) {
            issues.push({
              code: "ACTIVITY_TIME_CONFLICT",
              severity: "critical",
              dayNumber: day.dayNumber,
              message: `Day ${day.dayNumber}: "${prev.name}" overlaps "${act.name}".`,
              recommendation: "Adjust start/end timings to remove overlap.",
            });
          }
        }
        windows.push({ start, end, name: act.name });
      }
    }

    // 5. Overnight accommodation requirement for non-final days
    if (
      itinerary.totalDurationDays > 1 &&
      !isLastDay &&
      request.budget.accommodationPreference !== "not-required" &&
      !day.overnightStay?.area
    ) {
      issues.push({
        code: "MISSING_OVERNIGHT_STAY",
        severity: "warning",
        dayNumber: day.dayNumber,
        message: `Day ${day.dayNumber} does not specify an overnight stay area.`,
        recommendation: `Arrange overnight lodging near ${day.primaryDestination}.`,
      });
      recommendedOvernightStops.push({
        dayNumber: day.dayNumber,
        suggestedArea: day.primaryDestination,
        reason: "Multi-day trip requires an overnight base.",
        verificationStatus: "curated_partial",
      });
    }
  }

  // 6. Round-trip return journey check
  if (request.journeyType === "round-trip" && itinerary.days.length > 0) {
    const originLower = request.origin.name.trim().toLowerCase();
    const lastDay = itinerary.days[itinerary.days.length - 1];
    const lastText = [
      lastDay.title,
      lastDay.theme,
      ...lastDay.activities.map((a) => `${a.name} ${a.location}`),
    ]
      .join(" ")
      .toLowerCase();
    if (!lastText.includes(originLower)) {
      issues.push({
        code: "MISSING_RETURN_LEG",
        severity: "warning",
        dayNumber: lastDay.dayNumber,
        message: `Round-trip selected, but Day ${lastDay.dayNumber} does not explicitly include returning to ${request.origin.name}.`,
        recommendation: `Ensure adequate return travel time to ${request.origin.name} on Day ${lastDay.dayNumber}.`,
      });
    }
  }

  // 7. Geographical backtracking
  const hasBacktracking = detectGeographicalBacktracking(waypoints);
  if (hasBacktracking) {
    issues.push({
      code: "GEOGRAPHICAL_BACKTRACKING",
      severity: "warning",
      message:
        "Detected significant directional backtracking between consecutive destinations.",
      recommendation:
        "Run Route Optimization on non-mandatory stops to reduce total travel distance.",
    });
  }

  // 8. Unresolved or ambiguous waypoints check
  const unresolvedCount = waypoints.filter(
    (w) => w.verificationStatus === "unresolved" || w.verificationStatus === "ambiguous"
  ).length;
  if (unresolvedCount > 0) {
    issues.push({
      code: "UNVERIFIED_WAYPOINTS",
      severity: "info",
      message: `${unresolvedCount} waypoint(s) could not be uniquely geocoded without live place confirmation.`,
      recommendation: "Confirm ambiguous or custom stops in Location Search.",
    });
  }

  const hasCritical = issues.some((i) => i.severity === "critical");

  return {
    feasible: !hasCritical && unrealisticDays.length === 0,
    hasBacktracking,
    unrealisticDays,
    recommendedOvernightStops,
    issues,
    safetyDisclaimer: SAFETY_DISCLAIMER,
    checkedAt: new Date().toISOString(),
  };
}
