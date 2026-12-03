import { HttpError } from "../middleware/errorHandler.js";
import type {
  BudgetCategoryAllocation,
  BudgetCategoryKey,
  BudgetThresholdAlertDTO,
  CategoryComparisonDTO,
  CurrencyCode,
  DayComparisonDTO,
  ExpenseCategoryDTO,
  ExpenseSettlementDTO,
  ExpenseShareAllocation,
  ExpenseSplitMethod,
  FinancialDashboardSummaryDTO,
  GeneratedItinerary,
  ItineraryRouteRecord,
  ParticipantBalanceDTO,
  RoadTripCostAssumptions,
  SettlementSuggestionDTO,
  TripBudgetDTO,
  TripExpenseDTO,
  TripParticipantDTO,
  TripPlanningRequest,
} from "../types/shared.js";

export const MINOR_UNIT_SCALE = 100;

const INDICATIVE_FUEL_PRICE_INR: Record<string, number> = {
  petrol: 102,
  diesel: 92,
  cng: 85,
  hybrid: 102,
};

export function toMinorUnits(majorAmount: number): number {
  return Math.round(majorAmount * MINOR_UNIT_SCALE);
}

export function computeRoadTripCosts(
  assumptions: Omit<
    RoadTripCostAssumptions,
    "estimatedFuelUnits" | "estimatedFuelCostMinor"
  >
): RoadTripCostAssumptions {
  const vehicles = Math.max(1, assumptions.vehicleCount || 1);
  let estimatedFuelUnits: number | null = null;
  let estimatedFuelCostMinor: number | null = null;

  if (assumptions.distanceKm !== null && assumptions.distanceKm >= 0) {
    if (assumptions.isElectric) {
      // Approx 0.15 kWh/km if no custom EV efficiency; fuelPriceMinor can hold kWh tariff
      const eff =
        assumptions.evEfficiencyKmPerKwh && assumptions.evEfficiencyKmPerKwh > 0
          ? assumptions.evEfficiencyKmPerKwh
          : 6.5; // km per kWh
      estimatedFuelUnits = Number(
        ((assumptions.distanceKm / eff) * vehicles).toFixed(2)
      );
      if (assumptions.fuelPriceMinor !== null && assumptions.fuelPriceMinor >= 0) {
        estimatedFuelCostMinor = Math.round(
          estimatedFuelUnits * assumptions.fuelPriceMinor
        );
      }
    } else if (
      assumptions.mileageKmPerUnit !== null &&
      assumptions.mileageKmPerUnit > 0
    ) {
      estimatedFuelUnits = Number(
        (
          (assumptions.distanceKm / assumptions.mileageKmPerUnit) *
          vehicles
        ).toFixed(2)
      );
      if (assumptions.fuelPriceMinor !== null && assumptions.fuelPriceMinor >= 0) {
        estimatedFuelCostMinor = Math.round(
          estimatedFuelUnits * assumptions.fuelPriceMinor
        );
      }
    }
  }

  return {
    ...assumptions,
    vehicleCount: vehicles,
    estimatedFuelUnits,
    estimatedFuelCostMinor,
  };
}

export function createDefaultExpenseCategories(
  tripRequest: TripPlanningRequest
): ExpenseCategoryDTO[] {
  const includesTransport = tripRequest.budget.includesTransport;
  const includesAccommodation =
    tripRequest.budget.includesAccommodation &&
    tripRequest.budget.accommodationPreference !== "not-required";

  return [
    {
      categoryId: "transportation",
      name: "Transportation",
      parentCategoryId: null,
      iconKey: "car",
      isSystem: true,
      includedInBudget: includesTransport,
      sortOrder: 1,
    },
    {
      categoryId: "fuel",
      name: "Fuel & Charging",
      parentCategoryId: "transportation",
      iconKey: "fuel",
      isSystem: true,
      includedInBudget: includesTransport,
      sortOrder: 2,
    },
    {
      categoryId: "tolls_parking",
      name: "Tolls & Parking",
      parentCategoryId: "transportation",
      iconKey: "parking",
      isSystem: true,
      includedInBudget: includesTransport,
      sortOrder: 3,
    },
    {
      categoryId: "accommodation",
      name: "Accommodation",
      parentCategoryId: null,
      iconKey: "bed",
      isSystem: true,
      includedInBudget: includesAccommodation,
      sortOrder: 4,
    },
    {
      categoryId: "food",
      name: "Food & Drinks",
      parentCategoryId: null,
      iconKey: "utensils",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 5,
    },
    {
      categoryId: "activities",
      name: "Activities",
      parentCategoryId: null,
      iconKey: "ticket",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 6,
    },
    {
      categoryId: "shopping",
      name: "Shopping",
      parentCategoryId: null,
      iconKey: "bag",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 7,
    },
    {
      categoryId: "emergency",
      name: "Emergency Expenses",
      parentCategoryId: null,
      iconKey: "shield",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 8,
    },
    {
      categoryId: "miscellaneous",
      name: "Miscellaneous",
      parentCategoryId: null,
      iconKey: "tag",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 9,
    },
  ];
}

