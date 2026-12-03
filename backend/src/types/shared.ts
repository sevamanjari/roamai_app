export type PlanningMode = "known" | "discovery";
export type JourneyType = "round-trip" | "one-way";
export type DateMode = "fixed" | "flexible";
export type TravellerType = "solo" | "couple" | "friends" | "family";
export type ChildAgeGroup = "0-2" | "3-7" | "8-12" | "13-17";
export type TransportMode = "car" | "bike" | "train" | "flight" | "bus" | "mixed";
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

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface LocationStop {
  id: string;
  name: string;
  stateOrRegion?: string;
  country?: string;
  destinationId?: string;
  coordinates?: Coordinates;
  source: "curated" | "manual";
  isMandatory: boolean;
}

export interface TripPlanningRequest {
  requestId: string;
  accountId: string;
  mode: PlanningMode;
  origin: LocationStop;
  destinations: LocationStop[];
  journeyType: JourneyType;
  dates: {
    dateMode: DateMode;
    startDate: string;
    endDate: string;
    flexibleDays: number;
    preferredMonth: string | null;
    computedDays: number;
  };
  travellers: {
    type: TravellerType;
    adults: number;
    children: number;
    childAgeGroups: ChildAgeGroup[];
    seniors: number;
    accessibilityNeeds: string;
    totalTravellers: number;
  };
  transport: {
    mode: TransportMode;
    vehicleDetails: {
      vehicleType?: VehicleType;
      fuelType?: FuelType;
      mileageKmPerUnit?: string;
      evRangeKm?: string;
      chargingPreference?: ChargingPreference;
      maxDrivingHoursPerDay?: string;
    };
    transitDetails: {
      preferredClass?: TransitClass;
      journeyPreference?: string;
    };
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
    totalGroupBudget: number;
  };
  preferences: {
    interests: TravelInterest[];
    pace: TravelPace;
    dietaryPreferences: string;
    specialRequirements: string;
    additionalInstructions: string;
  };
  createdAt: string;
}

export type VerificationStatus =
  | "unverified_ai_estimate"
  | "curated_partial"
  | "external_provider_unavailable";

export interface DiscoveryRecommendation {
  id: string;
  name: string;
  stateOrRegion: string;
  region: string;
  country: string;
  overview: string;
  reasons: string[];
  recommendedDuration: {
    minDays: number;
    maxDays: number;
    label: string;
  };
  estimatedBudgetRange: {
    currency: string;
    minPerPerson: number | null;
    maxPerPerson: number | null;
    assumptions: string[];
  };
  relevantInterests: string[];
  travelConsiderations: string[];
  verificationStatus: VerificationStatus;
}

export interface DiscoveryResponse {
  recommendations: DiscoveryRecommendation[];
  assumptions: string[];
  limitations: string[];
  schemaVersion: string;
  promptVersion: string;
  providerModel: string;
}

export interface ActivitySchedule {
  period: "morning" | "afternoon" | "evening" | "night";
  startTime?: string;
  endTime?: string;
}

export interface ActivityCostEstimate {
  amount: number | null;
  currency: string;
  scope: "per-person" | "group" | "unknown";
  note?: string;
}

export interface ItineraryActivity {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  schedule?: ActivitySchedule;
  estimatedDurationMinutes: number | null;
  estimatedCost?: ActivityCostEstimate;
  isMandatory: boolean;
  verificationStatus: VerificationStatus;
}

export interface ItineraryDay {
  dayNumber: number;
  title: string;
  theme: string;
  primaryDestination: string;
  activities: ItineraryActivity[];
  overnightStay?: {
    area: string;
    style: string;
    estimatedCostPerNight?: number | null;
    note?: string;
  };
  estimatedDailyExpenses: {
    groupAmount: number | null;
    perPersonAmount: number | null;
    currency: string;
    breakdownNote: string;
  };
}

export type BudgetCategoryKey =
  | "accommodation"
  | "food"
  | "fuel"
  | "transportation"
  | "activities"
  | "miscellaneous"
  | "emergency_reserve";

export interface BudgetLineItem {
  category: BudgetCategoryKey;
  label: string;
  groupAmount: number | null;
  perPersonAmount: number | null;
  includedInBudget: boolean;
  basis: string;
}

export interface BackendBudgetBreakdown {
  currency: string;
  requestedGroupBudget: number;
  requestedPerPersonBudget: number;
  estimatedTotalGroupCost: number | null;
  estimatedTotalPerPersonCost: number | null;
  hasUnknownCosts: boolean;
  unknownCategories: BudgetCategoryKey[];
  withinBudget: boolean | null;
  shortfallAmount: number | null;
  shortfallExplanation?: string;
  practicalAlternatives: string[];
  items: BudgetLineItem[];
}

export interface GeneratedItinerary {
  id?: string;
  title: string;
  summary: string;
  totalDurationDays: number;
  travellerCount: number;
  destinationSequence: string[];
  days: ItineraryDay[];
  transportationRequirements: {
    primaryMode: string;
    localTransport: string;
    notes: string[];
    drivingHoursPerDayLimit?: number | null;
  };
  overnightStayRecommendations: {
    destination: string;
    area: string;
    tier: string;
    nights: number;
    note: string;
  }[];
  estimatedDailyExpensesSummary: {
    currency: string;
    averagePerPersonPerDay: number | null;
    averageGroupPerDay: number | null;
    note: string;
  };
  budgetBreakdown: BackendBudgetBreakdown;
  recommendations: string[];
  alternativeActivities: {
    dayNumber: number;
    title: string;
    reason: string;
    category: string;
  }[];
  travelAdvisories: string[];
  packingChecklist: {
    item: string;
    category: string;
    essential: boolean;
  }[];
  assumptions: string[];
  limitations: string[];
  structuralValidation: {
    valid: boolean;
    checkedAt: string;
  };
  factualVerification: {
    status: "unverified" | "partial";
    unavailableProviders: string[];
    note: string;
  };
  schemaVersion: string;
  promptVersion: string;
}

export type GenerationJobStatus =
  | "queued"
  | "preparing_context"
  | "generating"
  | "validating"
  | "completed"
  | "failed"
  | "cancelled";

export type ActivityCompletionStatus = "pending" | "completed" | "skipped";

export type TripLifecycleStatus =
  | "planned"
  | "ongoing"
  | "completed"
  | "cancelled";

export type TripSuggestedTransition = "confirm_start" | "confirm_complete";

export interface CustomPackingItem {
  id: string;
  item: string;
  category: string;
  essential: boolean;
  packed: boolean;
}

