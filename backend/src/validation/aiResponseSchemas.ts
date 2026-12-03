import { z } from "zod";
import type { TravelContextBundle } from "../providers/travelContextProviders.js";
import type {
  BackendBudgetBreakdown,
  DiscoveryResponse,
  GeneratedItinerary,
  TripPlanningRequest,
  VerificationStatus,
} from "../types/shared.js";

export const ITINERARY_SCHEMA_VERSION = "itinerary-schema-v1.0.0";
export const DISCOVERY_SCHEMA_VERSION = "discovery-schema-v1.0.0";

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseMinutes(hhmm: string): number | null {
  const match = TIME_PATTERN.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export const AIDiscoveryRecommendationRawSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  stateOrRegion: z.string().min(1).max(120),
  region: z.string().min(1).max(100),
  country: z.string().min(1).max(80),
  overview: z.string().min(10).max(500),
  reasons: z.array(z.string().min(3).max(220)).min(1).max(5),
  recommendedDuration: z.object({
    minDays: z.number().int().min(1).max(30),
    maxDays: z.number().int().min(1).max(30),
    label: z.string().min(1).max(40),
  }),
  estimatedBudgetRange: z.object({
    currency: z.string().min(1).max(10),
    minPerPerson: z.number().nonnegative().nullable(),
    maxPerPerson: z.number().nonnegative().nullable(),
    assumptions: z.array(z.string().min(1).max(200)).min(1).max(5),
  }),
  relevantInterests: z.array(z.string().min(1).max(50)).min(1).max(6),
  travelConsiderations: z.array(z.string().min(3).max(240)).min(1).max(5),
});

export const AIDiscoveryRawSchema = z.object({
  recommendations: z.array(AIDiscoveryRecommendationRawSchema).min(3).max(5),
  assumptions: z.array(z.string().min(1).max(240)).min(1).max(8),
  limitations: z.array(z.string().min(1).max(240)).min(1).max(8),
});

export const AIActivityRawSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(140),
  description: z.string().min(4).max(400),
  category: z.string().min(1).max(60),
  location: z.string().min(1).max(160),
  schedule: z
    .object({
      period: z.enum(["morning", "afternoon", "evening", "night"]),
      startTime: z.string().max(10).optional(),
      endTime: z.string().max(10).optional(),
    })
    .optional(),
  estimatedDurationMinutes: z.number().int().positive().max(1440).nullable(),
  estimatedCost: z
    .object({
      amount: z.number().nonnegative().nullable(),
      currency: z.string().min(1).max(10),
      scope: z.enum(["per-person", "group", "unknown"]),
      note: z.string().max(160).optional(),
    })
    .optional(),
  isMandatory: z.boolean(),
});

export const AIItineraryDayRawSchema = z.object({
  dayNumber: z.number().int().min(1),
  title: z.string().min(2).max(160),
  theme: z.string().min(2).max(120),
  primaryDestination: z.string().min(1).max(120),
  activities: z.array(AIActivityRawSchema).min(1).max(8),
  overnightStay: z
    .object({
      area: z.string().min(1).max(140),
      style: z.string().min(1).max(100),
      estimatedCostPerNight: z.number().nonnegative().nullable().optional(),
      note: z.string().max(200).optional(),
    })
    .optional(),
});

export const AIItineraryRawSchema = z.object({
  title: z.string().min(3).max(160),
  summary: z.string().min(10).max(600),
  totalDurationDays: z.number().int().min(1),
  travellerCount: z.number().int().min(1),
  destinationSequence: z.array(z.string().min(1).max(120)).min(1).max(12),
  days: z.array(AIItineraryDayRawSchema).min(1).max(30),
  transportationRequirements: z.object({
    primaryMode: z.string().min(1).max(80),
    localTransport: z.string().min(1).max(80),
    notes: z.array(z.string().min(2).max(240)).min(1).max(8),
  }),
  overnightStayRecommendations: z
    .array(
      z.object({
        destination: z.string().min(1).max(120),
        area: z.string().min(1).max(140),
        tier: z.string().min(1).max(60),
        nights: z.number().int().min(0).max(30),
        note: z.string().min(1).max(220),
      })
    )
    .max(12),
  recommendations: z.array(z.string().min(2).max(240)).min(1).max(10),
  alternativeActivities: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1),
        title: z.string().min(2).max(140),
        reason: z.string().min(2).max(220),
        category: z.string().min(1).max(60),
      })
    )
    .max(12),
  travelAdvisories: z.array(z.string().min(2).max(240)).min(1).max(10),
  packingChecklist: z
    .array(
      z.object({
        item: z.string().min(2).max(140),
        category: z.string().min(1).max(60),
        essential: z.boolean(),
      })
    )
    .min(2)
    .max(25),
  assumptions: z.array(z.string().min(2).max(240)).min(1).max(12),
  limitations: z.array(z.string().min(2).max(240)).min(1).max(12),
});

export type AIItineraryRaw = z.infer<typeof AIItineraryRawSchema>;
export type AIDiscoveryRaw = z.infer<typeof AIDiscoveryRawSchema>;