export function createInitialParticipants(
  tripRequest: TripPlanningRequest
): { participantId: string; name: string; isOwner: boolean }[] {
  const count = Math.max(1, tripRequest.travellers.totalTravellers || 1);
  const out: { participantId: string; name: string; isOwner: boolean }[] = [
    {
      participantId: "part-owner",
      name: "You (Organizer)",
      isOwner: true,
    },
  ];
  for (let i = 2; i <= count; i += 1) {
    out.push({
      participantId: `part-${i}`,
      name: `Traveller ${i}`,
      isOwner: false,
    });
  }
  return out;
}

export function buildCategoryAllocationsFromAI(
  itinerary: GeneratedItinerary,
  categories: ExpenseCategoryDTO[]
): { allocations: BudgetCategoryAllocation[]; emergencyReserveMinor: number } {
  const mapAiToCat = (aiCat: BudgetCategoryKey): string =>
    aiCat === "emergency_reserve" ? "emergency" : aiCat;

  const byCat = new Map<string, number>();
  for (const item of itinerary.budgetBreakdown.items) {
    const cid = mapAiToCat(item.category);
    byCat.set(
      cid,
      item.includedInBudget && typeof item.groupAmount === "number"
        ? toMinorUnits(item.groupAmount)
        : 0
    );
  }

  const emergencyReserveMinor = byCat.get("emergency") ?? 0;
  const allocations = categories.map((cat) => ({
    categoryId: cat.categoryId,
    allocatedMinor: byCat.get(cat.categoryId) ?? 0,
  }));

  return { allocations, emergencyReserveMinor };
}

export function buildInitialTripBudget(params: {
  userId: string;
  itineraryId: string;
  tripRequest: TripPlanningRequest;
  itinerary: GeneratedItinerary;
  categories: ExpenseCategoryDTO[];
  routeRecord?: ItineraryRouteRecord | null;
}): Omit<TripBudgetDTO, "updatedAt"> {
  const { userId, itineraryId, tripRequest, itinerary, categories, routeRecord } =
    params;
  const currency = (itinerary.budgetBreakdown.currency || "INR") as CurrencyCode;
  const totalBudgetMinor = toMinorUnits(
    itinerary.budgetBreakdown.requestedGroupBudget
  );

  const { allocations, emergencyReserveMinor } = buildCategoryAllocationsFromAI(
    itinerary,
    categories
  );

  const verifiedDistKm =
    routeRecord?.totalDistanceMeters !== null &&
    routeRecord?.totalDistanceMeters !== undefined
      ? Math.round(routeRecord.totalDistanceMeters / 1000)
      : null;

  const vehicleDetails = tripRequest.transport?.vehicleDetails ?? {};
  const fuelType = vehicleDetails.fuelType || "petrol";
  const isElectric = fuelType === "electric";
  const parsedMileage = Number(vehicleDetails.mileageKmPerUnit);
  const mileageKmPerUnit =
    Number.isFinite(parsedMileage) && parsedMileage > 0 ? parsedMileage : null;

  const indicativeFuelUnitMajor =
    !isElectric && currency === "INR"
      ? INDICATIVE_FUEL_PRICE_INR[fuelType] ?? INDICATIVE_FUEL_PRICE_INR.petrol
      : isElectric && currency === "INR"
        ? 14 // ~INR 14/kWh DC/home blend
        : null;

  const providerTollSumMajor = routeRecord?.segments.reduce(
    (sum, s) =>
      typeof s.tollEstimate?.amount === "number" ? sum + s.tollEstimate.amount : sum,
    0
  );
  const hasProviderTolls = Boolean(
    routeRecord?.segments.some((s) => typeof s.tollEstimate?.amount === "number")
  );

  const roadTripAssumptions = computeRoadTripCosts({
    distanceKm: verifiedDistKm,
    distanceSource: verifiedDistKm !== null ? "provider" : "unavailable",
    mileageKmPerUnit,
    fuelPriceMinor:
      indicativeFuelUnitMajor !== null
        ? toMinorUnits(indicativeFuelUnitMajor)
        : null,
    fuelPriceSource:
      indicativeFuelUnitMajor !== null ? "estimated" : "unavailable",
    vehicleCount: 1,
    isElectric,
    evEfficiencyKmPerKwh: isElectric ? 6.5 : null,
    tollEstimateMinor: hasProviderTolls
      ? toMinorUnits(providerTollSumMajor ?? 0)
      : null,
    tollSource: hasProviderTolls ? "provider" : "unavailable",
    parkingEstimateMinor: null,
    parkingSource: "unavailable",
  });

  return {
    userId,
    itineraryId,
    currency,
    minorUnitScale: MINOR_UNIT_SCALE,
    totalBudgetMinor,
    emergencyReserveMinor,
    categoryAllocations: allocations,
    roadTripAssumptions,
    alertsConfig: {
      enabled: true,
      thresholds: [50, 80, 100],
      triggeredThresholds: [],
    },
    version: 1,
  };
}

