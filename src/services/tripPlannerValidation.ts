import type {
  BudgetScope,
  TravellerType,
  TripPlanningRequest,
  TripPlanningState,
} from "../types/tripPlanning";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a YYYY-MM-DD string strictly into a UTC timestamp or returns null if invalid.
 */
export function parseCalendarDateUTC(value: string): number | null {
  if (!DATE_PATTERN.test(value)) return null;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return utcMs;
}

/**
 * Calculates inclusive calendar days between two YYYY-MM-DD dates (e.g. same day = 1).
 */
export function calculateInclusiveDays(
  startDate: string,
  endDate: string
): number | null {
  const startMs = parseCalendarDateUTC(startDate);
  const endMs = parseCalendarDateUTC(endDate);
  if (startMs === null || endMs === null || endMs < startMs) {
    return null;
  }
  const diffDays = Math.round((endMs - startMs) / 86_400_000);
  return diffDays + 1;
}

export function getComputedTripDays(state: TripPlanningState): number {
  if (state.dates.dateMode === "fixed") {
    return (
      calculateInclusiveDays(state.dates.startDate, state.dates.endDate) ?? 0
    );
  }
  return state.dates.flexibleDays;
}

export function getTotalTravellers(state: TripPlanningState): number {
  return state.travellers.adults + state.travellers.children;
}

export function calculateTotalGroupBudget(
  amount: number,
  scope: BudgetScope,
  totalTravellers: number
): number {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  if (scope === "per-person") {
    return Math.round(safeAmount * Math.max(totalTravellers, 1));
  }
  return Math.round(safeAmount);
}

export function getSuggestedTravellers(type: TravellerType): {
  adults: number;
  children: number;
  seniors: number;
} {
  switch (type) {
    case "solo":
      return { adults: 1, children: 0, seniors: 0 };
    case "couple":
      return { adults: 2, children: 0, seniors: 0 };
    case "friends":
      return { adults: 3, children: 0, seniors: 0 };
    case "family":
      return { adults: 2, children: 1, seniors: 0 };
  }
}

/**
 * Validates an individual step (1..7) and returns a list of actionable errors.
 */
export function validatePlanningStep(
  step: number,
  state: TripPlanningState
): string[] {
  const errors: string[] = [];

  if (step === 1) {
    if (!state.origin || !state.origin.name.trim()) {
      errors.push("Please enter or select a starting location.");
    }
    if (state.mode === "known" && state.destinations.length === 0) {
      errors.push("Please add at least one destination to visit.");
    }
    if (
      state.mode === "known" &&
      state.destinations.length > 0 &&
      !state.destinations.some((d) => d.isMandatory)
    ) {
      errors.push("Mark at least one destination as mandatory.");
    }
  }

  if (step === 2) {
    if (state.dates.dateMode === "fixed") {
      const startMs = parseCalendarDateUTC(state.dates.startDate);
      const endMs = parseCalendarDateUTC(state.dates.endDate);
      if (startMs === null) {
        errors.push("Please select a valid departure date.");
      }
      if (endMs === null) {
        errors.push("Please select a valid return date.");
      }
      if (startMs !== null && endMs !== null) {
        if (endMs < startMs) {
          errors.push("Return date cannot be earlier than departure date.");
        } else {
          const days = calculateInclusiveDays(
            state.dates.startDate,
            state.dates.endDate
          );
          if (days !== null && days > 30) {
            errors.push("Trip duration cannot exceed 30 days per itinerary.");
          }
        }
      }
    } else {
      if (
        !Number.isInteger(state.dates.flexibleDays) ||
        state.dates.flexibleDays < 1 ||
        state.dates.flexibleDays > 30
      ) {
        errors.push("Flexible duration must be between 1 and 30 days.");
      }
    }
  }

  if (step === 3) {
    const { adults, children, seniors } = state.travellers;
    if (!Number.isInteger(adults) || adults < 1) {
      errors.push("At least 1 adult traveller is required.");
    }
    if (!Number.isInteger(children) || children < 0) {
      errors.push("Children count cannot be negative.");
    }
    if (!Number.isInteger(seniors) || seniors < 0) {
      errors.push("Senior citizen count cannot be negative.");
    }
    if (seniors > adults) {
      errors.push("Senior citizens must be a subset of the adult count.");
    }
    if (state.travellers.type === "solo" && adults + children !== 1) {
      errors.push("Solo travel must have exactly 1 traveller.");
    }
  }

  if (step === 4) {
    const { mode, vehicleDetails } = state.transport;
    if (mode === "car" || mode === "bike") {
      const isElectric = vehicleDetails.fuelType === "electric";
      if (isElectric && vehicleDetails.evRangeKm?.trim()) {
        const range = Number(vehicleDetails.evRangeKm);
        if (!Number.isFinite(range) || range <= 0) {
          errors.push("EV range must be a positive number in km.");
        }
      } else if (!isElectric && vehicleDetails.mileageKmPerUnit?.trim()) {
        const mileage = Number(vehicleDetails.mileageKmPerUnit);
        if (!Number.isFinite(mileage) || mileage <= 0) {
          errors.push("Vehicle mileage must be a positive number.");
        }
      }

      if (vehicleDetails.maxDrivingHoursPerDay?.trim()) {
        const hours = Number(vehicleDetails.maxDrivingHoursPerDay);
        if (!Number.isFinite(hours) || hours < 1 || hours > 16) {
          errors.push("Max driving hours per day must be between 1 and 16.");
        }
      }
    }
  }

  if (step === 5) {
    if (!Number.isFinite(state.budget.amount) || state.budget.amount <= 0) {
      errors.push("Please enter a positive budget amount.");
    }
  }

  if (step === 6) {
    if (state.preferences.interests.length === 0) {
      errors.push("Please select at least one travel interest.");
    }
  }

  return errors;
}

/**
 * Validates steps 1..6 and returns a map of step number -> error messages.
 */
export function validateAllPlanningSteps(
  state: TripPlanningState
): Record<number, string[]> {
  const stepErrors: Record<number, string[]> = {};
  for (let s = 1; s <= 6; s += 1) {
    const errs = validatePlanningStep(s, state);
    if (errs.length > 0) {
      stepErrors[s] = errs;
    }
  }
  return stepErrors;
}

/**
 * Builds a validated TripPlanningRequest contract or throws if invalid.
 */
export function buildTripPlanningRequest(
  state: TripPlanningState,
  accountId: string
): TripPlanningRequest {
  const allErrors = validateAllPlanningSteps(state);
  const firstFailedStep = Object.keys(allErrors)[0];
  if (firstFailedStep) {
    const firstMsg = allErrors[Number(firstFailedStep)][0];
    throw new Error(firstMsg || "Trip planning request is incomplete.");
  }

  if (!state.origin) {
    throw new Error("Starting location is required.");
  }

  const computedDays = getComputedTripDays(state);
  const totalTravellers = getTotalTravellers(state);
  const totalGroupBudget = calculateTotalGroupBudget(
    state.budget.amount,
    state.budget.scope,
    totalTravellers
  );

  return {
    requestId: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    mode: state.mode,
    origin: state.origin,
    destinations: state.mode === "known" ? state.destinations : [],
    journeyType: state.journeyType,
    dates: {
      ...state.dates,
      computedDays,
    },
    travellers: {
      ...state.travellers,
      totalTravellers,
    },
    transport: state.transport,
    budget: {
      ...state.budget,
      totalGroupBudget,
    },
    preferences: state.preferences,
    createdAt: new Date().toISOString(),
  };
}
