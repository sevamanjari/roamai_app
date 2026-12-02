import { CURATED_DESTINATIONS } from "../data/destinations";
import type { PlanAIRouteParams } from "../types/navigation";
import type {
  LocationStop,
  TripPlanningState,
} from "../types/tripPlanning";

export function createInitialTripPlanningState(): TripPlanningState {
  return {
    mode: "known",
    origin: null,
    destinations: [],
    journeyType: "round-trip",
    dates: {
      dateMode: "flexible",
      startDate: "",
      endDate: "",
      flexibleDays: 4,
      preferredMonth: null,
    },
    travellers: {
      type: "couple",
      adults: 2,
      children: 0,
      childAgeGroups: [],
      seniors: 0,
      accessibilityNeeds: "",
    },
    transport: {
      mode: "train",
      vehicleDetails: {},
      transitDetails: {},
      localTransport: "cab-auto",
    },
    budget: {
      currency: "INR",
      scope: "per-person",
      amount: 15000,
      isFlexible: false,
      includesTransport: true,
      includesAccommodation: true,
      accommodationPreference: "comfort",
    },
    preferences: {
      interests: ["Nature", "Heritage"],
      pace: "balanced",
      dietaryPreferences: "",
      specialRequirements: "",
      additionalInstructions: "",
    },
  };
}

/**
 * Checks whether incoming route parameters carry actionable prefill instructions.
 */
export function hasActionablePlanParams(params?: PlanAIRouteParams): boolean {
  if (!params || params.resumeDraft) return false;
  return Boolean(
    params.mode === "discovery" ||
      params.preset ||
      params.destinationId ||
      params.destinationName
  );
}

/**
 * Applies typed navigation parameters onto a fresh TripPlanningState.
 */
export function buildStateFromPlanParams(
  params?: PlanAIRouteParams
): TripPlanningState {
  const next = createInitialTripPlanningState();
  if (!params) return next;

  if (params.mode === "discovery") {
    next.mode = "discovery";
  }

  if (params.destinationId || params.destinationName) {
    const matched = params.destinationId
      ? CURATED_DESTINATIONS.find((d) => d.id === params.destinationId)
      : CURATED_DESTINATIONS.find(
          (d) =>
            d.name.toLowerCase() === params.destinationName?.trim().toLowerCase()
        );

    const stop: LocationStop = matched
      ? {
          id: `dest-${matched.id}`,
          name: matched.name,
          stateOrRegion: matched.stateOrRegion,
          country: matched.country,
          destinationId: matched.id,
          coordinates: matched.coordinates,
          source: "curated",
          isMandatory: true,
        }
      : {
          id: `prefill-${Date.now()}`,
          name: params.destinationName || "",
          stateOrRegion: params.stateOrRegion,
          country: "India",
          source: "manual",
          isMandatory: true,
        };

    if (stop.name) {
      next.mode = "known";
      next.destinations = [stop];
    }

    if (params.recommendedDays && params.recommendedDays >= 1) {
      next.dates.dateMode = "flexible";
      next.dates.flexibleDays = params.recommendedDays;
    }
  }

  switch (params.preset) {
    case "road-trip":
      next.transport.mode = "car";
      next.journeyType = "round-trip";
      next.transport.localTransport = "private-car";
      break;
    case "weekend":
      next.dates.dateMode = "flexible";
      next.dates.flexibleDays = 2;
      break;
    case "family":
      next.travellers.type = "family";
      next.travellers.adults = 2;
      next.travellers.children = 1;
      next.travellers.seniors = 0;
      break;
    case "solo":
      next.travellers.type = "solo";
      next.travellers.adults = 1;
      next.travellers.children = 0;
      next.travellers.seniors = 0;
      break;
    default:
      break;
  }

  return next;
}
