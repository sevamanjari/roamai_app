import type { TravelContextBundle } from "../providers/travelContextProviders.js";
import type {
  AccommodationPreference,
  BackendBudgetBreakdown,
  BudgetCategoryKey,
  BudgetLineItem,
  CurrencyCode,
  TripPlanningRequest,
} from "../types/shared.js";

const FUEL_PRICE_INR: Record<string, number> = {
  petrol: 102,
  diesel: 92,
  cng: 85,
  hybrid: 102,
};

const EV_COST_PER_KM_INR = 2.2; // Indicative fast/hotel charging blend per km when route distance is known

const ACCOMMODATION_NIGHTLY_GROUP_INR: Record<AccommodationPreference, number | null> = {
  budget: 1400,
  comfort: 3200,
  premium: 6500,
  luxury: 12000,
  "not-required": 0,
};

const DAILY_FOOD_PER_PERSON_INR: Record<AccommodationPreference, number> = {
  budget: 600,
  comfort: 1100,
  premium: 1800,
  luxury: 3000,
  "not-required": 900,
};

const CURRENCY_PER_INR: Record<CurrencyCode, number> = {
  INR: 1,
  USD: 0.012,
  EUR: 0.011,
  GBP: 0.0094,
  AED: 0.044,
};

function convertFromInr(inrAmount: number, currency: CurrencyCode): number {
  const rate = CURRENCY_PER_INR[currency] ?? 1;
  return Math.round(inrAmount * rate);
}

export interface BudgetCalculationOverrides {
  roadDistanceKm?: number | null;
  manualFuelPricePerUnit?: number | null;
  vehicleCount?: number;
  tollAmount?: number | null;
}

/**
 * Computes deterministic budget breakdowns on the backend without trusting AI arithmetic.
 * Unknown costs remain null (unknown) rather than silently becoming 0.
 */