export function validateDiscoveryOutput(
  rawInput: unknown,
  curatedNames: Set<string>,
  promptVersion: string,
  providerModel: string
): DiscoveryResponse {
  const parsed = AIDiscoveryRawSchema.parse(rawInput);

  return {
    recommendations: parsed.recommendations.map((rec) => {
      const hasCuratedMatch = curatedNames.has(rec.name.trim().toLowerCase());
      const verificationStatus: VerificationStatus = hasCuratedMatch
        ? "curated_partial"
        : "unverified_ai_estimate";

      return {
        ...rec,
        estimatedBudgetRange: {
          ...rec.estimatedBudgetRange,
          minPerPerson: rec.estimatedBudgetRange.minPerPerson,
          maxPerPerson: rec.estimatedBudgetRange.maxPerPerson,
        },
        verificationStatus,
      };
    }),
    assumptions: parsed.assumptions,
    limitations: [
      ...parsed.limitations,
      "Live pricing, availability, and current seasonal weather are not verified without external providers.",
    ],
    schemaVersion: DISCOVERY_SCHEMA_VERSION,
    promptVersion,
    providerModel,
  };
}

export interface ItineraryValidationOutcome {
  valid: boolean;
  errors: string[];
  itinerary?: GeneratedItinerary;
}

/**
 * Validates raw AI itinerary JSON structurally and semantically against TripPlanningRequest,
 * then merges deterministic backend budget totals and factual verification status.
 */
