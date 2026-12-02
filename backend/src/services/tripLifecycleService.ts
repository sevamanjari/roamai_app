import crypto from "node:crypto";
import { HttpError } from "../middleware/errorHandler.js";
import type { StoredItineraryRecord } from "../repositories/plannerRepository.js";
import type {
  CompletedTripSnapshot,
  CurrencyCode,
  ExpenseCategoryDTO,
  ExpenseSettlementDTO,
  GeneratedItinerary,
  ItineraryUserState,
  ManagedTripSummaryDTO,
  OngoingTripSnapshot,
  TravelStatisticsDTO,
  TripBudgetDTO,
  TripExpenseDTO,
  TripFilterCategory,
  TripLifecycleStatus,
  TripParticipantDTO,
  TripPlanningRequest,
  TripSortOption,
  TripSuggestedTransition,
} from "../types/shared.js";
import { computeFinancialDashboard } from "./financialEngine.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayDateInTimezone(timezone?: string | null): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : "Asia/Kolkata";
  try {
    // en-CA formats reliably as YYYY-MM-DD
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (DATE_PATTERN.test(formatted)) {
      return formatted;
    }
  } catch {
    // Invalid timezone falls back to UTC safely
  }
  return new Date().toISOString().slice(0, 10);
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00.000Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00.000Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / DAY_MS);
}

export function validateLifecycleTransition(params: {
  currentStatus: TripLifecycleStatus;
  action: "start" | "complete" | "cancel" | "reopen_planned" | "select_day";
  totalDays: number;
  selectedDay?: number;
}): void {
  const { currentStatus, action, totalDays, selectedDay } = params;

  switch (action) {
    case "start":
      if (currentStatus === "ongoing") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Trip journey is already ongoing."
        );
      }
      if (currentStatus === "cancelled") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Cancelled trips must be reopened to Planned before starting."
        );
      }
      if (currentStatus === "completed") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Completed trips cannot be restarted directly. Reopen or duplicate the trip instead."
        );
      }
      return;

    case "complete":
      if (currentStatus === "completed") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Trip is already marked as completed."
        );
      }
      if (currentStatus === "cancelled") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Cancelled trips cannot be marked as completed."
        );
      }
      return;

    case "cancel":
      if (currentStatus === "cancelled") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Trip is already cancelled."
        );
      }
      if (currentStatus === "completed") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Completed trips cannot be cancelled."
        );
      }
      return;

    case "reopen_planned":
      if (currentStatus === "planned") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Trip is already in planned status."
        );
      }
      return;

    case "select_day":
      if (currentStatus !== "ongoing") {
        throw new HttpError(
          409,
          "INVALID_LIFECYCLE_TRANSITION",
          "Current travel day can only be changed while a trip is ongoing."
        );
      }
      if (
        selectedDay === undefined ||
        selectedDay < 1 ||
        selectedDay > Math.max(1, totalDays)
      ) {
        throw new HttpError(
          400,
          "INVALID_TRAVEL_DAY",
          `Selected day must be between 1 and ${Math.max(1, totalDays)}.`
        );
      }
      return;
  }
}

