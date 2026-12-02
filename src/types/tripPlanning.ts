import type { Coordinates, VisitMonth } from "./destination";

export type PlanningMode = "known" | "discovery";

export type JourneyType = "round-trip" | "one-way";

export interface LocationStop {
  id: string;
  name: string;
  stateOrRegion?: string;
  country?: string;
  destinationId?: string;
  /** Present only when sourced from curated catalogue or future Places API; never fabricated. */
  coordinates?: Coordinates;
  source: "curated" | "manual";
  isMandatory: boolean;
}

export type DateMode = "fixed" | "flexible";

export type TravellerType = "solo" | "couple" | "friends" | "family";

export type ChildAgeGroup = "0-2" | "3-7" | "8-12" | "13-17";

export type TransportMode =
  | "car"
  | "bike"
  | "train"
  | "flight"
  | "bus"
  | "mixed";

export type FuelType = "petrol" | "diesel" | "cng" | "electric" | "hybrid";

export type VehicleType =
  | "hatchback"
  | "sedan"
  | "suv"
  | "mpv"
  | "cruiser"
  | "adventure-bike"
  | "scooter";

export type ChargingPreference = "fast-dc" | "overnight-hotel" | "any";

export type TransitClass =
  | "economy"
  | "premium-economy"
  | "business"
  | "sleeper"
  | "3ac"
  | "2ac"
  | "1ac"
  | "chair-car";

export type LocalTransportPreference =
  | "public"
  | "cab-auto"
  | "rental-two-wheeler"
  | "private-car"
  | "walking-mix";

export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "AED";

export type BudgetScope = "per-person" | "total-trip";

export type AccommodationPreference =
  | "budget"
  | "comfort"
  | "premium"
  | "luxury"
  | "not-required";

export type TravelInterest =
  | "Nature"
  | "Mountains"
  | "Beaches"
  | "Adventure"
  | "Spiritual"
  | "Heritage"
  | "Wildlife"
  | "Food"
  | "Shopping"
  | "Snowfall"
  | "Hidden Gems"
  | "Relaxation";

export type TravelPace = "relaxed" | "balanced" | "explore-maximum";

export interface VehicleDetails {
  vehicleType?: VehicleType;
  fuelType?: FuelType;
  mileageKmPerUnit?: string;
  evRangeKm?: string;
  chargingPreference?: ChargingPreference;
  maxDrivingHoursPerDay?: string;
}

export interface TransitDetails {
  preferredClass?: TransitClass;
  journeyPreference?: string;
}

export interface TripPlanningState {
  mode: PlanningMode;
  origin: LocationStop | null;
  destinations: LocationStop[];
  journeyType: JourneyType;
  dates: {
    dateMode: DateMode;
    startDate: string; // YYYY-MM-DD
    endDate: string; // YYYY-MM-DD
    flexibleDays: number;
    preferredMonth: VisitMonth | null;
  };
  travellers: {
    type: TravellerType;
    adults: number;
    children: number;
    childAgeGroups: ChildAgeGroup[];
    seniors: number;
    accessibilityNeeds: string;
  };
  transport: {
    mode: TransportMode;
    vehicleDetails: VehicleDetails;
    transitDetails: TransitDetails;
    localTransport: LocalTransportPreference;
  };
  budget: {
    currency: CurrencyCode;
    scope: BudgetScope;
    amount: number;
    isFlexible: boolean;
    includesTransport: boolean;
    includesAccommodation: boolean;
    accommodationPreference: AccommodationPreference;
  };
  preferences: {
    interests: TravelInterest[];
    pace: TravelPace;
    dietaryPreferences: string;
    specialRequirements: string;
    additionalInstructions: string;
  };
}

export interface TripPlanningRequest {
  requestId: string;
  accountId: string;
  mode: PlanningMode;
  origin: LocationStop;
  destinations: LocationStop[];
  journeyType: JourneyType;
  dates: TripPlanningState["dates"] & {
    computedDays: number;
  };
  travellers: TripPlanningState["travellers"] & {
    totalTravellers: number;
  };
  transport: TripPlanningState["transport"];
  budget: TripPlanningState["budget"] & {
    totalGroupBudget: number;
  };
  preferences: TripPlanningState["preferences"];
  createdAt: string;
}

export interface TripDraftRecord {
  id: string;
  accountId: string;
  title?: string;
  currentStep: number;
  state: TripPlanningState;
  updatedAt: string;
}

export interface AIGenerationSubmissionResult {
  status: "pending_ai_integration";
  requestId: string;
  submittedAt: string;
  message: string;
  request: TripPlanningRequest;
}