export function validateAndBuildItinerary(
  rawInput: unknown,
  request: TripPlanningRequest,
  context: TravelContextBundle,
  budgetBreakdown: BackendBudgetBreakdown,
  promptVersion: string
): ItineraryValidationOutcome {
  const parsedResult = AIItineraryRawSchema.safeParse(rawInput);
  if (!parsedResult.success) {
    return {
      valid: false,
      errors: parsedResult.error.issues.map(
        (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`
      ),
    };
  }

  const raw = parsedResult.data;
  const errors: string[] = [];

  if (raw.totalDurationDays !== request.dates.computedDays) {
    errors.push(
      `totalDurationDays (${raw.totalDurationDays}) must equal requested trip duration (${request.dates.computedDays}).`
    );
  }

  if (raw.days.length !== request.dates.computedDays) {
    errors.push(
      `days length (${raw.days.length}) must equal requested trip duration (${request.dates.computedDays}).`
    );
  }

  if (raw.travellerCount !== request.travellers.totalTravellers) {
    errors.push(
      `travellerCount (${raw.travellerCount}) must equal requested total travellers (${request.travellers.totalTravellers}).`
    );
  }

  // Sequential day numbers & activity time-conflict checks
  raw.days.forEach((day, index) => {
    const expectedDayNum = index + 1;
    if (day.dayNumber !== expectedDayNum) {
      errors.push(
        `Day at index ${index} has dayNumber ${day.dayNumber}; expected ${expectedDayNum}.`
      );
    }

    const scheduledWindows: { start: number; end: number; name: string }[] = [];
    for (const act of day.activities) {
      if (act.estimatedCost?.amount !== undefined && act.estimatedCost.amount !== null && act.estimatedCost.amount < 0) {
        errors.push(`Activity "${act.name}" has a negative cost.`);
      }

      if (act.schedule?.startTime && act.schedule?.endTime) {
        const start = parseMinutes(act.schedule.startTime);
        const end = parseMinutes(act.schedule.endTime);
        if (start === null || end === null || end <= start) {
          errors.push(
            `Day ${day.dayNumber} activity "${act.name}" has invalid start/end schedule (${act.schedule.startTime}–${act.schedule.endTime}).`
          );
        } else {
          for (const prev of scheduledWindows) {
            if (start < prev.end && end > prev.start) {
              errors.push(
                `Day ${day.dayNumber} has overlapping activities: "${prev.name}" and "${act.name}".`
              );
            }
          }
          scheduledWindows.push({ start, end, name: act.name });
        }
      }
    }
  });

  // Mandatory destination inclusion in known destination mode
  if (request.mode === "known") {
    const combinedText = [
      ...raw.destinationSequence,
      ...raw.days.map((d) => d.primaryDestination),
      ...raw.days.map((d) => d.title),
    ]
      .join(" ")
      .toLowerCase();

    for (const dest of request.destinations) {
      if (dest.isMandatory && !combinedText.includes(dest.name.toLowerCase())) {
        errors.push(
          `Mandatory destination "${dest.name}" is missing from the generated itinerary.`
        );
      }
    }
  }

  // Round-trip return check
  if (request.journeyType === "round-trip" && request.mode === "known") {
    const lastDay = raw.days[raw.days.length - 1];
    const lastDayText = [
      lastDay?.title || "",
      ...(lastDay?.activities.map((a) => `${a.name} ${a.description} ${a.location}`) || []),
      ...raw.transportationRequirements.notes,
      ...raw.destinationSequence,
    ]
      .join(" ")
      .toLowerCase();

    const originTokens = request.origin.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const mentionsReturn =
      lastDayText.includes("return") ||
      lastDayText.includes("back to") ||
      originTokens.some((token) => lastDayText.includes(token));

    if (!mentionsReturn) {
      errors.push(
        `Round-trip journey must include return travel to origin "${request.origin.name}" on the final day.`
      );
    }
  }

  // Driving-hour limit check when route duration data exists
  const maxDriveHrs = Number(
    request.transport?.vehicleDetails?.maxDrivingHoursPerDay
  );
  if (
    Number.isFinite(maxDriveHrs) &&
    maxDriveHrs > 0 &&
    context.routeEstimatedDrivingHours !== null
  ) {
    const totalExpectedDriving =
      request.journeyType === "round-trip"
        ? context.routeEstimatedDrivingHours * 2
        : context.routeEstimatedDrivingHours;
    if (totalExpectedDriving > maxDriveHrs * request.dates.computedDays) {
      errors.push(
        `Estimated route driving (${totalExpectedDriving} hrs) exceeds daily driving limit (${maxDriveHrs} hrs/day × ${request.dates.computedDays} days).`
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const curatedNameSet = new Set(
    context.curatedDestinations.map((d) => d.name.toLowerCase())
  );

  const avgPerPersonPerDay =
    budgetBreakdown.estimatedTotalPerPersonCost !== null
      ? Math.round(
          budgetBreakdown.estimatedTotalPerPersonCost /
            request.dates.computedDays
        )
      : null;
  const avgGroupPerDay =
    budgetBreakdown.estimatedTotalGroupCost !== null
      ? Math.round(
          budgetBreakdown.estimatedTotalGroupCost / request.dates.computedDays
        )
      : null;

  const days = raw.days.map((day, dayIdx) => {
    const isCuratedPrimary = curatedNameSet.has(
      day.primaryDestination.trim().toLowerCase()
    );
    const activityVerification: VerificationStatus =
      context.unavailableProviders.includes("GooglePlacesProvider")
        ? isCuratedPrimary
          ? "curated_partial"
          : "unverified_ai_estimate"
        : "curated_partial";

    return {
      ...day,
      activities: day.activities.map((act, actIdx) => ({
        ...act,
        id: act.id || `day-${dayIdx + 1}-act-${actIdx + 1}`,
        verificationStatus: activityVerification,
      })),
      estimatedDailyExpenses: {
        groupAmount: avgGroupPerDay,
        perPersonAmount: avgPerPersonPerDay,
        currency: budgetBreakdown.currency,
        breakdownNote:
          avgPerPersonPerDay !== null
            ? "Derived from deterministic backend budget breakdown."
            : "Partial or unknown daily total because external transit/activity costs are unavailable.",
      },
    };
  });

  const itinerary: GeneratedItinerary = {
    title: raw.title,
    summary: raw.summary,
    totalDurationDays: raw.totalDurationDays,
    travellerCount: raw.travellerCount,
    destinationSequence: raw.destinationSequence,
    days,
    transportationRequirements: {
      ...raw.transportationRequirements,
      drivingHoursPerDayLimit:
        Number.isFinite(maxDriveHrs) && maxDriveHrs > 0 ? maxDriveHrs : null,
    },
    overnightStayRecommendations: raw.overnightStayRecommendations,
    estimatedDailyExpensesSummary: {
      currency: budgetBreakdown.currency,
      averagePerPersonPerDay: avgPerPersonPerDay,
      averageGroupPerDay: avgGroupPerDay,
      note: budgetBreakdown.hasUnknownCosts
        ? `Includes unknown cost categories (${budgetBreakdown.unknownCategories.join(
            ", "
          )}); external fare/route providers are not configured.`
        : "Calculated deterministically by backend budget engine.",
    },
    budgetBreakdown,
    recommendations: raw.recommendations,
    alternativeActivities: raw.alternativeActivities,
    travelAdvisories: raw.travelAdvisories,
    packingChecklist: raw.packingChecklist,
    assumptions: Array.from(
      new Set([
        ...raw.assumptions,
        ...context.providerNotes.slice(0, 4),
      ])
    ),
    limitations: Array.from(
      new Set([
        ...raw.limitations,
        "Exact opening hours, live ticket fares, weather, and road conditions are not verified without external providers.",
      ])
    ),
    structuralValidation: {
      valid: true,
      checkedAt: new Date().toISOString(),
    },
    factualVerification: {
      status: context.curatedDestinations.length > 0 ? "partial" : "unverified",
      unavailableProviders: context.unavailableProviders,
      note:
        context.unavailableProviders.length > 0
          ? `External providers unavailable (${context.unavailableProviders.join(
              ", "
            )}). Verify live timings, permits, and transport schedules before travel.`
          : "Partially cross-checked with curated destination metadata.",
    },
    schemaVersion: ITINERARY_SCHEMA_VERSION,
    promptVersion,
  };

  return { valid: true, errors: [], itinerary };
}