export function buildManagedTripSummary(params: {
  record: StoredItineraryRecord;
  userState: ItineraryUserState;
  financeState?: {
    budget: TripBudgetDTO;
    categories: ExpenseCategoryDTO[];
    participants: TripParticipantDTO[];
    expenses: TripExpenseDTO[];
    settlements: ExpenseSettlementDTO[];
  };
  timezoneOverride?: string;
}): ManagedTripSummaryDTO {
  const { record, userState, financeState } = params;
  const { itinerary, tripRequest } = record;
  const tz = params.timezoneOverride || userState.timezone || "Asia/Kolkata";
  const todayTz = getTodayDateInTimezone(tz);

  const lifecycle = userState.lifecycleStatus ?? "planned";
  const customTitle = userState.customTitle?.trim();
  const title = customTitle && customTitle.length > 0 ? customTitle : itinerary.title;

  const isFixedDates =
    tripRequest.dates.dateMode === "fixed" && Boolean(tripRequest.dates.startDate);
  const startDate = isFixedDates ? tripRequest.dates.startDate ?? null : null;
  const endDate = isFixedDates ? tripRequest.dates.endDate ?? null : null;

  const startsInDays =
    startDate !== null ? diffCalendarDays(todayTz, startDate) : null;

  const isUpcoming =
    lifecycle === "planned" &&
    (startDate !== null ? startDate >= todayTz : false);

  let suggestedTransition: TripSuggestedTransition | null = null;
  if (lifecycle === "planned" && startDate !== null) {
    if (endDate !== null && todayTz > endDate) {
      suggestedTransition = "confirm_complete";
    } else if (todayTz >= startDate) {
      suggestedTransition = "confirm_start";
    }
  } else if (
    lifecycle === "ongoing" &&
    endDate !== null &&
    todayTz > endDate
  ) {
    suggestedTransition = "confirm_complete";
  }

  // Activity progress
  let completed = 0;
  let skipped = 0;
  let total = 0;
  for (const day of itinerary.days) {
    for (const act of day.activities) {
      total += 1;
      const st = userState.activityProgress[act.id] ?? "pending";
      if (st === "completed") completed += 1;
      else if (st === "skipped") skipped += 1;
    }
  }

  let actualExpensesMinor = 0;
  let remainingBudgetMinor: number | null = null;
  let allocatedBudgetMinor: number | null = null;

  if (financeState) {
    const { dashboard } = computeFinancialDashboard({
      budget: financeState.budget,
      itinerary: record.originalItinerary ?? itinerary,
      categories: financeState.categories,
      participants: financeState.participants,
      expenses: financeState.expenses,
    });
    actualExpensesMinor = dashboard.actualTotalMinor;
    remainingBudgetMinor = dashboard.remainingBudgetMinor;
    allocatedBudgetMinor = dashboard.totalAllocatedBudgetMinor;
  }

  const totalDays = Math.max(1, itinerary.totalDurationDays);
  let ongoingSummary: OngoingTripSnapshot | null = null;

  if (lifecycle === "ongoing") {
    const calendarDayNumber =
      startDate !== null
        ? Math.max(1, Math.min(totalDays, diffCalendarDays(startDate, todayTz) + 1))
        : null;
    const currentDayNumber = Math.max(
      1,
      Math.min(
        totalDays,
        userState.selectedCurrentDay ?? calendarDayNumber ?? 1
      )
    );
    const activeDayObj =
      itinerary.days.find((d) => d.dayNumber === currentDayNumber) ??
      itinerary.days[0];

    let nextPendingActivity: OngoingTripSnapshot["nextPendingActivity"] = null;
    const orderedDaysToScan = [
      ...(activeDayObj ? [activeDayObj] : []),
      ...itinerary.days.filter((d) => d.dayNumber > currentDayNumber),
    ];
    for (const day of orderedDaysToScan) {
      const pending = day.activities.find(
        (a) => (userState.activityProgress[a.id] ?? "pending") === "pending"
      );
      if (pending) {
        const sched =
          pending.schedule?.startTime && pending.schedule?.endTime
            ? `${pending.schedule.startTime}–${pending.schedule.endTime}`
            : pending.schedule?.period;
        nextPendingActivity = {
          id: pending.id,
          name: pending.name,
          ...(sched ? { scheduleLabel: sched } : {}),
        };
        break;
      }
    }

    ongoingSummary = {
      currentDayNumber,
      calendarDayNumber,
      currentDestination:
        activeDayObj?.primaryDestination ||
        itinerary.destinationSequence[0] ||
        "Destination",
      nextPendingActivity,
      completedActivities: completed,
      totalActivities: total,
      remainingBudgetMinor,
      allocatedBudgetMinor,
      currency: tripRequest.budget.currency,
    };
  }

  let completedSummary: CompletedTripSnapshot | null = null;
  if (lifecycle === "completed") {
    const originalGroupMinor =
      allocatedBudgetMinor ??
      (itinerary.budgetBreakdown.requestedGroupBudget
        ? Math.round(itinerary.budgetBreakdown.requestedGroupBudget * 100)
        : 0);
    completedSummary = {
      durationDays: totalDays,
      completedActivities: completed,
      totalActivities: total,
      // Explicitly recorded visited destinations only — never assume planned == visited!
      visitedDestinations: [...(userState.visitedDestinations ?? [])],
      actualExpensesMinor,
      originalBudgetMinor: originalGroupMinor,
      surplusOrShortfallMinor: originalGroupMinor - actualExpensesMinor,
      currency: tripRequest.budget.currency,
      completedAt: userState.completedAt ?? null,
    };
  }

  const regions = Array.from(
    new Set(
      tripRequest.destinations
        .map((d) => d.stateOrRegion)
        .filter((s): s is string => Boolean(s && s.trim()))
    )
  );
  const countries = Array.from(
    new Set(
      tripRequest.destinations
        .map((d) => d.country)
        .filter((c): c is string => Boolean(c && c.trim()))
    )
  );

  return {
    id: record.id,
    itineraryVersion: record.itineraryVersion ?? 1,
    title,
    destinations: [...itinerary.destinationSequence],
    regionLabel: regions.join(", "),
    countryLabel: countries.join(", "),
    startDate,
    endDate,
    preferredMonth:
      tripRequest.dates.dateMode === "flexible"
        ? tripRequest.dates.preferredMonth ?? null
        : null,
    dateMode: tripRequest.dates.dateMode,
    totalDurationDays: totalDays,
    travellerCount: itinerary.travellerCount,
    currency: tripRequest.budget.currency,
    estimatedGroupBudget: itinerary.budgetBreakdown.estimatedTotalGroupCost,
    lifecycleStatus: lifecycle,
    isUpcoming,
    startsInDays,
    suggestedTransition,
    isSaved: Boolean(userState.isSaved),
    isArchived: Boolean(userState.isArchived),
    dateRevalidationWarnings: [...(userState.dateRevalidationWarnings ?? [])],
    activityProgress: {
      completed,
      skipped,
      total,
    },
    ongoingSummary,
    completedSummary,
    createdAt: record.createdAt.toISOString(),
    updatedAt:
      userState.updatedAt > record.updatedAt.toISOString()
        ? userState.updatedAt
        : record.updatedAt.toISOString(),
  };
}

