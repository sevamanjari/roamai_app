export type MainTabKey = "home" | "explore" | "plan" | "trips" | "profile";

export interface PlanAIRouteParams {
  mode?: "planner" | "discovery";
  preset?: string;
  presetLabel?: string;
  destinationId?: string;
  destinationName?: string;
  stateOrRegion?: string;
  recommendedDays?: number;
  tripId?: string;
  resumeDraft?: boolean;
  resumeJobId?: string;
  forceNewDraft?: boolean;
}

export interface AuthUser {
  name: string;
  email: string;
  isGuest?: boolean;
}

export interface ExistingTripSummary {
  id: string;
  title?: string;
  destination?: string;
  dateRange?: string;
  status?: "ongoing" | "upcoming" | "draft" | "unfinished" | "completed";
  source?: "draft" | "itinerary";
  isSaved?: boolean;
  currentDayNumber?: number;
}