/**
 * Deterministic minor-unit share computation with strict invariant validation:
 * sum(shares.amountMinor) === expenseAmountMinor.
 */
export function computeAndValidateShares(params: {
  amountMinor: number;
  splitMethod: ExpenseSplitMethod;
  participantIds?: string[];
  exactShares?: { participantId: string; amountMinor: number }[];
  percentageShares?: { participantId: string; percentage: number }[];
  validParticipantIds: Set<string>;
}): ExpenseShareAllocation[] {
  const { amountMinor, splitMethod, validParticipantIds } = params;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new HttpError(
      400,
      "INVALID_EXPENSE_AMOUNT",
      "Expense amount must be a positive integer in minor currency units."
    );
  }

  switch (splitMethod) {
    case "equal": {
      const uniqueIds = Array.from(new Set(params.participantIds ?? []));
      if (uniqueIds.length === 0) {
        throw new HttpError(
          400,
          "INVALID_PARTICIPANTS",
          "Select at least one participant for equal splitting."
        );
      }
      for (const id of uniqueIds) {
        if (!validParticipantIds.has(id)) {
          throw new HttpError(
            400,
            "UNKNOWN_PARTICIPANT",
            `Participant "${id}" does not belong to this trip.`
          );
        }
      }
      const n = uniqueIds.length;
      const base = Math.floor(amountMinor / n);
      const remainder = amountMinor % n;
      return uniqueIds.map((participantId, idx) => ({
        participantId,
        amountMinor: base + (idx < remainder ? 1 : 0),
      }));
    }

    case "personal": {
      const ids = Array.from(new Set(params.participantIds ?? []));
      if (ids.length !== 1) {
        throw new HttpError(
          400,
          "INVALID_PERSONAL_BENEFICIARY",
          "Personal expenses must select exactly one beneficiary participant."
        );
      }
      if (!validParticipantIds.has(ids[0])) {
        throw new HttpError(
          400,
          "UNKNOWN_PARTICIPANT",
          `Participant "${ids[0]}" does not belong to this trip.`
        );
      }
      return [{ participantId: ids[0], amountMinor }];
    }

    case "exact": {
      const items = params.exactShares ?? [];
      if (items.length === 0) {
        throw new HttpError(
          400,
          "INVALID_SPLIT_SHARES",
          "Exact split requires share amounts per participant."
        );
      }
      const seen = new Set<string>();
      let sum = 0;
      const normalized: ExpenseShareAllocation[] = [];
      for (const entry of items) {
        if (seen.has(entry.participantId)) {
          throw new HttpError(
            400,
            "DUPLICATE_SPLIT_PARTICIPANT",
            "Each participant can appear only once in exact shares."
          );
        }
        seen.add(entry.participantId);
        if (!validParticipantIds.has(entry.participantId)) {
          throw new HttpError(
            400,
            "UNKNOWN_PARTICIPANT",
            `Participant "${entry.participantId}" does not belong to this trip.`
          );
        }
        if (!Number.isInteger(entry.amountMinor) || entry.amountMinor < 0) {
          throw new HttpError(
            400,
            "INVALID_SPLIT_AMOUNT",
            "Exact shares must be non-negative integer minor units."
          );
        }
        sum += entry.amountMinor;
        normalized.push({
          participantId: entry.participantId,
          amountMinor: entry.amountMinor,
        });
      }
      if (sum !== amountMinor) {
        throw new HttpError(
          400,
          "INVALID_SPLIT_SUM",
          `Exact shares sum (${sum}) must equal total expense amount (${amountMinor}).`
        );
      }
      return normalized.filter((s) => s.amountMinor > 0);
    }

    case "percentage": {
      const items = params.percentageShares ?? [];
      if (items.length === 0) {
        throw new HttpError(
          400,
          "INVALID_SPLIT_SHARES",
          "Percentage split requires percentages per participant."
        );
      }
      const seen = new Set<string>();
      let totalBps = 0;
      const bpsEntries = items.map((entry) => {
        if (seen.has(entry.participantId)) {
          throw new HttpError(
            400,
            "DUPLICATE_SPLIT_PARTICIPANT",
            "Each participant can appear only once in percentage shares."
          );
        }
        seen.add(entry.participantId);
        if (!validParticipantIds.has(entry.participantId)) {
          throw new HttpError(
            400,
            "UNKNOWN_PARTICIPANT",
            `Participant "${entry.participantId}" does not belong to this trip.`
          );
        }
        if (
          !Number.isFinite(entry.percentage) ||
          entry.percentage < 0 ||
          entry.percentage > 100
        ) {
          throw new HttpError(
            400,
            "INVALID_PERCENTAGE",
            "Percentages must be between 0 and 100."
          );
        }
        const bps = Math.round(entry.percentage * 100);
        totalBps += bps;
        return {
          participantId: entry.participantId,
          percentage: Number((bps / 100).toFixed(2)),
          bps,
        };
      });

      if (totalBps !== 10000) {
        throw new HttpError(
          400,
          "INVALID_PERCENTAGE_SUM",
          `Percentage shares must total 100% (currently ${(totalBps / 100).toFixed(
            2
          )}%).`
        );
      }

      // Deterministic largest-remainder rounding in minor units
      const tentative = bpsEntries.map((item, idx) => {
        const numerator = amountMinor * item.bps;
        const floored = Math.floor(numerator / 10000);
        const remainder = numerator % 10000;
        return {
          ...item,
          idx,
          floored,
          remainder,
        };
      });

      let leftover =
        amountMinor - tentative.reduce((sum, x) => sum + x.floored, 0);
      const byLargestRemainder = tentative
        .slice()
        .sort((a, b) =>
          b.remainder !== a.remainder ? b.remainder - a.remainder : a.idx - b.idx
        );
      for (const item of byLargestRemainder) {
        if (leftover <= 0) break;
        item.floored += 1;
        leftover -= 1;
      }

      return tentative
        .sort((a, b) => a.idx - b.idx)
        .filter((x) => x.floored > 0)
        .map((x) => ({
          participantId: x.participantId,
          amountMinor: x.floored,
          percentage: x.percentage,
        }));
    }
  }
}

