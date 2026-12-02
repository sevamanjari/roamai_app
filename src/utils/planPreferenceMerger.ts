import type {
  CurrencyCode,
  PrivacyPreferencesDTO,
  UserTravelPreferencesDTO,
} from "../types/aiItinerary";
import type { PlanAIRouteParams } from "../types/navigation";
import type { TripPlanningState } from "../types/tripPlanning";
import {
  buildStateFromPlanParams,
  createInitialTripPlanningState,
} from "./planAIPresets";

/**
 * Merges saved permanent user preferences into a fresh TripPlanningState.
 * Priority: 1. Explicit trip parameters -> 2. Saved user preferences -> 3. App defaults.
 * Never overwrites existing drafts and respects PrivacyPreferences.aiPersonalizationEnabled.
 */
export function applyUserPreferencesToPlanningState(
  baseState: TripPlanningState,
  travelPrefs: UserTravelPreferencesDTO | null | undefined,
  privacyPrefs: PrivacyPreferencesDTO | null | undefined,
  preferredAppCurrency?: CurrencyCode
): TripPlanningState {
  if (!privacyPrefs?.aiPersonalizationEnabled || !travelPrefs) {
    if (preferredAppCurrency && baseState.budget.currency === "INR") {
      return {
        ...baseState,
        budget: {
          ...baseState.budget,
          currency: preferredAppCurrency,
        },
      };
    }
    return baseState;
  }

  const next: TripPlanningState = {
    ...baseState,
    origin: travelPrefs.defaultDepartureLocation
      ? {
          id: travelPrefs.defaultDepartureLocation.id || "pref-origin",
          name: travelPrefs.defaultDepartureLocation.name,
          stateOrRegion: travelPrefs.defaultDepartureLocation.stateOrRegion,
          country: travelPrefs.defaultDepartureLocation.country || "India",
          destinationId: travelPrefs.defaultDepartureLocation.destinationId,
          coordinates: travelPrefs.defaultDepartureLocation.coordinates,
          source:
            travelPrefs.defaultDepartureLocation.source === "curated"
              ? "curated"
              : "manual",
          isMandatory: true,
        }
      : baseState.origin,
    travellers: {
      ...baseState.travellers,
      ...(travelPrefs.preferredTravelStyle
        ? {
            type: travelPrefs.preferredTravelStyle,
            adults: travelPrefs.preferredTravelStyle === "solo" ? 1 : 2,
          }
        : {}),
      accessibilityNeeds:
        travelPrefs.accessibilityRequirements ||
        baseState.travellers.accessibilityNeeds,
    },
    transport: {
      ...baseState.transport,
      mode: travelPrefs.preferredTransportMode ?? baseState.transport.mode,
      localTransport:
        travelPrefs.walkingPreference ?? baseState.transport.localTransport,
      vehicleDetails: {
        ...baseState.transport.vehicleDetails,
        ...(travelPrefs.vehicleType
          ? { vehicleType: travelPrefs.vehicleType }
          : {}),
        ...(travelPrefs.fuelType ? { fuelType: travelPrefs.fuelType } : {}),
        ...(travelPrefs.vehicleEfficiencyKmPerUnit
          ? { mileageKmPerUnit: travelPrefs.vehicleEfficiencyKmPerUnit }
          : {}),
        ...(travelPrefs.maxDailyDrivingHours !== null
          ? {
              maxDrivingHoursPerDay: String(travelPrefs.maxDailyDrivingHours),
            }
          : {}),
      },
    },
    budget: {
      ...baseState.budget,
      currency:
        travelPrefs.preferredBudgetCurrency ??
        preferredAppCurrency ??
        baseState.budget.currency,
      accommodationPreference:
        travelPrefs.accommodationCategory ??
        baseState.budget.accommodationPreference,
      ...(travelPrefs.preferredDailyBudgetPerPersonMinor !== null &&
      travelPrefs.preferredDailyBudgetPerPersonMinor >= 0
        ? {
            scope: "per-person" as const,
            amount: Math.round(
              (travelPrefs.preferredDailyBudgetPerPersonMinor / 100) *
                Math.max(1, baseState.dates.flexibleDays || 4)
            ),
          }
        : {}),
    },
    preferences: {
      ...baseState.preferences,
      interests:
        travelPrefs.travelInterests.length > 0
          ? (travelPrefs.travelInterests as TripPlanningState["preferences"]["interests"])
          : baseState.preferences.interests,
      pace: travelPrefs.travelPace ?? baseState.preferences.pace,
      dietaryPreferences:
        travelPrefs.dietaryPreferences ||
        baseState.preferences.dietaryPreferences,
      additionalInstructions:
        travelPrefs.additionalTravelInstructions ||
        baseState.preferences.additionalInstructions,
    },
  };

  return next;
}

export function buildPersonalizedPlanningState(input: {
  initialParams?: PlanAIRouteParams;
  travelPrefs?: UserTravelPreferencesDTO | null;
  privacyPrefs?: PrivacyPreferencesDTO | null;
  preferredAppCurrency?: CurrencyCode;
}): TripPlanningState {
  const defaults = createInitialTripPlanningState();
  const personalized = applyUserPreferencesToPlanningState(
    defaults,
    input.travelPrefs,
    input.privacyPrefs,
    input.preferredAppCurrency
  );

  if (!input.initialParams) {
    return personalized;
  }

  // Apply explicit trip-specific params on top of personalized preferences
  const paramOverrides = buildStateFromPlanParams(input.initialParams);
  const merged = { ...personalized };

  if (input.initialParams.mode === "discovery") {
    merged.mode = "discovery";
  }
  if (paramOverrides.destinations.length > 0) {
    merged.mode = "known";
    merged.destinations = paramOverrides.destinations;
  }
  if (input.initialParams.recommendedDays) {
    merged.dates = {
      ...merged.dates,
      dateMode: "flexible",
      flexibleDays: input.initialParams.recommendedDays,
    };
  }
  if (input.initialParams.preset) {
    if (input.initialParams.preset === "road-trip") {
      merged.transport = {
        ...merged.transport,
        mode: "car",
        localTransport: "private-car",
      };
      merged.journeyType = "round-trip";
    } else if (input.initialParams.preset === "weekend") {
      merged.dates = { ...merged.dates, dateMode: "flexible", flexibleDays: 2 };
    } else if (
      input.initialParams.preset === "family" ||
      input.initialParams.preset === "solo"
    ) {
      merged.travellers = {
        ...merged.travellers,
        type: paramOverrides.travellers.type,
        adults: paramOverrides.travellers.adults,
        children: paramOverrides.travellers.children,
        seniors: paramOverrides.travellers.seniors,
      };
    }
  }

  return merged;
}