export interface ItineraryUserState {
  isSaved: boolean;
  customTitle: string | null;
  lifecycleStatus: TripLifecycleStatus;
  isArchived: boolean;
  archivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  selectedCurrentDay: number | null;
  timezone: string;
  visitedDestinations: string[];
  dateRevalidationWarnings: string[];
  duplicatedFromItineraryId: string | null;
  metadataVersion: number;
  activityProgress: Record<string, ActivityCompletionStatus>;
  activityNotes: Record<string, string>;
  packingState: Record<string, boolean>;
  customPackingItems: CustomPackingItem[];
  updatedAt: string;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export type LocationCategory =
  | "origin"
  | "destination"
  | "stop"
  | "attraction"
  | "accommodation";

export type LocationVerificationStatus =
  | "verified"
  | "curated_partial"
  | "ambiguous"
  | "unresolved";

export interface ResolvedLocationCandidate {
  externalPlaceId: string;
  displayName: string;
  latitude: number;
  longitude: number;
  city?: string;
  state?: string;
  country?: string;
  category?: string;
  confidence?: number;
}

export interface ResolvedLocation {
  internalId: string;
  externalPlaceId: string | null;
  displayName: string;
  latitude: number | null;
  longitude: number | null;
  city?: string;
  state?: string;
  country?: string;
  category: LocationCategory;
  dataSource: string;
  verificationStatus: LocationVerificationStatus;
  lastVerifiedAt: string | null;
  isAmbiguous?: boolean;
  candidates?: ResolvedLocationCandidate[];
  verificationNote?: string;
}

export interface NearbyAttraction {
  externalPlaceId: string;
  name: string;
  category: string;
  distanceMeters: number | null;
  latitude: number;
  longitude: number;
  address?: string;
  dataSource: string;
  matchedInterests: string[];
  verificationNote: string;
}

export type RoutingTransportMode =
  | "car"
  | "bike"
  | "walk"
  | "train"
  | "flight"
  | "bus"
  | "mixed";

export type RouteVerificationStatus =
  | "provider_verified"
  | "provider_unavailable"
  | "transit_schedule_unavailable"
  | "coordinates_incomplete";

export interface RouteSegment {
  id: string;
  dayNumber?: number;
  fromInternalId: string;
  toInternalId: string;
  fromLabel: string;
  toLabel: string;
  mode: RoutingTransportMode;
  distanceMeters: number | null;
  durationSeconds: number | null;
  encodedPolyline: string | null;
  polylinePoints: GeoPoint[];
  tollEstimate: {
    amount: number | null;
    currency: string;
    source: string;
  } | null;
  providerName: string;
  calculatedAt: string;
  verificationStatus: RouteVerificationStatus;
  attributionText: string;
  note?: string;
}

export interface DayRouteSummary {
  dayNumber: number;
  waypointIds: string[];
  segmentIds: string[];
  totalDistanceMeters: number | null;
  drivingDurationSeconds: number | null;
  activityAndRestDurationSeconds: number;
  totalJourneyDurationSeconds: number | null;
  verificationStatus: RouteVerificationStatus;
  warnings: string[];
}

export type FeasibilitySeverity = "info" | "warning" | "critical";

export interface FeasibilityIssue {
  code: string;
  severity: FeasibilitySeverity;
  dayNumber?: number;
  message: string;
  recommendation?: string;
}

export interface FeasibilityReport {
  feasible: boolean;
  hasBacktracking: boolean;
  unrealisticDays: number[];
  recommendedOvernightStops: {
    dayNumber: number;
    suggestedArea: string;
    reason: string;
    verificationStatus: LocationVerificationStatus;
  }[];
  issues: FeasibilityIssue[];
  safetyDisclaimer: string;
  checkedAt: string;
}

export interface ItineraryRouteRecord {
  id: string;
  userId: string;
  itineraryId: string;
  itineraryVersion: number;
  mode: RoutingTransportMode;
  waypoints: ResolvedLocation[];
  segments: RouteSegment[];
  daySummaries: DayRouteSummary[];
  totalDistanceMeters: number | null;
  totalDrivingSeconds: number | null;
  totalActivityAndRestSeconds: number;
  totalJourneySeconds: number | null;
  verificationStatus: RouteVerificationStatus;
  feasibility: FeasibilityReport;
  attributionText: string;
  limitations: string[];
  calculatedAt: string;
}

export interface OptimizationStopRef {
  internalId: string;
  name: string;
  dayNumber?: number;
  isMandatory: boolean;
  isFixedOrder: boolean;
  latitude: number | null;
  longitude: number | null;
}

export interface RouteOptimizationProposal {
  proposalId: string;
  userId: string;
  itineraryId: string;
  baseItineraryVersion: number;
  status: "pending" | "applied" | "rejected" | "stale";
  algorithmUsed: "exact_branch_and_bound" | "nearest_neighbor_2opt" | "no_eligible_reordering";
  matrixVerified: boolean;
  originalStops: OptimizationStopRef[];
  proposedStops: OptimizationStopRef[];
  estimatedDistanceDeltaMeters: number | null;
  estimatedDurationDeltaSeconds: number | null;
  affectedDays: number[];
  constraintsRespected: string[];
  note: string;
  createdAt: string;
  expiresAt: string;
}

export type ExpensePaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "other";
export type ExpenseSplitMethod = "equal" | "exact" | "percentage" | "personal";
export type ValueProvenance = "estimated" | "manual" | "provider";

export interface ExpenseCategoryDTO {
  categoryId: string;
  name: string;
  parentCategoryId?: string | null;
  iconKey: string;
  isSystem: boolean;
  includedInBudget: boolean;
  sortOrder: number;
}

export interface TripParticipantDTO {
  participantId: string;
  name: string;
  isOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetCategoryAllocation {
  categoryId: string;
  allocatedMinor: number;
}

export interface RoadTripCostAssumptions {
  distanceKm: number | null;
  distanceSource: ValueProvenance | "unavailable";
  mileageKmPerUnit: number | null;
  fuelPriceMinor: number | null;
  fuelPriceSource: ValueProvenance | "unavailable";
  vehicleCount: number;
  isElectric: boolean;
  evEfficiencyKmPerKwh: number | null;
  estimatedFuelUnits: number | null;
  estimatedFuelCostMinor: number | null;
  tollEstimateMinor: number | null;
  tollSource: ValueProvenance | "unavailable";
  parkingEstimateMinor: number | null;
  parkingSource: ValueProvenance | "unavailable";
}

export interface BudgetAlertsConfig {
  enabled: boolean;
  thresholds: number[]; // e.g., [50, 80, 100]
  triggeredThresholds: number[];
}

export interface TripBudgetDTO {
  userId: string;
  itineraryId: string;
  currency: CurrencyCode;
  minorUnitScale: number;
  totalBudgetMinor: number;
  emergencyReserveMinor: number;
  categoryAllocations: BudgetCategoryAllocation[];
  roadTripAssumptions: RoadTripCostAssumptions;
  alertsConfig: BudgetAlertsConfig;
  version: number;
  updatedAt: string;
}

export interface ExpenseShareAllocation {
  participantId: string;
  amountMinor: number;
  percentage?: number; // 0..100 (up to 2 decimal places)
}

export interface TripExpenseDTO {
  expenseId: string;
  itineraryId: string;
  currency: CurrencyCode;
  amountMinor: number;
  categoryId: string;
  description: string;
  expenseDate: string; // YYYY-MM-DD
  dayNumber: number | null;
  paidByParticipantId: string;
  paymentMethod: ExpensePaymentMethod;
  splitMethod: ExpenseSplitMethod;
  shares: ExpenseShareAllocation[];
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSettlementDTO {
  settlementId: string;
  itineraryId: string;
  currency: CurrencyCode;
  fromParticipantId: string;
  toParticipantId: string;
  amountMinor: number;
  settlementDate: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}

export interface ParticipantBalanceDTO {
  participantId: string;
  name: string;
  isOwner: boolean;
  totalPaidMinor: number;
  totalAllocatedMinor: number;
  settlementsPaidMinor: number;
  settlementsReceivedMinor: number;
  netBalanceMinor: number;
}

export interface SettlementSuggestionDTO {
  fromParticipantId: string;
  fromName: string;
  toParticipantId: string;
  toName: string;
  amountMinor: number;
}

export interface CategoryComparisonDTO {
  categoryId: string;
  name: string;
  parentCategoryId: string | null;
  iconKey: string;
  includedInBudget: boolean;
  aiEstimatedMinor: number | null;
  allocatedMinor: number;
  actualMinor: number;
  remainingAllocatedMinor: number;
  utilizationPercent: number;
  isOverspent: boolean;
}

export interface DayComparisonDTO {
  dayNumber: number;
  estimatedDailyMinor: number | null;
  actualSpentMinor: number;
  perPersonActualMinor: number;
}

export interface BudgetThresholdAlertDTO {
  id: string;
  thresholdPercent: number;
  severity: "info" | "warning" | "error";
  scope: "trip" | "category";
  categoryId?: string;
  message: string;
  isNew: boolean;
}

export interface FinancialDashboardSummaryDTO {
  currency: CurrencyCode;
  minorUnitScale: number;
  participantCount: number;
  originalAiEstimatedGroupMinor: number | null;
  originalAiKnownSubtotalMinor: number;
  originalAiHasUnknownCosts: boolean;
  originalAiUnknownCategories: BudgetCategoryKey[];
  totalAllocatedBudgetMinor: number;
  categoryAllocatedSumMinor: number;
  allocationExceedsTotalBudget: boolean;
  emergencyReserveMinor: number;
  actualTotalMinor: number;
  actualPerPersonMinor: number;
  estimatedPerPersonMinor: number | null;
  remainingBudgetMinor: number;
  utilizationPercent: number;
  remainingPlannedCostsMinor: number | null;
  projectedTotalMinor: number | null;
  forecastIncompleteReason: string | null;
  budgetSurplusOrShortfallMinor: number | null;
  categoryComparisons: CategoryComparisonDTO[];
  dayComparisons: DayComparisonDTO[];
  alerts: BudgetThresholdAlertDTO[];
}

export interface TripFinanceSnapshotDTO {
  itineraryId: string;
  budget: TripBudgetDTO;
  categories: ExpenseCategoryDTO[];
  participants: TripParticipantDTO[];
  expenses: TripExpenseDTO[];
  settlements: ExpenseSettlementDTO[];
  balances: ParticipantBalanceDTO[];
  settlementSuggestions: SettlementSuggestionDTO[];
  dashboard: FinancialDashboardSummaryDTO;
}

// ============================================================
// Component 09: AI Travel Assistant & Intelligent Modification
// ============================================================

export type AssistantIntentType =
  | "general_question"
  | "activity_modification"
  | "day_modification"
  | "destination_modification"
  | "budget_optimization"
  | "route_optimization"
  | "transportation_modification"
  | "accommodation_modification"
  | "trip_extension"
  | "trip_shortening"
  | "preference_modification"
  | "clarification_required";

export type AssistantEntrySource =
  | "itinerary"
  | "day"
  | "activity"
  | "budget"
  | "route";

export interface AssistantModificationContext {
  entrySource: AssistantEntrySource;
  selectedDayNumber?: number | null;
  selectedActivityId?: string | null;
  selectedActivityName?: string | null;
  focusNote?: string;
}

export type ModificationOperationType =
  | "add_activity"
  | "replace_activity"
  | "remove_activity"
  | "adjust_activity_timing"
  | "modify_day"
  | "add_destination"
  | "remove_destination"
  | "extend_trip"
  | "shorten_trip"
  | "update_accommodation"
  | "update_transportation"
  | "optimize_budget"
  | "optimize_route";

export interface AssistantActivityPayload {
  id?: string;
  name: string;
  description: string;
  category: string;
  location: string;
  schedule: {
    period: "morning" | "afternoon" | "evening" | "night";
    startTime?: string;
    endTime?: string;
  };
  estimatedDurationMinutes: number | null;
  estimatedCost?: {
    amount: number | null;
    currency: string;
    scope: "per-person" | "group" | "unknown";
    note?: string;
  };
  isMandatory: boolean;
}

export interface AssistantModificationOperation {
  op: ModificationOperationType;
  dayNumber?: number;
  targetActivityId?: string;
  targetActivityName?: string;
  newActivity?: AssistantActivityPayload;
  timing?: {
    period?: "morning" | "afternoon" | "evening" | "night";
    startTime?: string;
    endTime?: string;
  };
  dayUpdate?: {
    title?: string;
    theme?: string;
    primaryDestination?: string;
    overnightStay?: {
      area: string;
      style: string;
      estimatedCostPerNight?: number | null;
      note?: string;
    };
  };
  destinationName?: string;
  insertAfterDestination?: string | null;
  deltaDays?: number;
  newDayTemplate?: {
    title: string;
    theme: string;
    primaryDestination: string;
    activities: AssistantActivityPayload[];
    overnightStay?: {
      area: string;
      style: string;
      estimatedCostPerNight?: number | null;
      note?: string;
    };
  };
  removeDayNumbers?: number[];
  accommodationPreference?: AccommodationPreference;
  transportMode?: TransportMode;
  localTransport?: LocalTransportPreference;
  routeDestinationOrder?: string[];
  reason: string;
}

export interface ProposalActivityDiffItem {
  dayNumber: number;
  activityId: string;
  name: string;
  location: string;
  scheduleLabel?: string;
  changeType: "added" | "removed" | "modified";
  beforeSummary?: string;
  afterSummary?: string;
  reason?: string;
}

export interface ProposalBudgetImpact {
  previousEstimatedGroupMinor: number | null;
  revisedEstimatedGroupMinor: number | null;
  currency: string;
  deltaMinor: number | null;
  note: string;
}

export interface ProposalRouteImpact {
  previousDistanceMeters: number | null;
  revisedDistanceMeters: number | null;
  previousDurationSeconds: number | null;
  revisedDurationSeconds: number | null;
  summary: string;
}

export interface ProposalDurationImpact {
  previousDays: number;
  revisedDays: number;
}

export type ProposalApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "superseded"
  | "infeasible";

export interface ItineraryModificationProposalDTO {
  proposalId: string;
  itineraryId: string;
  conversationId: string;
  originalItineraryVersion: number;
  userInstruction: string;
  intent: AssistantIntentType;
  summary: string;
  affectedDays: number[];
  operations: AssistantModificationOperation[];
  reasons: string[];
  addedActivities: ProposalActivityDiffItem[];
  removedActivities: ProposalActivityDiffItem[];
  modifiedActivities: ProposalActivityDiffItem[];
  budgetImpact: ProposalBudgetImpact;
  routeImpact: ProposalRouteImpact;
  durationImpact: ProposalDurationImpact;
  warnings: string[];
  limitations: string[];
  conflictsWithCompletedActivities: string[];
  requiresExplicitConfirmation: boolean;
  clarificationQuestions: string[];
  status: ProposalApprovalStatus;
  validationStatus: "valid" | "infeasible" | "needs_confirmation";
  rejectionReason?: string;
  appliedVersionId?: string;
  appliedItineraryVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ItineraryVersionDTO {
  versionId: string;
  itineraryId: string;
  versionNumber: number;
  parentVersionNumber: number | null;
  modificationInstruction: string;
  modificationSummary: string;
  isOriginal: boolean;
  isCurrent: boolean;
  proposalId: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface AssistantConversationDTO {
  conversationId: string;
  itineraryId: string;
  title: string;
  summaryDigest: string;
  messageCount: number;
  lastMessageAt: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantMessageDTO {
  messageId: string;
  conversationId: string;
  itineraryId: string;
  role: "user" | "assistant";
  content: string;
  intent?: AssistantIntentType;
  context?: AssistantModificationContext;
  proposalId?: string;
  proposal?: ItineraryModificationProposalDTO;
  suggestedInstructions?: string[];
  verificationNote?: string;
  isVerifiedFactual?: boolean;
  status: "completed" | "failed";
  retryable?: boolean;
  createdAt: string;
}

export interface AssistantChatSnapshotDTO {
  itineraryId: string;
  itineraryVersion: number;
  activeConversation: AssistantConversationDTO | null;
  conversations: AssistantConversationDTO[];
  messages: AssistantMessageDTO[];
  pendingProposals: ItineraryModificationProposalDTO[];
  versions: ItineraryVersionDTO[];
  suggestedInstructions: string[];
}

// ============================================================
// Component 10: My Trips & Trip Lifecycle Management
// ============================================================

export type TripFilterCategory =
  | "all"
  | "upcoming"
  | "ongoing"
  | "drafts"
  | "completed"
  | "saved"
  | "archived";

export type TripSortOption =
  | "updated_desc"
  | "departure_asc"
  | "created_desc"
  | "completed_desc";

export interface OngoingTripSnapshot {
  currentDayNumber: number;
  calendarDayNumber: number | null;
  currentDestination: string;
  nextPendingActivity: {
    id: string;
    name: string;
    scheduleLabel?: string;
  } | null;
  completedActivities: number;
  totalActivities: number;
  remainingBudgetMinor: number | null;
  allocatedBudgetMinor: number | null;
  currency: string;
}

export interface CompletedTripSnapshot {
  durationDays: number;
  completedActivities: number;
  totalActivities: number;
  visitedDestinations: string[];
  actualExpensesMinor: number;
  originalBudgetMinor: number;
  surplusOrShortfallMinor: number;
  currency: string;
  completedAt: string | null;
}

export interface ManagedTripSummaryDTO {
  id: string;
  itineraryVersion: number;
  title: string;
  destinations: string[];
  regionLabel: string;
  countryLabel: string;
  startDate: string | null;
  endDate: string | null;
  preferredMonth: string | null;
  dateMode: "fixed" | "flexible";
  totalDurationDays: number;
  travellerCount: number;
  currency: string;
  estimatedGroupBudget: number | null;
  lifecycleStatus: TripLifecycleStatus;
  isUpcoming: boolean;
  startsInDays: number | null;
  suggestedTransition: TripSuggestedTransition | null;
  isSaved: boolean;
  isArchived: boolean;
  dateRevalidationWarnings: string[];
  activityProgress: {
    completed: number;
    skipped: number;
    total: number;
  };
  ongoingSummary: OngoingTripSnapshot | null;
  completedSummary: CompletedTripSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface TravelStatisticsDTO {
  totalTrips: number;
  upcomingCount: number;
  ongoingCount: number;
  completedCount: number;
  savedCount: number;
  archivedCount: number;
  cancelledCount: number;
  totalRecordedSpendMinor: number;
  currency: string;
  visitedDestinationsCount: number;
  visitedDestinations: string[];
  recordedTravelDays: number;
  completedActivitiesCount: number;
  expensesByCurrency: { currency: CurrencyCode; totalMinor: number }[];
  hasMixedCurrencies: boolean;
  actualRecordedDistanceKm: number | null;
  actualDistanceNote: string;
}

export interface SyncedTripDraftDTO {
  id: string;
  accountId: string;
  title?: string;
  currentStep: number;
  state: Record<string, unknown>;
  updatedAt: string;
}

export interface TripHubResponseDTO {
  items: ManagedTripSummaryDTO[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  stats: TravelStatisticsDTO;
}

// ============================================================
// Component 11: Trip Sharing, PDF Export & Offline Access
// ============================================================

export type ShareSectionKey =
  | "overview"
  | "itinerary"
  | "route"
  | "estimatedBudget"
  | "recommendations"
  | "packingChecklist"
  | "actualExpenses"
  | "personalNotes";

export const DEFAULT_SHARE_SECTIONS: ShareSectionKey[] = [
  "overview",
  "itinerary",
  "route",
  "estimatedBudget",
  "recommendations",
  "packingChecklist",
];

export type ShareExpirationDays = 7 | 30 | 90 | null;

export interface TripShareSummaryDTO {
  shareId: string;
  tripId: string;
  itineraryVersion: number;
  selectedSections: ShareSectionKey[];
  tokenHint: string;
  status: "active" | "revoked" | "expired";
  needsRefresh: boolean;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface CreateTripShareResponseDTO {
  share: TripShareSummaryDTO;
  shareToken: string;
  sharePath: string;
  publicApiPath: string;
}

export interface PublicSharedDayActivity {
  name: string;
  description: string;
  category: string;
  location: string;
  scheduleLabel?: string;
  estimatedDurationMinutes: number | null;
  estimatedCostLabel?: string;
  isMandatory: boolean;
  verificationStatus: VerificationStatus;
  personalNote?: string;
}

export interface PublicSharedDayPlan {
  dayNumber: number;
  calendarDateLabel: string | null;
  title: string;
  theme: string;
  primaryDestination: string;
  activities: PublicSharedDayActivity[];
  overnightStay?: {
    area: string;
    style: string;
    note?: string;
  };
  estimatedDailyLabel?: string;
}

export interface PublicSharedItineraryPayload {
  title: string;
  summary?: string;
  dateLabel: string;
  travellerLabel: string;
  transportLabel: string;
  totalDurationDays: number;
  travellerCount: number;
  destinationSequence: string[];
  itineraryVersion: number;
  snapshotCreatedAt: string;
  lastUpdatedAt: string;
  selectedSections: ShareSectionKey[];
  overview?: {
    summary: string;
    overnightStayRecommendations: GeneratedItinerary["overnightStayRecommendations"];
    transportationRequirements: {
      primaryMode: string;
      localTransport: string;
      notes: string[];
    };
  };
  days?: PublicSharedDayPlan[];
  routeSummary?: {
    mode: RoutingTransportMode;
    totalDistanceMeters: number | null;
    totalDrivingSeconds: number | null;
    verificationStatus: RouteVerificationStatus;
    attributionText: string;
    limitations: string[];
    daySummaries: {
      dayNumber: number;
      totalDistanceMeters: number | null;
      drivingDurationSeconds: number | null;
      warnings: string[];
    }[];
  } | null;
  estimatedBudget?: {
    currency: string;
    estimatedTotalGroupCost: number | null;
    estimatedTotalPerPersonCost: number | null;
    hasUnknownCosts: boolean;
    items: {
      category: BudgetCategoryKey;
      label: string;
      groupAmount: number | null;
      perPersonAmount: number | null;
      includedInBudget: boolean;
    }[];
    note?: string;
  };
  recommendations?: {
    recommendations: string[];
    travelAdvisories: string[];
    assumptions: string[];
    limitations: string[];
  };
  packingChecklist?: {
    item: string;
    category: string;
    essential: boolean;
  }[];
  actualExpenses?: {
    currency: CurrencyCode;
    totalActualMinor: number;
    perPersonActualMinor: number;
    items: {
      description: string;
      categoryName: string;
      amountMinor: number;
      expenseDate: string;
      dayNumber: number | null;
    }[];
  };
  disclaimers: string[];
}

export interface PublicShareViewDTO {
  shareId: string;
  itineraryVersion: number;
  createdAt: string;
  expiresAt: string | null;
  snapshot: PublicSharedItineraryPayload;
}

export interface OfflineTripPackageDTO {
  packageVersion: number;
  itineraryId: string;
  accountId: string;
  itineraryVersion: number;
  contentHash: string;
  downloadedAt: string;
  serverUpdatedAt: string;
  record: {
    id: string;
    userId: string;
    status: "completed";
    itineraryVersion: number;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    userState: ItineraryUserState;
    providerModel: string;
    createdAt: string;
    updatedAt: string;
  };
  route: ItineraryRouteRecord | null;
  finance: TripFinanceSnapshotDTO;
  summary: ManagedTripSummaryDTO;
  weatherSnapshot?: TripWeatherSnapshotDTO | null;
}

export interface TripVersionCheckDTO {
  itineraryId: string;
  itineraryVersion: number;
  metadataVersion: number;
  budgetVersion: number;
  serverUpdatedAt: string;
  userStateUpdatedAt: string;
  financeUpdatedAt: string;
  isDeleted: boolean;
}

export type SyncOperationType =
  | "expense_create"
  | "expense_update"
  | "expense_delete"
  | "activity_status"
  | "activity_note"
  | "packing_update";

export interface OfflineSyncOperationInput {
  operationId: string;
  tripId: string;
  type: SyncOperationType;
  clientTimestamp: string;
  baseItineraryVersion?: number;
  baseMetadataVersion?: number;
  payload: Record<string, unknown>;
}

export interface SyncOperationResultDTO {
  operationId: string;
  tripId: string;
  type: SyncOperationType;
  status: "applied" | "duplicate" | "conflict" | "rejected";
  code?: string;
  message?: string;
  serverVersion?: number;
  serverSnapshot?: unknown;
  resolvedEntityId?: string;
}

export interface OfflineSyncBatchResponseDTO {
  processedAt: string;
  results: SyncOperationResultDTO[];
  refreshedTripIds: string[];
}

// ============================================================
// Component 12: Weather Integration, Impacts & Smart Alerts
// ============================================================

export type WeatherConditionCode =
  | "clear"
  | "partly_cloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "heavy_rain"
  | "thunderstorm"
  | "snow"
  | "heavy_snow"
  | "sleet"
  | "windy"
  | "unknown";

export type ForecastHorizonKind =
  | "current"
  | "short_term_forecast"
  | "historical_climate"
  | "unavailable";

export type WeatherDataStatus = "available" | "partial" | "unavailable";

export interface WeatherUnitsMetadata {
  temperature: "C";
  precipitationMm: "mm";
  snowfallCm: "cm";
  snowDepthCm: "cm";
  windSpeedKmh: "km/h";
  visibilityKm: "km";
}

export interface HourlyWeatherPoint {
  timeIso: string; // Local ISO timestamp
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  conditionCode: WeatherConditionCode;
  conditionLabel: string;
  precipitationProbabilityPct: number | null;
  rainfallMm: number | null;
  snowfallCm: number | null;
  snowDepthCm: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  humidityPct: number | null;
  visibilityKm: number | null;
}

export interface NormalizedWeatherObservation {
  locationId: string;
  locationName: string;
  latitude: number | null;
  longitude: number | null;
  elevationMeters: number | null;
  timezone: string;
  forecastDate: string; // YYYY-MM-DD
  horizonKind: ForecastHorizonKind;
  dataStatus: WeatherDataStatus;
  currentTempC: number | null;
  tempMinC: number | null;
  tempMaxC: number | null;
  apparentTempMinC: number | null;
  apparentTempMaxC: number | null;
  conditionCode: WeatherConditionCode;
  conditionLabel: string;
  precipitationProbabilityPct: number | null;
  rainfallMm: number | null;
  snowfallCm: number | null;
  snowfallProbabilityPct: number | null; // Null unless explicitly provided (never inferred from general precip)
  snowDepthCm: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  humidityPct: number | null;
  visibilityKm: number | null;
  sunriseIso: string | null;
  sunsetIso: string | null;
  hourly: HourlyWeatherPoint[];
  providerSource: string;
  attributionText: string;
  attributionUrl: string | null;
  forecastGeneratedAt: string | null;
  lastUpdatedAt: string;
  units: WeatherUnitsMetadata;
  note?: string;
}

export interface OfficialWeatherAlert {
  id: string;
  senderName: string;
  event: string;
  severity: "advisory" | "watch" | "warning" | "extreme";
  startIso: string;
  endIso: string;
  description: string;
  source: string;
}

export interface HistoricalClimatePeriod {
  locationName: string;
  latitude: number | null;
  longitude: number | null;
  elevationMeters: number | null;
  month: number; // 1..12
  monthLabel: string;
  referencePeriodLabel: string;
  meanTempMinC: number | null;
  meanTempMaxC: number | null;
  avgMonthlyRainfallMm: number | null;
  avgSnowfallCm: number | null;
  avgSnowDepthCm: number | null;
  rainyDaysEstimate: number | null;
  snowfallPatternNote: string;
  travelConsiderations: string[];
  providerSource: string;
  attributionText: string;
  isHistoricalGuidance: true;
  lastUpdatedAt: string;
}

export type WeatherImpactActivityCategory =
  | "trekking"
  | "outdoor_sightseeing"
  | "water_sports"
  | "camping"
  | "mountain_driving"
  | "boating"
  | "adventure"
  | "spiritual_visit"
  | "indoor"
  | "long_distance_travel";

export type WeatherImpactLevel =
  | "no_concern"
  | "potential_disruption"
  | "significant_disruption"
  | "insufficient_data";

export interface ActivityWeatherImpactDTO {
  activityId: string;
  activityName: string;
  locationName: string;
  category: WeatherImpactActivityCategory;
  impactLevel: WeatherImpactLevel;
  headline: string;
  reasons: string[];
  recommendations: string[];
  officialAdvisoryNotice: string;
}

export interface LocationDayWeatherEntry {
  locationKey: string;
  locationName: string;
  role: "primary" | "intermediate" | "overnight" | "activity";
  observation: NormalizedWeatherObservation | null;
  historicalGuidance: HistoricalClimatePeriod | null;
  officialAlerts: OfficialWeatherAlert[];
}

export interface DayWeatherBundleDTO {
  dayNumber: number;
  dateLabel: string | null;
  horizonKind: ForecastHorizonKind;
  primaryLocationName: string;
  locations: LocationDayWeatherEntry[];
  overallImpactLevel: WeatherImpactLevel;
  impactSummary: string;
  snowfallInsight: {
    hasForecastSnowfall: boolean;
    hasExistingSnowDepth: boolean;
    snowfallCm: number | null;
    snowDepthCm: number | null;
    freezingRisk: boolean;
    summary: string;
    disclaimer: string;
  } | null;
  activityImpacts: ActivityWeatherImpactDTO[];
}

export interface WeatherPackingSuggestionDTO {
  suggestionId: string;
  item: string;
  category: string;
  essential: boolean;
  reason: string;
  trigger:
    | "cold"
    | "snowfall"
    | "rain"
    | "hot"
    | "sunlight"
    | "outdoor"
    | "wind";
}

export interface TripWeatherSnapshotDTO {
  itineraryId: string;
  itineraryVersion: number;
  providerSource: string;
  attributionText: string;
  attributionUrl: string | null;
  cacheableByPolicy: boolean;
  forecastHorizonDays: number;
  horizonCoverageSummary: {
    forecastDaysCount: number;
    historicalDaysCount: number;
    unavailableDaysCount: number;
    note: string;
  };
  days: DayWeatherBundleDTO[];
  packingSuggestions: WeatherPackingSuggestionDTO[];
  officialAlerts: OfficialWeatherAlert[];
  disclaimers: string[];
  generatedAt: string;
  lastUpdatedAt: string;
  expiresAt: string | null;
}

export type WeatherAlertType =
  | "forecast_available"
  | "significant_forecast_change"
  | "heavy_precipitation"
  | "snowfall"
  | "extreme_temperature"
  | "strong_winds"
  | "official_weather_warning"
  | "activity_disruption"
  | "pre_departure_summary";

export type WeatherAlertSourceKind =
  | "provider_forecast"
  | "application_impact_assessment"
  | "official_warning";

export interface TravelWeatherAlertDTO {
  alertId: string;
  tripId: string;
  dedupKey: string;
  alertType: WeatherAlertType;
  sourceKind: WeatherAlertSourceKind;
  sourceLabel: string;
  severity: "info" | "warning" | "critical";
  affectedDestination: string;
  affectedDate: string | null;
  dayNumber: number | null;
  title: string;
  message: string;
  preparationGuidance: string[];
  isRead: boolean;
  resolvedAt: string | null;
  createdAt: string;
  lastNotifiedAt: string;
}

export interface NotificationPreferenceDTO {
  userId: string;
  pushEnabled: boolean;
  tripReminders: boolean;
  weatherAlerts: boolean;
  budgetAlerts: boolean;
  activityReminders: boolean;
  aiGenerationUpdates: boolean;
  appAnnouncements: boolean;
  promotionalNotifications: boolean;
  forecastAvailable: boolean;
  significantChanges: boolean;
  heavyPrecipitation: boolean;
  snowfall: boolean;
  extremeTemperatures: boolean;
  strongWinds: boolean;
  officialWarnings: boolean;
  activityDisruptions: boolean;
  preDepartureSummary: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  updatedAt: string;
}

export interface DevicePushTokenDTO {
  token: string;
  platform: "android" | "ios" | "web";
  deviceLabel?: string;
  updatedAt: string;
}

// ============================================================
// Component 13: Profile, Personalization, Settings & Security
// ============================================================

export type UserAuthMethod = "email_token" | "password" | "guest";

export interface UserProfileDTO {
  userId: string;
  displayName: string;
  email: string;
  pendingEmail: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  defaultDepartureCity: string | null;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  authMethod: UserAuthMethod;
  hasPassword: boolean;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserTravelPreferencesDTO {
  userId: string;
  schemaVersion: number;
  defaultDepartureLocation: LocationStop | null;
  preferredTravelStyle: TravellerType | null;
  preferredTransportMode: TransportMode | null;
  vehicleType: VehicleType | null;
  fuelType: FuelType | null;
  vehicleEfficiencyKmPerUnit: string | null;
  maxDailyDrivingHours: number | null;
  accommodationCategory: AccommodationPreference | null;
  preferredDailyBudgetPerPersonMinor: number | null;
  preferredBudgetCurrency: CurrencyCode;
  travelInterests: TravelInterest[];
  travelPace: TravelPace | null;
  dietaryPreferences: string;
  accessibilityRequirements: string;
  walkingPreference: LocalTransportPreference | null;
  additionalTravelInstructions: string;
  updatedAt: string;
}

export type SupportedLanguage = "en" | "hi";
export type DistanceUnit = "km" | "mi";
export type TemperatureUnit = "C" | "F";
export type TimeFormatOption = "24h" | "12h";
export type DateFormatOption = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type FuelEfficiencyUnit = "km/L" | "L/100km" | "mpg";
export type AppearanceMode = "light" | "dark" | "system";

export interface ApplicationPreferencesDTO {
  userId: string;
  schemaVersion: number;
  language: SupportedLanguage;
  preferredCurrency: CurrencyCode;
  distanceUnit: DistanceUnit;
  temperatureUnit: TemperatureUnit;
  timeFormat: TimeFormatOption;
  dateFormat: DateFormatOption;
  fuelEfficiencyUnit: FuelEfficiencyUnit;
  appearanceMode: AppearanceMode;
  updatedAt: string;
}

export interface PrivacyPreferencesDTO {
  userId: string;
  schemaVersion: number;
  aiPersonalizationEnabled: boolean;
  analyticsOptIn: boolean;
  analyticsConsentUpdatedAt: string | null;
  updatedAt: string;
}

export interface UserSessionDTO {
  sessionId: string;
  deviceLabel: string;
  platform: string;
  authMethod: UserAuthMethod;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
  isRevoked: boolean;
}

export interface PublicLinkOverviewItemDTO {
  shareId: string;
  tripId: string;
  tripTitle: string;
  tokenHint: string;
  selectedSections: ShareSectionKey[];
  status: "active" | "revoked" | "expired";
  expiresAt: string | null;
  createdAt: string;
  accessCount: number;
}

export type SupportTicketCategory =
  | "bug_report"
  | "feature_request"
  | "account_help"
  | "trip_issue"
  | "feedback";

export type SupportTicketStatus =
  | "submitted"
  | "open"
  | "in_review"
  | "in_progress"
  | "awaiting_user"
  | "resolved"
  | "closed";

export type SupportTicketPriority = "low" | "medium" | "high" | "urgent";

export interface SupportTicketReplyDTO {
  replyId: string;
  authorType: "user" | "admin";
  authorLabel: string;
  body: string;
  createdAt: string;
}

export interface SupportTicketDTO {
  ticketId: string;
  userId: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  diagnosticsIncluded: boolean;
  diagnosticsSummary: Record<string, string> | null;
  status: SupportTicketStatus;
  priority?: SupportTicketPriority;
  assignedAdminId?: string | null;
  replies?: SupportTicketReplyDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface DataExportRequestDTO {
  exportId: string;
  status: "ready" | "expired";
  format: "json";
  createdAt: string;
  expiresAt: string;
  downloadToken?: string;
  payloadSizeBytes: number;
}

export interface AccountDeletionResultDTO {
  deletionId: string;
  status: "processing" | "completed" | "failed";
  requestedAt: string;
  completedAt: string | null;
  deletedCounts: {
    itineraries: number;
    versions: number;
    drafts: number;
    expenses: number;
    settlements: number;
    conversations: number;
    shares: number;
    pushTokens: number;
    weatherRecords: number;
    jobsCancelled: number;
    sessionsRevoked: number;
  };
  retentionNotice: string;
}

export interface AccountSettingsBundleDTO {
  profile: UserProfileDTO;
  travelPreferences: UserTravelPreferencesDTO;
  applicationPreferences: ApplicationPreferencesDTO;
  notificationPreferences: NotificationPreferenceDTO;
  privacyPreferences: PrivacyPreferencesDTO;
}

// ============================================================
// Component 14: Admin Panel, RBAC, Cost Controls & Business Analytics
// ============================================================

export type AdminRoleSlug =
  | "super_admin"
  | "operations_manager"
  | "content_manager"
  | "support_executive"
  | "readonly_analyst";

export type AdminPermission =
  | "admin:dashboard:read"
  | "admin:users:read"
  | "admin:users:manage"
  | "admin:trips:read"
  | "admin:trips:retry"
  | "admin:destinations:read"
  | "admin:destinations:write"
  | "admin:destinations:publish"
  | "admin:ai:read"
  | "admin:ai:configure"
  | "admin:prompts:read"
  | "admin:prompts:manage"
  | "admin:usage:read"
  | "admin:pricing:manage"
  | "admin:cost_controls:manage"
  | "admin:health:read"
  | "admin:jobs:read"
  | "admin:jobs:retry"
  | "admin:support:read"
  | "admin:support:manage"
  | "admin:notifications:read"
  | "admin:notifications:send"
  | "admin:config:read"
  | "admin:config:write"
  | "admin:analytics:read"
  | "admin:roles:read"
  | "admin:roles:manage"
  | "admin:audit:read";

export interface AdminRoleDefinitionDTO {
  roleSlug: AdminRoleSlug;
  displayName: string;
  description: string;
  permissions: AdminPermission[];
  isSystemRole: boolean;
  updatedAt: string;
}

export interface AdminAccountDTO {
  adminId: string;
  email: string;
  name: string;
  roleSlug: AdminRoleSlug;
  extraPermissions: AdminPermission[];
  effectivePermissions: AdminPermission[];
  mfaEnabled: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSessionDTO {
  sessionId: string;
  adminId: string;
  mfaVerified: boolean;
  deviceLabel: string;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
  isRevoked: boolean;
}

export interface UserUsageLimitOverrideDTO {
  dailyGenerationLimit: number | null;
  dailyAssistantLimit: number | null;
}

export interface AdminUserSummaryDTO {
  userId: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  authMethod: UserAuthMethod;
  isSuspended: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  deletionStatus: "none" | "processing" | "completed" | "failed";
  usageLimitOverrides: UserUsageLimitOverrideDTO;
  tripCount: number;
  aiRequestCount: number;
  supportTicketCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDetailDTO extends AdminUserSummaryDTO {
  defaultDepartureCity: string | null;
  tripStats: TravelStatisticsDTO;
  aiUsage: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedCostUsd: number | null;
  };
  supportTickets: SupportTicketDTO[];
  activeSessionCount: number;
}

export interface AdminTripOperationRowDTO {
  tripId: string | null;
  jobId: string | null;
  userId: string;
  title: string;
  lifecycleStatus: TripLifecycleStatus | null;
  generationStatus: GenerationJobStatus | "completed_no_job";
  durationDays: number;
  providerModel: string;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: number | null;
  sanitizedError: string | null;
  retryable: boolean;
  createdAt: string;
}

export type DestinationContentStatus = "draft" | "published" | "archived";

export interface DestinationContentDTO {
  id: string;
  name: string;
  cities: string[];
  stateOrRegion: string;
  region: string;
  country: string;
  coverImage: string;
  imageAttribution: string | null;
  shortDescription: string;
  categories: string[];
  recommendedMonths: string[];
  recommendedDuration: {
    minDays: number;
    maxDays: number;
    label: string;
  };
  estimatedDailyExpenses?: {
    currency: "INR";
    minPerPersonPerDay: number;
    maxPerPersonPerDay: number;
    tier: "budget" | "moderate" | "luxury";
    note: string;
  };
  coordinates: {
    latitude: number;
    longitude: number;
  };
  majorAttractions: string[];
  travelTips: string[];
  travelConsiderations: string[];
  informationSources: string[];
  status: DestinationContentStatus;
  isFeatured: boolean;
  displayPriority: number;
  verifiedAt: string | null;
  version: number;
  updatedByAdminId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PromptFeatureKey = "discovery" | "itinerary" | "assistant";

export interface PromptVersionDTO {
  promptId: string;
  feature: PromptFeatureKey;
  version: string;
  title: string;
  editableGuidance: string;
  immutableSecurityNotice: string;
  status: "draft" | "published" | "archived";
  changeNote: string;
  createdByAdminId: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TrackedProviderName =
  | "gemini"
  | "geoapify"
  | "google_maps"
  | "open_meteo"
  | "openweather"
  | "curated";

export type TrackedServiceCategory =
  | "ai"
  | "maps"
  | "geocoding"
  | "routing"
  | "weather";

export interface ProviderPricingVersionDTO {
  pricingId: string;
  provider: TrackedProviderName;
  service: TrackedServiceCategory;
  modelOrTier: string;
  currency: "USD";
  unitType: "per_1m_tokens" | "per_1k_requests" | "per_request";
  inputRate: number | null;
  outputRate: number | null;
  flatRequestRate: number | null;
  pricingAvailable: boolean;
  effectiveFrom: string;
  notes: string;
  updatedByAdminId: string | null;
  createdAt: string;
}

export interface ProviderUsageRecordDTO {
  recordId: string;
  provider: TrackedProviderName;
  service: TrackedServiceCategory;
  feature: string;
  userIdHash: string | null;
  requestQuantity: number;
  inputTokens: number;
  outputTokens: number;
  status: "success" | "failure";
  latencyMs: number;
  pricingVersionId: string | null;
  currency: "USD";
  estimatedCostUsd: number | null;
  timestamp: string;
}

export interface ProviderInvoiceReconciliationDTO {
  reconciliationId: string;
  provider: TrackedProviderName;
  billingPeriod: string; // YYYY-MM
  actualBilledUsd: number;
  estimatedUsageUsd: number | null;
  varianceUsd: number | null;
  invoiceReference: string;
  notes: string;
  recordedByAdminId: string;
  createdAt: string;
}

export interface CostControlConfigDTO {
  dailyEstimatedSpendLimitUsd: number | null;
  monthlyEstimatedSpendLimitUsd: number | null;
  warningThresholdPct: number;
  emergencyAiDisabled: boolean;
  emergencyDisableReason: string | null;
  exceededPolicy: "warn_only" | "throttle_ai" | "disable_new_generation";
}

export interface FeatureFlagsDTO {
  aiGenerationEnabled: boolean;
  aiAssistantEnabled: boolean;
  aiDiscoveryEnabled: boolean;
  exploreRemoteCatalogueEnabled: boolean;
  weatherMonitoringEnabled: boolean;
  tripSharingEnabled: boolean;
  offlineSyncEnabled: boolean;
  analyticsCollectionEnabled: boolean;
}

export interface ApplicationConfigurationDTO {
  configVersion: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  minSupportedAppVersion: string;
  recommendedAppVersion: string;
  approvedAiModel: string;
  dailyItineraryGenerationLimit: number;
  dailyAssistantRequestLimit: number;
  maxTripDays: number;
  aiMaxInputChars: number;
  aiMaxOutputTokens: number;
  aiRequestTimeoutMs: number;
  aiMaxRetries: number;
  weatherRefreshIntervalMinutes: number;
  notificationDailyCapPerUser: number;
  defaultCurrency: CurrencyCode;
  defaultLanguage: SupportedLanguage;
  featureFlags: FeatureFlagsDTO;
  costControls: CostControlConfigDTO;
  updatedByAdminId: string | null;
  updatedAt: string;
}

export interface PublicAppConfigDTO {
  configVersion: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  minSupportedAppVersion: string;
  recommendedAppVersion: string;
  maxTripDays: number;
  defaultCurrency: CurrencyCode;
  defaultLanguage: SupportedLanguage;
  featureFlags: FeatureFlagsDTO;
}

export interface AppConfigVersionHistoryItemDTO {
  versionId: string;
  configVersion: number;
  snapshot: ApplicationConfigurationDTO;
  changeNote: string;
  changedByAdminId: string | null;
  createdAt: string;
}

export type ServiceHealthState =
  | "operational"
  | "degraded"
  | "unavailable"
  | "unknown";

export interface ServiceHealthRecordDTO {
  serviceKey:
    | "backend_api"
    | "mongodb"
    | "ai_provider"
    | "geo_routing"
    | "weather_provider"
    | "background_worker"
    | "notifications"
    | "media_storage";
  displayName: string;
  status: ServiceHealthState;
  lastSuccessfulCheckAt: string | null;
  lastCheckedAt: string;
  latencyMs: number | null;
  sanitizedDetail: string;
}

export type AdminBackgroundJobType =
  | "itinerary_generation"
  | "weather_monitoring"
  | "data_export"
  | "account_deletion";

export interface AdminBackgroundJobDTO {
  jobId: string;
  jobType: AdminBackgroundJobType;
  userId: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  stageLabel: string;
  attempt: number;
  maxAttempts: number;
  sanitizedError: string | null;
  retryable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSupportTicketDetailDTO extends SupportTicketDTO {
  userEmail: string | null;
  internalNotes: {
    noteId: string;
    adminId: string;
    body: string;
    createdAt: string;
  }[];
  hasAttachment: boolean;
}

export type AnnouncementAudience =
  | "all_opted_in"
  | "active_last_30d"
  | "upcoming_trip_owners";

export interface AnnouncementDTO {
  announcementId: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  status: "draft" | "scheduled" | "sent" | "cancelled";
  scheduledFor: string | null;
  sentAt: string | null;
  eligibleRecipientCount: number;
  deliveredCount: number;
  testModeOnly: boolean;
  createdByAdminId: string;
  createdAt: string;
  updatedAt: string;
}

export type AnalyticsEventName =
  | "user_registered"
  | "first_trip_created"
  | "itinerary_generated"
  | "itinerary_failed"
  | "ai_modified"
  | "trip_saved"
  | "journey_started"
  | "journey_completed"
  | "pdf_exported"
  | "trip_shared"
  | "offline_downloaded";

export interface AnalyticsEventDTO {
  eventId: string;
  eventName: AnalyticsEventName;
  userIdHash: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface AdminAuditLogDTO {
  auditId: string;
  adminId: string;
  adminEmail: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  reason: string | null;
  requestId: string | null;
  outcome: "success" | "failure";
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminDashboardMetricsDTO {
  rangeDays: number;
  metricDefinitions: Record<string, string>;
  users: {
    totalRegistered: number;
    newRegistrations: number;
    dailyActiveUsers: number | null;
    monthlyActiveUsers: number | null;
    activeUsersSourceNote: string;
  };
  trips: {
    totalGenerated: number;
    successfulGenerations: number;
    failedGenerations: number;
    upcomingTrips: number;
    ongoingTrips: number;
    completedTrips: number;
  };
  operations: {
    aiRequestVolume: number;
    estimatedApiSpendUsd: number | null;
    pendingSupportTickets: number;
    jobsByStatus: Record<string, number>;
  };
  series: {
    date: string;
    registrations: number;
    generations: number;
    aiRequests: number;
    estimatedCostUsd: number;
  }[];
  serviceHealth: ServiceHealthRecordDTO[];
}