export function calculateParticipantBalances(
  participants: TripParticipantDTO[],
  expenses: TripExpenseDTO[],
  settlements: ExpenseSettlementDTO[]
): ParticipantBalanceDTO[] {
  const paidMap = new Map<string, number>();
  const allocMap = new Map<string, number>();
  const setPaidMap = new Map<string, number>();
  const setRecvMap = new Map<string, number>();

  for (const exp of expenses) {
    paidMap.set(
      exp.paidByParticipantId,
      (paidMap.get(exp.paidByParticipantId) ?? 0) + exp.amountMinor
    );
    for (const share of exp.shares) {
      allocMap.set(
        share.participantId,
        (allocMap.get(share.participantId) ?? 0) + share.amountMinor
      );
    }
  }

  for (const s of settlements) {
    setPaidMap.set(
      s.fromParticipantId,
      (setPaidMap.get(s.fromParticipantId) ?? 0) + s.amountMinor
    );
    setRecvMap.set(
      s.toParticipantId,
      (setRecvMap.get(s.toParticipantId) ?? 0) + s.amountMinor
    );
  }

  return participants.map((p) => {
    const totalPaidMinor = paidMap.get(p.participantId) ?? 0;
    const totalAllocatedMinor = allocMap.get(p.participantId) ?? 0;
    const settlementsPaidMinor = setPaidMap.get(p.participantId) ?? 0;
    const settlementsReceivedMinor = setRecvMap.get(p.participantId) ?? 0;
    // Paying a settlement reduces debt (increases net balance toward 0); receiving settlement reduces credit owed
    const netBalanceMinor =
      totalPaidMinor -
      totalAllocatedMinor +
      settlementsPaidMinor -
      settlementsReceivedMinor;

    return {
      participantId: p.participantId,
      name: p.name,
      isOwner: p.isOwner,
      totalPaidMinor,
      totalAllocatedMinor,
      settlementsPaidMinor,
      settlementsReceivedMinor,
      netBalanceMinor,
    };
  });
}