export function calculateDeterministicBudget(
  request: TripPlanningRequest,
  context: TravelContextBundle,
  overrides: BudgetCalculationOverrides = {}
): BackendBudgetBreakdown {
  const currency = request.budget.currency;
  const days = Math.max(1, request.dates.computedDays);
  const nights = Math.max(0, days - 1);
  const travellers = Math.max(1, request.travellers.totalTravellers);
  const requestedGroupBudget = request.budget.totalGroupBudget;
  const requestedPerPersonBudget = Math.round(requestedGroupBudget / travellers);

  const isPrivateVehicle =
    request.transport.mode === "car" || request.transport.mode === "bike";

  const items: BudgetLineItem[] = [];
  const unknownCategories: BudgetCategoryKey[] = [];

  // 1. Accommodation
  let accommodationGroup: number | null = null;
  let accommodationBasis = "";
  if (!request.budget.includesAccommodation) {
    accommodationGroup = 0;
    accommodationBasis = "Excluded per user budget preferences.";
  } else if (request.budget.accommodationPreference === "not-required") {
    accommodationGroup = 0;
    accommodationBasis = "Accommodation marked as not required.";
  } else if (nights === 0) {
    accommodationGroup = 0;
    accommodationBasis = "Same-day trip (0 overnight stays).";
  } else {
    const rooms = Math.max(1, Math.ceil(travellers / 2));
    const nightlyInr =
      ACCOMMODATION_NIGHTLY_GROUP_INR[request.budget.accommodationPreference];
    if (nightlyInr === null) {
      accommodationGroup = null;
      unknownCategories.push("accommodation");
      accommodationBasis = "Accommodation pricing unavailable.";
    } else {
      accommodationGroup = convertFromInr(nightlyInr * rooms * nights, currency);
      accommodationBasis = `${nights} night(s) × ${rooms} room(s) at indicative ${request.budget.accommodationPreference} rate.`;
    }
  }
  items.push({
    category: "accommodation",
    label: "Accommodation",
    groupAmount: accommodationGroup,
    perPersonAmount:
      accommodationGroup !== null
        ? Math.round(accommodationGroup / travellers)
        : null,
    includedInBudget:
      request.budget.includesAccommodation &&
      request.budget.accommodationPreference !== "not-required",
    basis: accommodationBasis,
  });

  // 2. Food
  const dailyFoodInr =
    DAILY_FOOD_PER_PERSON_INR[request.budget.accommodationPreference];
  const foodGroup = convertFromInr(dailyFoodInr * travellers * days, currency);
  items.push({
    category: "food",
    label: "Food & Dining",
    groupAmount: foodGroup,
    perPersonAmount: Math.round(foodGroup / travellers),
    includedInBudget: true,
    basis: `${days} day(s) × ${travellers} traveller(s) at indicative ${request.budget.accommodationPreference} dining level.`,
  });

  // 3. Fuel & 4. Transportation (avoiding double-counting!)
  let fuelGroup: number | null = null;
  let fuelBasis = "";
  let transportGroup: number | null = null;
  let transportBasis = "";

  if (!request.budget.includesTransport) {
    fuelGroup = 0;
    fuelBasis = "Transport excluded per user budget preferences.";
    transportGroup = 0;
    transportBasis = "Transport excluded per user budget preferences.";
  } else if (isPrivateVehicle) {
    // Fuel is tracked separately for car/bike; transportation covers non-fuel tolls/local transit
    const totalKmFromVerifiedRoute =
      overrides.roadDistanceKm !== undefined ? overrides.roadDistanceKm : null;
    const distanceKm = context.routeDistanceKm;
    const roundTripMultiplier = request.journeyType === "round-trip" ? 2 : 1;
    const totalKm =
      totalKmFromVerifiedRoute !== null
        ? Math.round(totalKmFromVerifiedRoute)
        : distanceKm !== null
          ? distanceKm * roundTripMultiplier
          : null;
    const vehicleDetails = request.transport?.vehicleDetails ?? {};
    const fuelType = vehicleDetails.fuelType || "petrol";
    const vehicleCount = Math.max(1, overrides.vehicleCount ?? 1);
    const hasManualPrice =
      typeof overrides.manualFuelPricePerUnit === "number" &&
      Number.isFinite(overrides.manualFuelPricePerUnit) &&
      overrides.manualFuelPricePerUnit > 0;

    if (totalKm === null) {
      fuelGroup = null;
      unknownCategories.push("fuel");
      fuelBasis =
        "Unknown: verified road route distance unavailable; fuel/charging cost cannot be reliably computed.";
    } else if (fuelType === "electric") {
      const evRange = Number(vehicleDetails.evRangeKm);
      const distanceBasisNote =
        totalKmFromVerifiedRoute !== null
          ? "verified road distance"
          : "context distance";
      fuelGroup = convertFromInr(totalKm * EV_COST_PER_KM_INR * vehicleCount, currency);
      fuelBasis = `Estimated EV charging over ${totalKm} km (${distanceBasisNote}, ${vehicleCount} vehicle(s)${
        Number.isFinite(evRange) && evRange > 0
          ? `, ~${Math.ceil(totalKm / evRange)} charge cycle(s)`
          : ""
      }).`;
    } else {
      const mileageRaw = Number(vehicleDetails.mileageKmPerUnit);
      if (!Number.isFinite(mileageRaw) || mileageRaw <= 0) {
        fuelGroup = null;
        unknownCategories.push("fuel");
        fuelBasis =
          "Unknown: vehicle mileage not provided; fuel expense left undetermined.";
      } else {
        const fuelRequiredUnits = totalKm / mileageRaw;
        const unitPriceInr = hasManualPrice
          ? overrides.manualFuelPricePerUnit!
          : FUEL_PRICE_INR[fuelType] ?? FUEL_PRICE_INR.petrol;
        const priceSourceLabel = hasManualPrice
          ? `user-supplied ${unitPriceInr}/unit`
          : `indicative ${unitPriceInr} INR/unit (unverified live pump price)`;
        const rawFuelCost = fuelRequiredUnits * unitPriceInr * vehicleCount;
        fuelGroup = hasManualPrice
          ? Math.round(rawFuelCost)
          : convertFromInr(rawFuelCost, currency);
        fuelBasis = `${fuelRequiredUnits.toFixed(1)} unit(s) for ${totalKm} km at ${mileageRaw} km/unit × ${vehicleCount} vehicle(s) using ${priceSourceLabel}, without double-counting in general transport.`;
      }
    }

    if (
      typeof overrides.tollAmount === "number" &&
      Number.isFinite(overrides.tollAmount) &&
      overrides.tollAmount >= 0
    ) {
      transportGroup = Math.round(overrides.tollAmount);
      transportBasis =
        "Provider-reported toll estimate (fuel expenses tracked separately).";
    } else {
      transportGroup = null;
      unknownCategories.push("transportation");
      transportBasis =
        "Unknown: live highway tolls and local parking/shuttle charges depend on live toll provider data (fuel tracked separately).";
    }
  } else {
    fuelGroup = 0;
    fuelBasis = `Not applicable for ${request.transport.mode} travel mode.`;
    transportGroup = null;
    unknownCategories.push("transportation");
    transportBasis = `Unknown: live ${request.transport.mode} ticket fares and local transit pricing are unavailable without external fare/route providers.`;
  }

  items.push({
    category: "fuel",
    label:
      request.transport?.vehicleDetails?.fuelType === "electric"
        ? "EV Charging / Energy"
        : "Fuel",
    groupAmount: fuelGroup,
    perPersonAmount:
      fuelGroup !== null ? Math.round(fuelGroup / travellers) : null,
    includedInBudget: request.budget.includesTransport && isPrivateVehicle,
    basis: fuelBasis,
  });

  items.push({
    category: "transportation",
    label: isPrivateVehicle ? "Tolls & Local Transit" : "Transit & Local Travel",
    groupAmount: transportGroup,
    perPersonAmount:
      transportGroup !== null ? Math.round(transportGroup / travellers) : null,
    includedInBudget: request.budget.includesTransport,
    basis: transportBasis,
  });

  // 5. Activities (use curated destination daily estimate portion if available)
  const curatedEntries = Object.values(context.expenseEstimates);
  let activitiesGroup: number | null = null;
  let activitiesBasis = "";
  if (curatedEntries.length > 0) {
    const avgDailyInr =
      curatedEntries.reduce(
        (sum, e) => sum + (e.minPerPersonPerDay + e.maxPerPersonPerDay) / 2,
        0
      ) / curatedEntries.length;
    // Roughly 22% of curated local daily expense corresponds to sightseeing/activities
    activitiesGroup = convertFromInr(
      avgDailyInr * 0.22 * travellers * days,
      currency
    );
    activitiesBasis =
      "Indicative local sightseeing/entry estimate derived from curated destination data.";
  } else {
    activitiesGroup = null;
    unknownCategories.push("activities");
    activitiesBasis =
      "Unknown: no curated or live attraction pricing available for selected destinations.";
  }
  items.push({
    category: "activities",
    label: "Activities & Sightseeing",
    groupAmount: activitiesGroup,
    perPersonAmount:
      activitiesGroup !== null ? Math.round(activitiesGroup / travellers) : null,
    includedInBudget: true,
    basis: activitiesBasis,
  });

  // 6. Miscellaneous
  const miscPerPersonDailyInr = 350;
  const miscGroup = convertFromInr(
    miscPerPersonDailyInr * travellers * days,
    currency
  );
  items.push({
    category: "miscellaneous",
    label: "Miscellaneous & Essentials",
    groupAmount: miscGroup,
    perPersonAmount: Math.round(miscGroup / travellers),
    includedInBudget: true,
    basis: "Indicative daily allowance for water, local SIM/tips, and incidentals.",
  });

  // 7. Emergency Reserve (10% of known variable costs)
  const knownSubtotal = items.reduce(
    (sum, item) => sum + (item.groupAmount ?? 0),
    0
  );
  const emergencyGroup = Math.round(knownSubtotal * 0.1);
  items.push({
    category: "emergency_reserve",
    label: "Emergency Reserve",
    groupAmount: emergencyGroup,
    perPersonAmount: Math.round(emergencyGroup / travellers),
    includedInBudget: true,
    basis: "10% contingency reserve calculated on known cost categories.",
  });

  const hasUnknownCosts = unknownCategories.length > 0;
  const knownTotalGroup = knownSubtotal + emergencyGroup;
  const estimatedTotalGroupCost = hasUnknownCosts ? null : knownTotalGroup;
  const estimatedTotalPerPersonCost =
    estimatedTotalGroupCost !== null
      ? Math.round(estimatedTotalGroupCost / travellers)
      : null;

  // Even when some external transit costs are unknown, check if known baseline already exceeds requested budget
  let withinBudget: boolean | null = null;
  let shortfallAmount: number | null = null;
  let shortfallExplanation: string | undefined;
  const practicalAlternatives: string[] = [];

  if (knownTotalGroup > requestedGroupBudget) {
    withinBudget = false;
    shortfallAmount = knownTotalGroup - requestedGroupBudget;
    shortfallExplanation = `Known estimated costs (${currency} ${knownTotalGroup.toLocaleString(
      "en-IN"
    )}) exceed your target group budget (${currency} ${requestedGroupBudget.toLocaleString(
      "en-IN"
    )}) by ${currency} ${shortfallAmount.toLocaleString("en-IN")}${
      hasUnknownCosts ? " even before unpriced transit/activity items" : ""
    }.`;

    if (
      request.budget.accommodationPreference === "luxury" ||
      request.budget.accommodationPreference === "premium"
    ) {
      practicalAlternatives.push(
        "Switch accommodation preference from Premium/Luxury to Comfort or Budget stays."
      );
    }
    if (days > 3) {
      practicalAlternatives.push(
        `Shorten the trip from ${days} days to ${Math.max(2, days - 2)} days to reduce stay and meal costs.`
      );
    }
    practicalAlternatives.push(
      "Exclude intercity transport from the local budget or enable flexible budget mode."
    );
  } else if (!hasUnknownCosts) {
    withinBudget = true;
  }

  return {
    currency,
    requestedGroupBudget,
    requestedPerPersonBudget,
    estimatedTotalGroupCost,
    estimatedTotalPerPersonCost,
    hasUnknownCosts,
    unknownCategories,
    withinBudget,
    shortfallAmount,
    shortfallExplanation,
    practicalAlternatives,
    items,
  };
}