export function filterSortPaginateTrips(params: {
  summaries: ManagedTripSummaryDTO[];
  filter: TripFilterCategory;
  sort: TripSortOption;
  search?: string;
  page: number;
  limit: number;
}) {
  const { summaries, filter, sort, page, limit } = params;
  const query = params.search?.trim().toLowerCase() ?? "";

  const filtered = summaries.filter((item) => {
    if (filter === "archived") {
      if (!item.isArchived) return false;
    } else {
      // Exclude archived trips from all default views
      if (item.isArchived) return false;

      if (filter === "upcoming") {
        if (!item.isUpcoming) return false;
      } else if (filter === "ongoing") {
        if (item.lifecycleStatus !== "ongoing") return false;
      } else if (filter === "completed") {
        if (item.lifecycleStatus !== "completed") return false;
      } else if (filter === "saved") {
        if (!item.isSaved) return false;
      } else if (filter === "drafts") {
        // Drafts are listed separately from local/synced draft store
        return false;
      }
    }

    if (query) {
      const haystack = [
        item.title,
        ...item.destinations,
        item.regionLabel,
        item.countryLabel,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  const sorted = filtered.slice().sort((a, b) => {
    // Always prioritize ongoing journeys at top of the default 'all' list
    if (filter === "all" && sort === "updated_desc") {
      const aOngoing = a.lifecycleStatus === "ongoing" ? 1 : 0;
      const bOngoing = b.lifecycleStatus === "ongoing" ? 1 : 0;
      if (aOngoing !== bOngoing) return bOngoing - aOngoing;
    }

    switch (sort) {
      case "departure_asc": {
        if (a.startDate && b.startDate) {
          return a.startDate.localeCompare(b.startDate);
        }
        if (a.startDate) return -1;
        if (b.startDate) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      case "created_desc":
        return b.createdAt.localeCompare(a.createdAt);
      case "completed_desc": {
        const aComp = a.completedSummary?.completedAt ?? "";
        const bComp = b.completedSummary?.completedAt ?? "";
        if (aComp !== bComp) return bComp.localeCompare(aComp);
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      case "updated_desc":
      default: {
        const cmp = b.updatedAt.localeCompare(a.updatedAt);
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      }
    }
  });

  const total = sorted.length;
  const startIdx = (page - 1) * limit;
  const items = sorted.slice(startIdx, startIdx + limit);
  const hasMore = startIdx + items.length < total;

  return {
    items,
    total,
    page,
    limit,
    hasMore,
  };
}

export function computeTravelStatistics(
  summaries: ManagedTripSummaryDTO[],
  details?: {
    records?: StoredItineraryRecord[];
    stateMap?: Map<string, ItineraryUserState>;
    financeMap?: Map<
      string,
      { budget: TripBudgetDTO; expenses: TripExpenseDTO[] }
    >;
  }
): TravelStatisticsDTO {
  let upcomingCount = 0;
  let ongoingCount = 0;
  let completedCount = 0;
  let savedCount = 0;
  let archivedCount = 0;
  let cancelledCount = 0;
  let totalRecordedSpendMinor = 0;
  let currency: CurrencyCode = "INR";
  const visitedSet = new Set<string>();
  let recordedTravelDays = 0;
  let completedActivitiesCount = 0;
  const currencyTotals = new Map<CurrencyCode, number>();

  for (const s of summaries) {
    if (s.isArchived) {
      archivedCount += 1;
    } else {
      if (s.isSaved) savedCount += 1;
      if (s.isUpcoming) upcomingCount += 1;
      if (s.lifecycleStatus === "ongoing") ongoingCount += 1;
      if (s.lifecycleStatus === "completed") completedCount += 1;
      if (s.lifecycleStatus === "cancelled") cancelledCount += 1;
    }

    if (s.lifecycleStatus === "completed") {
      recordedTravelDays += Math.max(0, s.totalDurationDays || 0);
    }

    if (s.completedSummary) {
      totalRecordedSpendMinor += s.completedSummary.actualExpensesMinor;
      currency = (s.completedSummary.currency as CurrencyCode) || currency;
      for (const dest of s.completedSummary.visitedDestinations) {
        visitedSet.add(dest);
      }
    }
  }

  if (details?.stateMap) {
    for (const st of details.stateMap.values()) {
      for (const status of Object.values(st.activityProgress ?? {})) {
        if (status === "completed") {
          completedActivitiesCount += 1;
        }
      }
    }
  }

  if (details?.financeMap) {
    for (const fin of details.financeMap.values()) {
      const cur = (fin.budget?.currency || "INR") as CurrencyCode;
      for (const exp of fin.expenses ?? []) {
        const expCur = (exp.currency || cur) as CurrencyCode;
        if (exp.amountMinor > 0) {
          currencyTotals.set(
            expCur,
            (currencyTotals.get(expCur) ?? 0) + exp.amountMinor
          );
        }
      }
    }
  } else if (totalRecordedSpendMinor > 0) {
    currencyTotals.set(currency, totalRecordedSpendMinor);
  }

  const expensesByCurrency = Array.from(currencyTotals.entries()).map(
    ([cur, totalMinor]) => ({ currency: cur, totalMinor })
  );
  const hasMixedCurrencies = expensesByCurrency.length > 1;
  if (expensesByCurrency.length === 1 && !totalRecordedSpendMinor) {
    currency = expensesByCurrency[0].currency;
    totalRecordedSpendMinor = expensesByCurrency[0].totalMinor;
  }

  const visitedDestinations = Array.from(visitedSet);
  return {
    totalTrips: summaries.filter((s) => !s.isArchived).length,
    upcomingCount,
    ongoingCount,
    completedCount,
    savedCount,
    archivedCount,
    cancelledCount,
    totalRecordedSpendMinor,
    currency,
    visitedDestinationsCount: visitedDestinations.length,
    visitedDestinations,
    recordedTravelDays,
    completedActivitiesCount,
    expensesByCurrency,
    hasMixedCurrencies,
    actualRecordedDistanceKm: null,
    actualDistanceNote:
      "Actual distance travelled is not tracked (route distances remain pre-trip estimates).",
  };
}

export function evaluateDateUpdateImpact(params: {
  record: StoredItineraryRecord;
  dateMode: "fixed" | "flexible";
  startDate?: string | null;
  endDate?: string | null;
  preferredMonth?: string | null;
  flexibleDays?: number;
}): {
  nextRequest: TripPlanningRequest;
  warnings: string[];
} {
  const nextRequest = JSON.parse(
    JSON.stringify(params.record.tripRequest)
  ) as TripPlanningRequest;
  const warnings: string[] = [];

  if (params.dateMode === "fixed" && params.startDate && params.endDate) {
    const spanDays = diffCalendarDays(params.startDate, params.endDate) + 1;
    if (spanDays < 1 || spanDays > 30) {
      throw new HttpError(
        400,
        "INVALID_DATE_RANGE",
        "End date must be on or after start date (max 30 days)."
      );
    }

    const itineraryDays = params.record.itinerary.totalDurationDays;
    if (spanDays !== itineraryDays) {
      warnings.push(
        `Updated date range spans ${spanDays} day(s), while the saved itinerary schedule still covers ${itineraryDays} day(s). Use RoamAI Assistant if you want to extend or shorten activities.`
      );
    }

    const oldMonth = nextRequest.dates.startDate?.slice(5, 7);
    const newMonth = params.startDate.slice(5, 7);
    if (oldMonth && oldMonth !== newMonth) {
      warnings.push(
        "Travel month changed; seasonal weather, road accessibility, and peak-season pricing assumptions require revalidation."
      );
    }

    nextRequest.dates = {
      dateMode: "fixed",
      startDate: params.startDate,
      endDate: params.endDate,
      flexibleDays: spanDays,
      preferredMonth: nextRequest.dates.preferredMonth ?? null,
      computedDays: itineraryDays,
    };
  } else {
    const oldPref = nextRequest.dates.preferredMonth ?? "";
    const newPref = params.preferredMonth ?? "";
    if (oldPref && newPref && oldPref !== newPref) {
      warnings.push(
        `Preferred season changed from ${oldPref} to ${newPref}; seasonal advisories and rates require revalidation.`
      );
    }

    nextRequest.dates = {
      dateMode: "flexible",
      startDate: "",
      endDate: "",
      flexibleDays: params.flexibleDays ?? params.record.itinerary.totalDurationDays,
      preferredMonth: params.preferredMonth ?? nextRequest.dates.preferredMonth,
      computedDays: params.record.itinerary.totalDurationDays,
    };
  }

  warnings.push(
    "Dates updated without regenerating itinerary. Route timings and cost estimates were kept intact for manual review."
  );

  return { nextRequest, warnings };
}

export function buildDuplicatedTripPayload(params: {
  source: StoredItineraryRecord;
  sourceState: ItineraryUserState;
  customTitle?: string;
  copyPersonalNotes?: boolean;
}): {
  nextRequest: TripPlanningRequest;
  nextItinerary: GeneratedItinerary;
  remappedNotes: Record<string, string>;
  newCustomTitle: string;
  revalidationWarnings: string[];
} {
  const { source, sourceState, customTitle, copyPersonalNotes } = params;
  const suffix = crypto.randomUUID().slice(0, 6);

  const nextRequest = JSON.parse(
    JSON.stringify(source.tripRequest)
  ) as TripPlanningRequest;
  nextRequest.requestId = `req-dup-${suffix}-${Date.now()}`;
  nextRequest.createdAt = new Date().toISOString();
  nextRequest.destinations = nextRequest.destinations.map((d, idx) => ({
    ...d,
    id: `dest-${suffix}-${idx + 1}`,
  }));
  // Reset fixed dates cleanly while keeping duration intact
  nextRequest.dates = {
    dateMode: "flexible",
    startDate: "",
    endDate: "",
    flexibleDays: source.itinerary.totalDurationDays,
    preferredMonth: nextRequest.dates.preferredMonth,
    computedDays: source.itinerary.totalDurationDays,
  };

  const nextItinerary = JSON.parse(
    JSON.stringify(source.itinerary)
  ) as GeneratedItinerary;
  delete nextItinerary.id;

  const baseTitle =
    sourceState.customTitle?.trim() || source.itinerary.title;
  const resolvedTitle =
    customTitle && customTitle.trim().length > 0
      ? customTitle.trim()
      : `Copy of ${baseTitle}`.slice(0, 155);
  nextItinerary.title = resolvedTitle;

  const remappedNotes: Record<string, string> = {};
  nextItinerary.days = nextItinerary.days.map((day) => ({
    ...day,
    activities: day.activities.map((act, idx) => {
      const oldId = act.id;
      const newId = `act-${suffix}-${day.dayNumber}-${idx + 1}`;
      if (copyPersonalNotes && sourceState.activityNotes[oldId]) {
        remappedNotes[newId] = sourceState.activityNotes[oldId];
      }
      return {
        ...act,
        id: newId,
      };
    }),
  }));

  const revalidationWarnings = [
    "Dates were reset upon duplication. Seasonal advisories, opening hours, and budget/route estimates require revalidation before departure.",
  ];

  return {
    nextRequest,
    nextItinerary,
    remappedNotes,
    newCustomTitle: resolvedTitle,
    revalidationWarnings,
  };
}