/**
 * Computes simplified deterministic settlement repayments in minor currency units.
 * First pairs exact offsetting amounts, then settles largest debtor -> largest creditor pairs.
 */
export function calculateSettlementSuggestions(
  balances: ParticipantBalanceDTO[]
): SettlementSuggestionDTO[] {
  const creditors = balances
    .filter((b) => b.netBalanceMinor > 0)
    .map((b) => ({
      participantId: b.participantId,
      name: b.name,
      remaining: b.netBalanceMinor,
    }))
    .sort((a, b) => b.remaining - a.remaining);

  const debtors = balances
    .filter((b) => b.netBalanceMinor < 0)
    .map((b) => ({
      participantId: b.participantId,
      name: b.name,
      remaining: Math.abs(b.netBalanceMinor),
    }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestions: SettlementSuggestionDTO[] = [];

  // Exact-amount pass reduces transfer count for clean 1-to-1 offsets
  for (const debtor of debtors) {
    if (debtor.remaining === 0) continue;
    const exactCreditor = creditors.find(
      (c) => c.remaining === debtor.remaining
    );
    if (exactCreditor) {
      suggestions.push({
        fromParticipantId: debtor.participantId,
        fromName: debtor.name,
        toParticipantId: exactCreditor.participantId,
        toName: exactCreditor.name,
        amountMinor: debtor.remaining,
      });
      exactCreditor.remaining = 0;
      debtor.remaining = 0;
    }
  }

  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const cred = creditors[ci];
    const debt = debtors[di];
    if (cred.remaining <= 0) {
      ci += 1;
      continue;
    }
    if (debt.remaining <= 0) {
      di += 1;
      continue;
    }
    const payMinor = Math.min(cred.remaining, debt.remaining);
    suggestions.push({
      fromParticipantId: debt.participantId,
      fromName: debt.name,
      toParticipantId: cred.participantId,
      toName: cred.name,
      amountMinor: payMinor,
    });
    cred.remaining -= payMinor;
    debt.remaining -= payMinor;
  }

  return suggestions;
}

export function computeFinancialDashboard(params: {
  budget: TripBudgetDTO;
  itinerary: GeneratedItinerary;
  categories: ExpenseCategoryDTO[];
  participants: TripParticipantDTO[];
  expenses: TripExpenseDTO[];
}): {
  dashboard: FinancialDashboardSummaryDTO;
  newlyTriggeredThresholds: number[];
} {
  const { budget, itinerary, categories, participants, expenses } = params;
  const participantCount = Math.max(1, participants.length);
  const aiBreakdown = itinerary.budgetBreakdown;

  const actualByCategory = new Map<string, number>();
  let actualTotalMinor = 0;
  for (const exp of expenses) {
    actualTotalMinor += exp.amountMinor;
    actualByCategory.set(
      exp.categoryId,
      (actualByCategory.get(exp.categoryId) ?? 0) + exp.amountMinor
    );
  }

  const aiMinorByCat = new Map<string, number | null>();
  for (const item of aiBreakdown.items) {
    const cid =
      item.category === "emergency_reserve" ? "emergency" : item.category;
    aiMinorByCat.set(
      cid,
      typeof item.groupAmount === "number" ? toMinorUnits(item.groupAmount) : null
    );
  }

  // Integrate road-trip assumptions cleanly into fuel & tolls comparison without overwriting AI snapshot
  const roadAssump = budget.roadTripAssumptions;
  if (
    roadAssump.estimatedFuelCostMinor !== null &&
    (aiMinorByCat.get("fuel") === null || aiMinorByCat.get("fuel") === undefined)
  ) {
    aiMinorByCat.set("fuel", roadAssump.estimatedFuelCostMinor);
  }
  const combinedTollParking =
    roadAssump.tollEstimateMinor !== null || roadAssump.parkingEstimateMinor !== null
      ? (roadAssump.tollEstimateMinor ?? 0) +
        (roadAssump.parkingEstimateMinor ?? 0)
      : null;

  const allocationMap = new Map<string, number>(
    budget.categoryAllocations.map((a) => [a.categoryId, a.allocatedMinor])
  );

  let categoryAllocatedSumMinor = 0;
  const categoryComparisons: CategoryComparisonDTO[] = categories.map((cat) => {
    const allocatedMinor = allocationMap.get(cat.categoryId) ?? 0;
    categoryAllocatedSumMinor += allocatedMinor;
    const actualMinor = actualByCategory.get(cat.categoryId) ?? 0;
    const remainingAllocatedMinor = allocatedMinor - actualMinor;
    const utilizationPercent =
      allocatedMinor > 0
        ? Math.round((actualMinor / allocatedMinor) * 100)
        : actualMinor > 0
          ? 100
          : 0;
    const isOverspent = allocatedMinor > 0 && actualMinor > allocatedMinor;

    let aiEstimatedMinor = aiMinorByCat.get(cat.categoryId) ?? null;
    if (cat.categoryId === "tolls_parking" && aiEstimatedMinor === null) {
      aiEstimatedMinor = combinedTollParking;
    }

    return {
      categoryId: cat.categoryId,
      name: cat.name,
      parentCategoryId: cat.parentCategoryId ?? null,
      iconKey: cat.iconKey,
      includedInBudget: cat.includedInBudget,
      aiEstimatedMinor,
      allocatedMinor,
      actualMinor,
      remainingAllocatedMinor,
      utilizationPercent,
      isOverspent,
    };
  });

  // Day-wise comparison
  const actualByDay = new Map<number, number>();
  for (const exp of expenses) {
    if (exp.dayNumber !== null && exp.dayNumber >= 1) {
      actualByDay.set(
        exp.dayNumber,
        (actualByDay.get(exp.dayNumber) ?? 0) + exp.amountMinor
      );
    }
  }
  const dayComparisons: DayComparisonDTO[] = itinerary.days.map((d) => {
    const actualSpentMinor = actualByDay.get(d.dayNumber) ?? 0;
    const estimatedDailyMinor =
      typeof d.estimatedDailyExpenses.groupAmount === "number"
        ? toMinorUnits(d.estimatedDailyExpenses.groupAmount)
        : null;
    return {
      dayNumber: d.dayNumber,
      estimatedDailyMinor,
      actualSpentMinor,
      perPersonActualMinor: Math.round(actualSpentMinor / participantCount),
    };
  });

  // AI subtotal without turning missing costs into zero
  const originalAiKnownSubtotalMinor = aiBreakdown.items.reduce(
    (sum, item) =>
      item.includedInBudget && typeof item.groupAmount === "number"
        ? sum + toMinorUnits(item.groupAmount)
        : sum,
    0
  );
  const originalAiEstimatedGroupMinor =
    typeof aiBreakdown.estimatedTotalGroupCost === "number"
      ? toMinorUnits(aiBreakdown.estimatedTotalGroupCost)
      : null;

  // Projected spending avoids double-counting spent categories against planned baseline
  const missingForecastCats: string[] = [];
  let remainingPlannedCostsMinor = 0;
  for (const row of categoryComparisons) {
    if (!row.includedInBudget) continue;
    const baseline =
      row.allocatedMinor > 0
        ? row.allocatedMinor
        : row.aiEstimatedMinor;

    if (baseline === null || baseline === 0) {
      if (aiBreakdown.unknownCategories.includes(row.categoryId as BudgetCategoryKey)) {
        missingForecastCats.push(row.name);
      }
      continue;
    }
    remainingPlannedCostsMinor += Math.max(0, baseline - row.actualMinor);
  }

  const forecastComplete =
    originalAiEstimatedGroupMinor !== null ||
    (budget.categoryAllocations.some((a) => a.allocatedMinor > 0) &&
      missingForecastCats.length === 0);

  const projectedTotalMinor = forecastComplete
    ? actualTotalMinor + remainingPlannedCostsMinor
    : null;
  const forecastIncompleteReason = forecastComplete
    ? null
    : missingForecastCats.length > 0
      ? `Remaining cost forecast is partial because ${missingForecastCats.join(
          ", "
        )} estimates are unavailable.`
      : "Full trip cost projection unavailable while some planned estimates remain unknown.";

  const totalAllocatedBudgetMinor = budget.totalBudgetMinor;
  const remainingBudgetMinor = totalAllocatedBudgetMinor - actualTotalMinor;
  const utilizationPercent =
    totalAllocatedBudgetMinor > 0
      ? Math.round((actualTotalMinor / totalAllocatedBudgetMinor) * 100)
      : actualTotalMinor > 0
        ? 101
        : 0;

  // Budget threshold alerts (suppress repeating newly-triggered flags for previously seen thresholds)
  const alerts: BudgetThresholdAlertDTO[] = [];
  const newlyTriggeredThresholds: number[] = [];

  if (budget.alertsConfig.enabled && totalAllocatedBudgetMinor > 0) {
    const checkThresholds = Array.from(
      new Set([...budget.alertsConfig.thresholds, 101])
    ).sort((a, b) => a - b);

    // Emit the highest active threshold crossing cleanly
    let highestCrossed: number | null = null;
    for (const t of checkThresholds) {
      if (t === 101 && utilizationPercent > 100) {
        highestCrossed = 101;
      } else if (t <= 100 && utilizationPercent >= t) {
        highestCrossed = t;
      }
    }

    if (highestCrossed !== null) {
      const seen = budget.alertsConfig.triggeredThresholds.includes(
        highestCrossed
      );
      if (!seen) newlyTriggeredThresholds.push(highestCrossed);
      alerts.push({
        id: `trip-threshold-${highestCrossed}`,
        thresholdPercent: highestCrossed,
        severity:
          highestCrossed > 100
            ? "error"
            : highestCrossed >= 80
              ? "warning"
              : "info",
        scope: "trip",
        message:
          highestCrossed > 100
            ? `Trip spending has exceeded 100% of allocated budget (${utilizationPercent}% used).`
            : `Trip spending has reached ${highestCrossed}% of allocated budget (${utilizationPercent}% used).`,
        isNew: !seen,
      });
    }

    for (const cat of categoryComparisons) {
      if (cat.isOverspent) {
        alerts.push({
          id: `cat-over-${cat.categoryId}`,
          thresholdPercent: cat.utilizationPercent,
          severity: "error",
          scope: "category",
          categoryId: cat.categoryId,
          message: `${cat.name} exceeded its allocation (${cat.utilizationPercent}% used).`,
          isNew: true,
        });
      }
    }
  }

  return {
    newlyTriggeredThresholds,
    dashboard: {
      currency: budget.currency,
      minorUnitScale: budget.minorUnitScale,
      participantCount,
      originalAiEstimatedGroupMinor,
      originalAiKnownSubtotalMinor,
      originalAiHasUnknownCosts: aiBreakdown.hasUnknownCosts,
      originalAiUnknownCategories: aiBreakdown.unknownCategories,
      totalAllocatedBudgetMinor,
      categoryAllocatedSumMinor,
      allocationExceedsTotalBudget:
        categoryAllocatedSumMinor > totalAllocatedBudgetMinor,
      emergencyReserveMinor: budget.emergencyReserveMinor,
      actualTotalMinor,
      actualPerPersonMinor: Math.round(actualTotalMinor / participantCount),
      estimatedPerPersonMinor:
        typeof aiBreakdown.estimatedTotalPerPersonCost === "number"
          ? toMinorUnits(aiBreakdown.estimatedTotalPerPersonCost)
          : null,
      remainingBudgetMinor,
      utilizationPercent,
      remainingPlannedCostsMinor: forecastComplete
        ? remainingPlannedCostsMinor
        : null,
      projectedTotalMinor,
      forecastIncompleteReason,
      budgetSurplusOrShortfallMinor:
        projectedTotalMinor !== null
          ? totalAllocatedBudgetMinor - projectedTotalMinor
          : null,
      categoryComparisons,
      dayComparisons,
      alerts,
    },
  };
}
