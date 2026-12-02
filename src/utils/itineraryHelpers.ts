import { CURATED_DESTINATIONS } from "../data/destinations";
import type {
  ActivityCompletionStatus,
  GeneratedItinerary,
  ItineraryActivity,
  ItineraryDay,
  ItineraryUserStateDTO,
  StoredItineraryDTO,
} from "../types/aiItinerary";

export function getEffectiveUserState(
  record: StoredItineraryDTO
): ItineraryUserStateDTO {
  return (
    record.userState ?? {
      isSaved: false,
      customTitle: null,
      activityProgress: {},
      activityNotes: {},
      packingState: {},
      customPackingItems: [],
      updatedAt: record.updatedAt,
    }
  );
}

export function getEffectiveTripTitle(record: StoredItineraryDTO): string {
  const custom = record.userState?.customTitle?.trim();
  return custom && custom.length > 0 ? custom : record.itinerary.title;
}

export function formatCurrencyAmount(
  amount: number | null | undefined,
  currency: string = "INR"
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return "Unavailable";
  }
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${currency} ${Math.round(amount).toLocaleString(locale)}`;
}

export function formatDurationMinutes(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function formatActivityScheduleLabel(activity: ItineraryActivity): string | null {
  const schedule = activity.schedule;
  if (!schedule) return null;
  if (schedule.startTime && schedule.endTime) {
    return `${schedule.startTime} – ${schedule.endTime}`;
  }
  if (schedule.startTime) return schedule.startTime;
  if (schedule.period) {
    return schedule.period.charAt(0).toUpperCase() + schedule.period.slice(1);
  }
  return null;
}

function parseIsoDate(value?: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getDayCalendarDate(
  record: StoredItineraryDTO,
  dayNumber: number
): string | null {
  const dates = record.tripRequest?.dates;
  if (!dates || dates.dateMode !== "fixed") return null;
  const start = parseIsoDate(dates.startDate);
  if (!start) return null;
  const date = new Date(start.getTime());
  date.setUTCDate(start.getUTCDate() + (dayNumber - 1));
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatItineraryDateSummary(record: StoredItineraryDTO): string {
  const dates = record.tripRequest?.dates;
  const days = record.itinerary.totalDurationDays;
  const dayUnit = days === 1 ? "Day" : "Days";

  if (!dates) {
    return `${days} ${dayUnit} · Flexible dates`;
  }

  if (dates.dateMode === "fixed") {
    const start = parseIsoDate(dates.startDate);
    const end = parseIsoDate(dates.endDate);
    if (start && end) {
      const startText = start.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
      const endText = end.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
      return `${startText} – ${endText} · ${days} ${dayUnit}`;
    }
  }

  const monthSuffix = dates.preferredMonth ? ` (${dates.preferredMonth})` : "";
  return `${days} ${dayUnit} · Flexible${monthSuffix}`;
}

export function formatTravellerSummary(record: StoredItineraryDTO): string {
  const travellers = record.tripRequest?.travellers;
  const count = record.itinerary.travellerCount;
  if (!travellers) {
    return `${count} ${count === 1 ? "Traveller" : "Travellers"}`;
  }
  const parts: string[] = [];
  if (travellers.adults > 0) {
    parts.push(`${travellers.adults} ${travellers.adults === 1 ? "Adult" : "Adults"}`);
  }
  if (travellers.children > 0) {
    parts.push(`${travellers.children} ${travellers.children === 1 ? "Child" : "Children"}`);
  }
  if (travellers.seniors > 0) {
    parts.push(`${travellers.seniors} ${travellers.seniors === 1 ? "Senior" : "Seniors"}`);
  }
  return parts.length > 0 ? parts.join(", ") : `${count} Travellers`;
}

export function formatTransportModeLabel(record: StoredItineraryDTO): string {
  const mode = record.tripRequest?.transport?.mode;
  const modeLabels: Record<string, string> = {
    car: "Car / Road Trip",
    bike: "Bike / Two-Wheeler",
    train: "Train",
    flight: "Flight",
    bus: "Bus",
    mixed: "Mixed Transport",
  };
  if (mode && modeLabels[mode]) return modeLabels[mode];
  return record.itinerary.transportationRequirements.primaryMode || "Not specified";
}

export function resolveItineraryCoverImage(record: StoredItineraryDTO): {
  imageUrl: string | null;
  matchedName: string | null;
} {
  const stops = record.tripRequest?.destinations ?? [];
  for (const stop of stops) {
    if (stop.destinationId) {
      const byId = CURATED_DESTINATIONS.find((d) => d.id === stop.destinationId);
      if (byId?.coverImage) {
        return { imageUrl: byId.coverImage, matchedName: byId.name };
      }
    }
    const byName = CURATED_DESTINATIONS.find(
      (d) => d.name.toLowerCase() === stop.name.trim().toLowerCase()
    );
    if (byName?.coverImage) {
      return { imageUrl: byName.coverImage, matchedName: byName.name };
    }
  }

  for (const seqName of record.itinerary.destinationSequence) {
    const lower = seqName.toLowerCase();
    const match = CURATED_DESTINATIONS.find(
      (d) =>
        lower.includes(d.name.toLowerCase()) ||
        d.name.toLowerCase().includes(lower)
    );
    if (match?.coverImage) {
      return { imageUrl: match.coverImage, matchedName: match.name };
    }
  }

  return { imageUrl: null, matchedName: null };
}

export interface ProgressCounts {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  completedPercent: number;
}

export function computeDayProgress(
  day: ItineraryDay,
  activityProgress: Record<string, ActivityCompletionStatus>
): ProgressCounts {
  const total = day.activities.length;
  let completed = 0;
  let skipped = 0;
  for (const act of day.activities) {
    const status = activityProgress[act.id] ?? "pending";
    if (status === "completed") completed += 1;
    else if (status === "skipped") skipped += 1;
  }
  const pending = Math.max(0, total - completed - skipped);
  const completedPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, skipped, pending, completedPercent };
}

export function computeTripProgress(
  itinerary: GeneratedItinerary,
  userState?: ItineraryUserStateDTO | null
): ProgressCounts {
  const progressMap = userState?.activityProgress ?? {};
  let total = 0;
  let completed = 0;
  let skipped = 0;
  for (const day of itinerary.days) {
    const d = computeDayProgress(day, progressMap);
    total += d.total;
    completed += d.completed;
    skipped += d.skipped;
  }
  const pending = Math.max(0, total - completed - skipped);
  const completedPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, skipped, pending, completedPercent };
}

export function computePackingProgress(
  itinerary: GeneratedItinerary,
  userState?: ItineraryUserStateDTO | null
): { total: number; packed: number; percent: number } {
  const packingState = userState?.packingState ?? {};
  const customItems = userState?.customPackingItems ?? [];

  const builtInTotal = itinerary.packingChecklist.length;
  const builtInPacked = itinerary.packingChecklist.reduce(
    (sum, _, idx) => sum + (packingState[`ai-${idx}`] ? 1 : 0),
    0
  );

  const customTotal = customItems.length;
  const customPacked = customItems.reduce(
    (sum, item) => sum + (item.packed ? 1 : 0),
    0
  );

  const total = builtInTotal + customTotal;
  const packed = builtInPacked + customPacked;
  const percent = total > 0 ? Math.round((packed / total) * 100) : 0;

  return { total, packed, percent };
}

export function getDayStartEndLocations(
  record: StoredItineraryDTO,
  dayIndex: number
): { startLocation: string; endLocation: string } {
  const days = record.itinerary.days;
  const day = days[dayIndex];
  if (!day) {
    return { startLocation: "Not specified", endLocation: "Not specified" };
  }

  const originName = record.tripRequest?.origin?.name;
  const isFirstDay = dayIndex === 0;
  const isLastDay = dayIndex === days.length - 1;
  const isRoundTrip = record.tripRequest?.journeyType === "round-trip";

  let startLocation = "Not specified";
  if (isFirstDay && originName) {
    startLocation = originName;
  } else if (!isFirstDay) {
    const prevDay = days[dayIndex - 1];
    startLocation =
      prevDay?.overnightStay?.area ||
      prevDay?.primaryDestination ||
      day.activities[0]?.location ||
      day.primaryDestination ||
      "Not specified";
  } else {
    startLocation = day.activities[0]?.location || day.primaryDestination || "Not specified";
  }

  let endLocation = "Not specified";
  if (isLastDay && isRoundTrip && originName) {
    endLocation = `${originName} (Return)`;
  } else if (day.overnightStay?.area) {
    endLocation = `${day.overnightStay.area} (${day.primaryDestination})`;
  } else if (day.activities.length > 0) {
    endLocation =
      day.activities[day.activities.length - 1].location ||
      day.primaryDestination;
  } else {
    endLocation = day.primaryDestination || "Not specified";
  }

  return { startLocation, endLocation };
}

export function getDayEstimatedTransit(day: ItineraryDay): {
  transitMinutes: number | null;
  distanceLabel: string;
} {
  let totalMinutes = 0;
  let hasDuration = false;
  for (const act of day.activities) {
    if (
      act.category.toLowerCase() === "travel" &&
      typeof act.estimatedDurationMinutes === "number" &&
      act.estimatedDurationMinutes > 0
    ) {
      totalMinutes += act.estimatedDurationMinutes;
      hasDuration = true;
    }
  }
  return {
    transitMinutes: hasDuration ? totalMinutes : null,
    distanceLabel: "Distance unavailable without live routing",
  };
}

export interface RouteNode {
  id: string;
  kind: "origin" | "destination" | "overnight" | "return";
  title: string;
  subtitle: string;
  dayRangeLabel?: string;
  intermediateStops?: string[];
  estimatedTransitMinutes?: number | null;
  isUnverified?: boolean;
}

export function buildRouteTimelineNodes(record: StoredItineraryDTO): RouteNode[] {
  const nodes: RouteNode[] = [];
  const { itinerary, tripRequest } = record;
  const originName = tripRequest?.origin?.name;

  if (originName) {
    nodes.push({
      id: "route-origin",
      kind: "origin",
      title: originName,
      subtitle: "Trip starting point",
      isUnverified: tripRequest?.origin?.source === "manual",
    });
  }

  itinerary.days.forEach((day, idx) => {
    const calendarDate = getDayCalendarDate(record, day.dayNumber);
    const transit = getDayEstimatedTransit(day);
    const uniqueStops: string[] = [];
    for (const act of day.activities) {
      const loc = act.location?.trim();
      if (loc && !uniqueStops.some((s) => s.toLowerCase() === loc.toLowerCase())) {
        uniqueStops.push(loc);
      }
    }

    nodes.push({
      id: `route-day-${day.dayNumber}`,
      kind: "destination",
      title: day.primaryDestination,
      subtitle: day.title,
      dayRangeLabel: calendarDate
        ? `Day ${day.dayNumber} · ${calendarDate}`
        : `Day ${day.dayNumber}`,
      intermediateStops: uniqueStops.slice(0, 4),
      estimatedTransitMinutes: transit.transitMinutes,
      isUnverified: itinerary.factualVerification.status !== "partial",
    });

    if (day.overnightStay?.area) {
      nodes.push({
        id: `route-stay-${day.dayNumber}`,
        kind: "overnight",
        title: `Overnight: ${day.overnightStay.area}`,
        subtitle: day.overnightStay.style,
        dayRangeLabel: `Night ${day.dayNumber}`,
        isUnverified: true,
      });
    } else if (
      idx === itinerary.days.length - 1 &&
      tripRequest?.journeyType === "round-trip" &&
      originName
    ) {
      nodes.push({
        id: "route-return",
        kind: "return",
        title: `Return to ${originName}`,
        subtitle: "Round-trip return leg",
        dayRangeLabel: `End of Day ${day.dayNumber}`,
        isUnverified: true,
      });
    }
  });

  if (
    nodes.length > 0 &&
    nodes[nodes.length - 1].kind !== "return" &&
    tripRequest?.journeyType === "round-trip" &&
    originName &&
    itinerary.days[itinerary.days.length - 1]?.overnightStay?.area
  ) {
    nodes.push({
      id: "route-return-final",
      kind: "return",
      title: `Return to ${originName}`,
      subtitle: "Final return journey",
      isUnverified: true,
    });
  }

  return nodes;
}

export interface CategorizedConsiderations {
  advisories: string[];
  permits: string[];
  accessibility: string[];
  weatherAndSeason: string[];
  roadAndTransport: string[];
  verificationRequired: string[];
}

export function categorizeTravelConsiderations(
  record: StoredItineraryDTO
): CategorizedConsiderations {
  const { itinerary, tripRequest } = record;
  const allNotes = [
    ...itinerary.travelAdvisories,
    ...itinerary.limitations,
    ...itinerary.transportationRequirements.notes,
  ];

  const permits: string[] = [];
  const accessibility: string[] = [];
  const weatherAndSeason: string[] = [];
  const roadAndTransport: string[] = [];
  const advisories: string[] = [];

  if (tripRequest?.travellers?.accessibilityNeeds?.trim()) {
    accessibility.push(
      `Requested accessibility consideration: ${tripRequest.travellers.accessibilityNeeds.trim()}`
    );
  }
  if (tripRequest?.dates?.preferredMonth) {
    weatherAndSeason.push(
      `Preferred travel window: ${tripRequest.dates.preferredMonth} (verify local seasonal forecasts closer to departure).`
    );
  }

  for (const item of allNotes) {
    const lower = item.toLowerCase();
    if (/permit|pass|id|entry|visa|restricted/.test(lower)) {
      permits.push(item);
    } else if (/wheelchair|access|elder|senior|mobility|child|step/.test(lower)) {
      accessibility.push(item);
    } else if (/weather|rain|monsoon|snow|heat|cold|season|climate|temp/.test(lower)) {
      weatherAndSeason.push(item);
    } else if (/road|drive|driving|traffic|highway|ghat|charging|ev|parking|route/.test(lower)) {
      roadAndTransport.push(item);
    } else {
      advisories.push(item);
    }
  }

  const verificationRequired: string[] = [
    itinerary.factualVerification.note,
    ...(itinerary.factualVerification.unavailableProviders.length > 0
      ? [
          `Unconnected live providers: ${itinerary.factualVerification.unavailableProviders.join(
            ", "
          )}.`,
        ]
      : []),
    "Verify attraction opening hours, ticket prices, weather alerts, road closures, and permit rules from official sources before departure.",
  ];

  return {
    advisories,
    permits,
    accessibility,
    weatherAndSeason,
    roadAndTransport,
    verificationRequired,
  };
}

export function extractTripHighlights(itinerary: GeneratedItinerary): string[] {
  const highlights: string[] = [];
  for (const day of itinerary.days) {
    const mandatory = day.activities.find((a) => a.isMandatory);
    const chosen = mandatory ?? day.activities[0];
    if (chosen) {
      highlights.push(`Day ${day.dayNumber}: ${chosen.name} (${chosen.location})`);
    }
  }
  return highlights.slice(0, 6);
}
