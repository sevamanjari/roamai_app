import crypto from "node:crypto";
import mongoose from "mongoose";
import { AIUsageModel } from "../models/AIUsage.js";
import { GenerationJobModel } from "../models/GenerationJob.js";
import {
  ExpenseCategoryModel,
  ExpenseSettlementModel,
  toExpenseCategoryDTO,
  toExpenseSettlementDTO,
  toTripBudgetDTO,
  toTripExpenseDTO,
  toTripParticipantDTO,
  TripBudgetModel,
  TripExpenseModel,
  TripParticipantModel,
} from "../models/FinancialModels.js";
import {
  ItineraryRouteModel,
  ProviderUsageModel,
  ResolvedLocationCacheModel,
  RouteOptimizationProposalModel,
  RouteSegmentCacheModel,
  toItineraryRouteRecord,
} from "../models/GeoModels.js";
import { ItineraryModel } from "../models/Itinerary.js";
import { ItineraryUserStateModel } from "../models/ItineraryUserState.js";
import { TripDraftModel, toSyncedDraftDTO } from "../models/TripDraft.js";
import {
  ProcessedSyncOperationModel,
  PublicItinerarySnapshotModel,
  TripShareModel,
} from "../models/SharingAndOfflineModels.js";
import {
  createDefaultNotificationPreference,
  DevicePushTokenModel,
  NotificationPreferenceModel,
  toDevicePushTokenDTO,
  toNotificationPreferenceDTO,
  toTravelWeatherAlertDTO,
  TravelWeatherAlertModel,
  TripWeatherSnapshotModel,
  WeatherCacheModel,
  WeatherMonitorLockModel,
} from "../models/WeatherModels.js";
import {
  AccountDeletionRequestModel,
  ApplicationPreferencesModel,
  createDefaultApplicationPreferences,
  createDefaultPrivacyPreferences,
  createDefaultTravelPreferences,
  createDefaultUserProfile,
  DataExportRequestModel,
  PrivacyPreferencesModel,
  SupportTicketModel,
  toApplicationPreferencesDTO,
  toDataExportRequestDTO,
  toPrivacyPreferencesDTO,
  toSupportTicketDTO,
  toUserProfileDTO,
  toUserSessionDTO,
  UserProfileModel,
  UserSessionModel,
  UserTravelPreferencesModel,
} from "../models/AccountModels.js";
import {
  computeEffectiveShareStatus,
  type StoredPublicSnapshotRecord,
  type StoredTripShareRecord,
} from "../services/shareSnapshotService.js";
import {
  AssistantConversationModel,
  AssistantMessageModel,
  ItineraryModificationProposalModel,
  ItineraryVersionModel,
  toConversationDTO,
  toItineraryVersionRecord,
  toMessageDTO,
  toProposalRecord,
  type StoredItineraryVersion,
  type StoredModificationProposal,
} from "../models/AssistantModels.js";
import type {
  AccountDeletionResultDTO,
  ActivityCompletionStatus,
  ApplicationPreferencesDTO,
  AssistantConversationDTO,
  AssistantIntentType,
  AssistantMessageDTO,
  AssistantModificationContext,
  AssistantModificationOperation,
  BudgetAlertsConfig,
  BudgetCategoryAllocation,
  CurrencyCode,
  CustomPackingItem,
  DataExportRequestDTO,
  DevicePushTokenDTO,
  ExpenseCategoryDTO,
  ExpensePaymentMethod,
  ExpenseSettlementDTO,
  ExpenseShareAllocation,
  ExpenseSplitMethod,
  GeneratedItinerary,
  GenerationJobStatus,
  ItineraryModificationProposalDTO,
  ItineraryRouteRecord,
  ItineraryUserState,
  ItineraryVersionDTO,
  NotificationPreferenceDTO,
  PrivacyPreferencesDTO,
  ProposalActivityDiffItem,
  ProposalApprovalStatus,
  ProposalBudgetImpact,
  ProposalDurationImpact,
  ProposalRouteImpact,
  PublicLinkOverviewItemDTO,
  PublicSharedItineraryPayload,
  ResolvedLocation,
  RoadTripCostAssumptions,
  RouteOptimizationProposal,
  RouteSegment,
  ShareSectionKey,
  SupportTicketCategory,
  SupportTicketDTO,
  SyncedTripDraftDTO,
  SyncOperationResultDTO,
  SyncOperationType,
  TravelWeatherAlertDTO,
  TripBudgetDTO,
  TripExpenseDTO,
  TripLifecycleStatus,
  TripParticipantDTO,
  TripPlanningRequest,
  TripWeatherSnapshotDTO,
  UserAuthMethod,
  UserProfileDTO,
  UserSessionDTO,
  UserTravelPreferencesDTO,
  WeatherAlertSourceKind,
  WeatherAlertType,
} from "../types/shared.js";
import {
  buildInitialTripBudget,
  createDefaultExpenseCategories,
  createInitialParticipants,
} from "../services/financialEngine.js";
import type { PackingUpdateOperation } from "../validation/itineraryStateSchemas.js";

export interface StoredJobRecord {
  jobId: string;
  userId: string;
  idempotencyKey?: string;
  requestHash: string;
  tripRequest: TripPlanningRequest;
  status: GenerationJobStatus;
  stageLabel: string;
  attempt: number;
  maxAttempts: number;
  lockedBy?: string | null;
  lockedAt?: Date | null;
  leaseExpiresAt?: Date | null;
  itineraryId?: string;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredItineraryRecord {
  id: string;
  userId: string;
  requestHash: string;
  tripRequest: TripPlanningRequest;
  itinerary: GeneratedItinerary;
  originalItinerary?: GeneratedItinerary;
  itineraryVersion: number;
  schemaVersion: string;
  promptVersion: string;
  providerModel: string;
  assumptions: string[];
  factualVerification: GeneratedItinerary["factualVerification"];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderUsageInput {
  userId: string;
  dateKey: string;
  provider: string;
  operation:
    | "autocomplete"
    | "geocode"
    | "place_details"
    | "nearby"
    | "route"
    | "matrix";
  creditsUsed: number;
  cacheHit: boolean;
  latencyMs: number;
  status: "success" | "failed" | "rate_limited";
}

export interface AIUsageRecordInput {
  userId: string;
  dateKey: string;
  operation:
    | "discover"
    | "generate"
    | "assistant_intent"
    | "assistant_qa"
    | "assistant_modify";
  jobId?: string;
  providerModel: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number | null;
}

export interface PlannerRepository {
  findJobByIdempotencyKey(
    userId: string,
    idempotencyKey: string
  ): Promise<StoredJobRecord | null>;
  findActiveOrCompletedJobByHash(
    userId: string,
    requestHash: string
  ): Promise<StoredJobRecord | null>;
  createJob(input: {
    jobId: string;
    userId: string;
    idempotencyKey?: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    maxAttempts: number;
  }): Promise<StoredJobRecord>;
  getJobById(jobId: string): Promise<StoredJobRecord | null>;
  claimNextAvailableJob(
    workerId: string,
    leaseDurationMs: number
  ): Promise<StoredJobRecord | null>;
  updateJobProgress(
    jobId: string,
    workerId: string,
    patch: {
      status: GenerationJobStatus;
      stageLabel: string;
      leaseExpiresAt?: Date | null;
      itineraryId?: string;
      error?: StoredJobRecord["error"];
    }
  ): Promise<StoredJobRecord | null>;
  requeueFailedJob(jobId: string): Promise<StoredJobRecord | null>;
  saveItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
  }): Promise<StoredItineraryRecord>;
  getItineraryById(id: string): Promise<StoredItineraryRecord | null>;
  listItinerariesByUser(userId: string): Promise<StoredItineraryRecord[]>;
  deleteItineraryById(id: string, userId: string): Promise<boolean>;
  getItineraryUserState(
    userId: string,
    itineraryId: string
  ): Promise<ItineraryUserState>;
  getUserStatesByItineraryIds(
    userId: string,
    itineraryIds: string[]
  ): Promise<Map<string, ItineraryUserState>>;
  updateItineraryMetadata(
    userId: string,
    itineraryId: string,
    patch: { isSaved?: boolean; customTitle?: string | null }
  ): Promise<ItineraryUserState>;
  updateActivityState(
    userId: string,
    itineraryId: string,
    activityId: string,
    patch: { status?: ActivityCompletionStatus; note?: string | null }
  ): Promise<ItineraryUserState>;
  updatePackingState(
    userId: string,
    itineraryId: string,
    operation: PackingUpdateOperation
  ): Promise<ItineraryUserState>;
  recordAIUsage(input: AIUsageRecordInput): Promise<void>;
  getDailyUsageCount(userId: string, dateKey: string): Promise<number>;
  applyItineraryRouteUpdate(input: {
    id: string;
    userId: string;
    expectedVersion: number;
    nextItinerary: GeneratedItinerary;
    nextTripRequest?: TripPlanningRequest;
  }): Promise<{ updated: StoredItineraryRecord | null; conflict: boolean }>;
  getCachedResolvedLocation(lookupKey: string): Promise<ResolvedLocation | null>;
  setCachedResolvedLocation(
    lookupKey: string,
    location: ResolvedLocation,
    dataSource: string,
    ttlMs: number
  ): Promise<void>;
  getCachedRouteSegment(segmentKey: string): Promise<RouteSegment | null>;
  setCachedRouteSegment(
    segmentKey: string,
    segment: RouteSegment,
    originKey: string,
    destinationKey: string,
    ttlMs: number
  ): Promise<void>;
  getItineraryRoute(
    userId: string,
    itineraryId: string
  ): Promise<ItineraryRouteRecord | null>;
  saveItineraryRoute(
    route: Omit<ItineraryRouteRecord, "id">
  ): Promise<ItineraryRouteRecord>;
  saveOptimizationProposal(proposal: RouteOptimizationProposal): Promise<void>;
  getOptimizationProposal(
    proposalId: string
  ): Promise<RouteOptimizationProposal | null>;
  markProposalStatus(
    proposalId: string,
    status: RouteOptimizationProposal["status"]
  ): Promise<void>;
  recordProviderUsage(input: ProviderUsageInput): Promise<void>;
  getDailyProviderCredits(userId: string, dateKey: string): Promise<number>;

  // Financial & Group Expense Splitting Operations
  getOrInitTripFinanceState(
    userId: string,
    record: StoredItineraryRecord
  ): Promise<{
    budget: TripBudgetDTO;
    categories: ExpenseCategoryDTO[];
    participants: TripParticipantDTO[];
    expenses: TripExpenseDTO[];
    settlements: ExpenseSettlementDTO[];
  }>;
  updateTripBudget(
    userId: string,
    itineraryId: string,
    expectedVersion: number | undefined,
    patch: {
      totalBudgetMinor?: number;
      emergencyReserveMinor?: number;
      categoryAllocations?: BudgetCategoryAllocation[];
      roadTripAssumptions?: RoadTripCostAssumptions;
      alertsConfig?: BudgetAlertsConfig;
    }
  ): Promise<{ budget: TripBudgetDTO | null; conflict: boolean }>;
  createCustomCategory(
    userId: string,
    itineraryId: string,
    category: ExpenseCategoryDTO
  ): Promise<ExpenseCategoryDTO>;
  addParticipant(
    userId: string,
    itineraryId: string,
    name: string
  ): Promise<TripParticipantDTO>;
  renameParticipant(
    userId: string,
    itineraryId: string,
    participantId: string,
    name: string
  ): Promise<TripParticipantDTO | null>;
  removeParticipant(
    userId: string,
    itineraryId: string,
    participantId: string
  ): Promise<{ deleted: boolean; hasRecords?: boolean; isOwner?: boolean }>;
  createExpense(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    amountMinor: number;
    categoryId: string;
    description: string;
    expenseDate: string;
    dayNumber: number | null;
    paidByParticipantId: string;
    paymentMethod: ExpensePaymentMethod;
    splitMethod: ExpenseSplitMethod;
    shares: ExpenseShareAllocation[];
    notes?: string;
    idempotencyKey?: string;
  }): Promise<{ expense: TripExpenseDTO; duplicate: boolean }>;
  updateExpense(
    userId: string,
    itineraryId: string,
    expenseId: string,
    expectedVersion: number | undefined,
    patch: {
      amountMinor: number;
      categoryId: string;
      description: string;
      expenseDate: string;
      dayNumber: number | null;
      paidByParticipantId: string;
      paymentMethod: ExpensePaymentMethod;
      splitMethod: ExpenseSplitMethod;
      shares: ExpenseShareAllocation[];
      notes?: string;
    }
  ): Promise<{ expense: TripExpenseDTO | null; conflict: boolean }>;
  deleteExpense(
    userId: string,
    itineraryId: string,
    expenseId: string
  ): Promise<boolean>;
  createSettlement(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    fromParticipantId: string;
    toParticipantId: string;
    amountMinor: number;
    settlementDate: string;
    note?: string;
    idempotencyKey?: string;
  }): Promise<{ settlement: ExpenseSettlementDTO; duplicate: boolean }>;

  // Component 09: AI Travel Assistant & Version History Operations
  getDailyAssistantUsageCount(userId: string, dateKey: string): Promise<number>;
  createAssistantConversation(
    userId: string,
    itineraryId: string,
    title?: string
  ): Promise<AssistantConversationDTO>;
  listAssistantConversations(
    userId: string,
    itineraryId: string
  ): Promise<AssistantConversationDTO[]>;
  getAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ): Promise<AssistantConversationDTO | null>;
  clearAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ): Promise<boolean>;
  updateConversationDigest(
    userId: string,
    itineraryId: string,
    conversationId: string,
    summaryDigest: string
  ): Promise<void>;
  listAssistantMessages(
    userId: string,
    itineraryId: string,
    conversationId: string
  ): Promise<AssistantMessageDTO[]>;
  findAssistantMessageByIdempotency(
    userId: string,
    conversationId: string,
    idempotencyKey: string
  ): Promise<AssistantMessageDTO | null>;
  getAssistantMessage(
    userId: string,
    itineraryId: string,
    conversationId: string,
    messageId: string
  ): Promise<AssistantMessageDTO | null>;
  createAssistantMessage(input: {
    userId: string;
    itineraryId: string;
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    intent?: AssistantIntentType;
    context?: AssistantModificationContext;
    proposalId?: string;
    suggestedInstructions?: string[];
    verificationNote?: string;
    isVerifiedFactual?: boolean;
    status?: "completed" | "failed";
    retryable?: boolean;
    idempotencyKey?: string;
  }): Promise<AssistantMessageDTO>;
  updateAssistantMessage(
    userId: string,
    conversationId: string,
    messageId: string,
    patch: {
      content?: string;
      status?: "completed" | "failed";
      retryable?: boolean;
      proposalId?: string;
      intent?: AssistantIntentType;
    }
  ): Promise<AssistantMessageDTO | null>;
  createModificationProposal(input: {
    userId: string;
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
    candidateItinerary: GeneratedItinerary | null;
    candidateTripRequest: TripPlanningRequest | null;
  }): Promise<StoredModificationProposal>;
  getModificationProposal(
    userId: string,
    itineraryId: string,
    proposalId: string
  ): Promise<StoredModificationProposal | null>;
  listProposalsForItinerary(
    userId: string,
    itineraryId: string
  ): Promise<ItineraryModificationProposalDTO[]>;
  transitionProposalStatus(input: {
    userId: string;
    itineraryId: string;
    proposalId: string;
    expectedCurrentStatus: ProposalApprovalStatus;
    nextStatus: ProposalApprovalStatus;
    rejectionReason?: string;
    appliedVersionId?: string;
    appliedItineraryVersion?: number;
  }): Promise<{ proposal: StoredModificationProposal | null; alreadyResolved: boolean }>;
  getOrInitItineraryVersions(
    userId: string,
    record: StoredItineraryRecord
  ): Promise<StoredItineraryVersion[]>;
  getItineraryVersion(
    userId: string,
    itineraryId: string,
    versionId: string
  ): Promise<StoredItineraryVersion | null>;
  commitNewItineraryVersion(input: {
    userId: string;
    itineraryId: string;
    expectedItineraryVersion: number;
    parentVersionNumber: number;
    modificationInstruction: string;
    modificationSummary: string;
    proposalId: string | null;
    nextItinerary: GeneratedItinerary;
    nextTripRequest: TripPlanningRequest;
  }): Promise<{
    updated: StoredItineraryRecord | null;
    version: StoredItineraryVersion | null;
    conflict: boolean;
  }>;

  // Component 10: Lifecycle, Archiving, Date Updates, Duplication Summary & Draft Sync
  listJobsByUser(userId: string): Promise<StoredJobRecord[]>;
  cancelOrRemoveJob(
    jobId: string,
    userId: string
  ): Promise<{ cancelled: boolean; job: StoredJobRecord | null }>;
  updateTripLifecycleState(input: {
    userId: string;
    itineraryId: string;
    expectedMetadataVersion?: number;
    patch: {
      lifecycleStatus?: TripLifecycleStatus;
      isArchived?: boolean;
      archivedAt?: string | null;
      startedAt?: string | null;
      completedAt?: string | null;
      cancelledAt?: string | null;
      selectedCurrentDay?: number | null;
      timezone?: string;
      visitedDestinations?: string[];
      dateRevalidationWarnings?: string[];
      duplicatedFromItineraryId?: string | null;
    };
  }): Promise<{ userState: ItineraryUserState | null; conflict: boolean }>;
  createDuplicatedItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
    initialUserState: Partial<ItineraryUserState>;
  }): Promise<{ record: StoredItineraryRecord; userState: ItineraryUserState }>;
  getTripFinanceStatesByItineraryIds(
    userId: string,
    records: StoredItineraryRecord[]
  ): Promise<
    Map<
      string,
      {
        budget: TripBudgetDTO;
        categories: ExpenseCategoryDTO[];
        participants: TripParticipantDTO[];
        expenses: TripExpenseDTO[];
        settlements: ExpenseSettlementDTO[];
      }
    >
  >;
  listSyncedDrafts(userId: string): Promise<SyncedTripDraftDTO[]>;
  upsertSyncedDraft(input: {
    userId: string;
    draftId: string;
    title?: string;
    currentStep: number;
    state: Record<string, unknown>;
  }): Promise<SyncedTripDraftDTO>;
  renameSyncedDraft(
    userId: string,
    draftId: string,
    title: string
  ): Promise<SyncedTripDraftDTO | null>;
  deleteSyncedDraft(userId: string, draftId: string): Promise<boolean>;

  // Component 11: Trip Sharing & Offline Sync Ledger
  createTripShareAndSnapshot(input: {
    shareId: string;
    snapshotId: string;
    tripId: string;
    ownerId: string;
    itineraryVersion: number;
    selectedSections: ShareSectionKey[];
    tokenHash: string;
    tokenHint: string;
    expiresAt: Date | null;
    snapshot: PublicSharedItineraryPayload;
  }): Promise<StoredTripShareRecord>;
  listTripSharesByTrip(
    ownerId: string,
    tripId: string
  ): Promise<StoredTripShareRecord[]>;
  revokeTripShare(
    ownerId: string,
    tripId: string,
    shareId: string
  ): Promise<StoredTripShareRecord | null>;
  getShareAndSnapshotByTokenHash(tokenHash: string): Promise<{
    share: StoredTripShareRecord;
    snapshot: StoredPublicSnapshotRecord;
  } | null>;
  getProcessedSyncOperation(
    userId: string,
    operationId: string
  ): Promise<SyncOperationResultDTO | null>;
  saveProcessedSyncOperation(input: {
    userId: string;
    operationId: string;
    tripId: string;
    operationType: SyncOperationType;
    clientTimestamp: string;
    result: SyncOperationResultDTO;
  }): Promise<void>;

  // Component 12: Weather Cache, Snapshots, Alerts, Preferences, Push Tokens & Monitor Lock
  getWeatherCache<T>(cacheKey: string): Promise<T | null>;
  setWeatherCache(input: {
    cacheKey: string;
    kind: "forecast" | "climate";
    provider: string;
    payload: unknown;
    ttlMs: number;
  }): Promise<void>;
  getTripWeatherSnapshot(
    userId: string,
    itineraryId: string
  ): Promise<{
    snapshot: TripWeatherSnapshotDTO;
    lastRefreshedAt: Date;
    nextRefreshDueAt: Date;
    expiresAt: Date;
  } | null>;
  saveTripWeatherSnapshot(input: {
    userId: string;
    itineraryId: string;
    itineraryVersion: number;
    snapshot: TripWeatherSnapshotDTO;
    nextRefreshDueAt: Date;
    expiresAt: Date;
  }): Promise<void>;
  getDailyWeatherRefreshCount(userId: string, dateKey: string): Promise<number>;
  recordWeatherRefreshUsage(userId: string, dateKey: string, provider: string, callsUsed: number): Promise<void>;
  listAllItinerariesForWeatherMonitoring(): Promise<StoredItineraryRecord[]>;
  acquireWeatherMonitorLock(
    lockId: string,
    workerId: string,
    leaseDurationMs: number
  ): Promise<boolean>;
  releaseWeatherMonitorLock(lockId: string, workerId: string): Promise<void>;
  upsertWeatherAlert(input: {
    userId: string;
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
    reminderCooldownMs?: number;
  }): Promise<{ alert: TravelWeatherAlertDTO; shouldNotify: boolean }>;
  listWeatherAlertsByUser(
    userId: string,
    options?: { tripId?: string; unreadOnly?: boolean; limit?: number }
  ): Promise<TravelWeatherAlertDTO[]>;
  markWeatherAlertRead(
    userId: string,
    alertId: string
  ): Promise<TravelWeatherAlertDTO | null>;
  markAllWeatherAlertsRead(userId: string, tripId?: string): Promise<number>;
  getNotificationPreferences(userId: string): Promise<NotificationPreferenceDTO>;
  updateNotificationPreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferenceDTO, "userId" | "updatedAt">>
  ): Promise<NotificationPreferenceDTO>;
  upsertDevicePushToken(input: {
    userId: string;
    token: string;
    platform: "android" | "ios" | "web";
    deviceLabel?: string;
  }): Promise<DevicePushTokenDTO>;
  removeDevicePushToken(userId: string, token: string): Promise<boolean>;
  listValidDevicePushTokens(userId: string): Promise<DevicePushTokenDTO[]>;
  invalidateDevicePushToken(token: string): Promise<void>;

  // Component 13: Profile, Personalization, App Settings, Privacy, Sessions, Support, Export & Deletion
  findAccountAuthByEmail(email: string): Promise<{
    userId: string;
    email: string;
    displayName: string;
    authMethod: UserAuthMethod;
    hasPassword: boolean;
    passwordHash: string | null;
    isDeleted: boolean;
  } | null>;
  registerPasswordAccount(input: {
    userId: string;
    email: string;
    displayName: string;
    passwordHash: string;
  }): Promise<{ conflict: boolean; profile?: UserProfileDTO }>;
  updateAccountPassword(userId: string, passwordHash: string): Promise<boolean>;
  initiatePasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ userId: string; email: string } | null>;
  confirmPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ userId: string } | null>;
  getUserProfile(
    userId: string,
    seed?: { email?: string; displayName?: string; authMethod?: UserAuthMethod }
  ): Promise<UserProfileDTO>;
  updateUserProfile(
    userId: string,
    patch: {
      displayName?: string;
      phoneNumber?: string | null;
      defaultDepartureCity?: string | null;
    }
  ): Promise<UserProfileDTO>;
  saveUserAvatar(
    userId: string,
    input: { mediaId: string; mimeType: string; dataUri: string }
  ): Promise<UserProfileDTO>;
  removeUserAvatar(userId: string): Promise<UserProfileDTO>;
  initiateEmailChange(
    userId: string,
    input: {
      newEmail: string;
      verificationCodeHash: string;
      expiresAt: Date;
    }
  ): Promise<UserProfileDTO>;
  confirmEmailChange(
    userId: string,
    verificationCodeHash: string
  ): Promise<UserProfileDTO | null>;
  getUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO>;
  updateUserTravelPreferences(
    userId: string,
    patch: Partial<
      Omit<UserTravelPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<UserTravelPreferencesDTO>;
  resetUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO>;
  getApplicationPreferences(userId: string): Promise<ApplicationPreferencesDTO>;
  updateApplicationPreferences(
    userId: string,
    patch: Partial<
      Omit<ApplicationPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<ApplicationPreferencesDTO>;
  getPrivacyPreferences(userId: string): Promise<PrivacyPreferencesDTO>;
  updatePrivacyPreferences(
    userId: string,
    patch: Partial<
      Omit<
        PrivacyPreferencesDTO,
        "userId" | "schemaVersion" | "analyticsConsentUpdatedAt" | "updatedAt"
      >
    >
  ): Promise<PrivacyPreferencesDTO>;
  createUserSession(input: {
    sessionId: string;
    userId: string;
    deviceLabel: string;
    platform: string;
    authMethod: UserAuthMethod;
    expiresAt: Date;
  }): Promise<UserSessionDTO>;
  isUserSessionActive(userId: string, sessionId: string): Promise<boolean>;
  listUserSessions(
    userId: string,
    currentSessionId?: string
  ): Promise<UserSessionDTO[]>;
  revokeUserSession(userId: string, sessionId: string): Promise<boolean>;
  revokeAllUserSessions(userId: string): Promise<number>;
  listAllUserShares(userId: string): Promise<PublicLinkOverviewItemDTO[]>;
  createSupportTicket(input: {
    userId: string;
    category: SupportTicketCategory;
    subject: string;
    description: string;
    attachmentName?: string | null;
    attachmentMimeType?: string | null;
    attachmentDataUri?: string | null;
    diagnosticsIncluded: boolean;
    diagnosticsSummary?: Record<string, string> | null;
  }): Promise<SupportTicketDTO>;
  listSupportTickets(userId: string): Promise<SupportTicketDTO[]>;
  createDataExportRequest(input: {
    userId: string;
    exportId: string;
    tokenHash: string;
    payloadJson: string;
    payloadSizeBytes: number;
    expiresAt: Date;
  }): Promise<DataExportRequestDTO>;
  getDataExportPayloadById(
    userId: string,
    exportId: string,
    tokenHash: string
  ): Promise<{ exportMeta: DataExportRequestDTO; payloadJson: string } | null>;
  isAccountDeleted(userId: string): Promise<boolean>;
  deleteEntireAccountCascade(input: {
    userId: string;
    retentionNotice: string;
  }): Promise<AccountDeletionResultDTO>;
}

export function createDefaultUserState(
  updatedAt: Date = new Date()
): ItineraryUserState {
  return {
    isSaved: false,
    customTitle: null,
    lifecycleStatus: "planned",
    isArchived: false,
    archivedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    selectedCurrentDay: null,
    timezone: "Asia/Kolkata",
    visitedDestinations: [],
    dateRevalidationWarnings: [],
    duplicatedFromItineraryId: null,
    metadataVersion: 1,
    activityProgress: {},
    activityNotes: {},
    packingState: {},
    customPackingItems: [],
    updatedAt: updatedAt.toISOString(),
  };
}

function normalizeUserStateDoc(doc: {
  isSaved?: boolean;
  customTitle?: string | null;
  lifecycleStatus?: TripLifecycleStatus;
  isArchived?: boolean;
  archivedAt?: Date | string | null;
  startedAt?: Date | string | null;
  completedAt?: Date | string | null;
  cancelledAt?: Date | string | null;
  selectedCurrentDay?: number | null;
  timezone?: string;
  visitedDestinations?: string[];
  dateRevalidationWarnings?: string[];
  duplicatedFromItineraryId?: string | null;
  metadataVersion?: number;
  activityProgress?: Record<string, ActivityCompletionStatus>;
  activityNotes?: Record<string, string>;
  packingState?: Record<string, boolean>;
  customPackingItems?: CustomPackingItem[];
  updatedAt?: Date | string;
}): ItineraryUserState {
  const toIsoOrNull = (val: Date | string | null | undefined): string | null => {
    if (!val) return null;
    return val instanceof Date ? val.toISOString() : String(val);
  };
  return {
    isSaved: Boolean(doc.isSaved),
    customTitle: doc.customTitle ?? null,
    lifecycleStatus: doc.lifecycleStatus ?? "planned",
    isArchived: Boolean(doc.isArchived),
    archivedAt: toIsoOrNull(doc.archivedAt),
    startedAt: toIsoOrNull(doc.startedAt),
    completedAt: toIsoOrNull(doc.completedAt),
    cancelledAt: toIsoOrNull(doc.cancelledAt),
    selectedCurrentDay: doc.selectedCurrentDay ?? null,
    timezone: doc.timezone || "Asia/Kolkata",
    visitedDestinations: Array.isArray(doc.visitedDestinations)
      ? [...doc.visitedDestinations]
      : [],
    dateRevalidationWarnings: Array.isArray(doc.dateRevalidationWarnings)
      ? [...doc.dateRevalidationWarnings]
      : [],
    duplicatedFromItineraryId: doc.duplicatedFromItineraryId ?? null,
    metadataVersion: doc.metadataVersion ?? 1,
    activityProgress: { ...(doc.activityProgress ?? {}) },
    activityNotes: { ...(doc.activityNotes ?? {}) },
    packingState: { ...(doc.packingState ?? {}) },
    customPackingItems: Array.isArray(doc.customPackingItems)
      ? doc.customPackingItems.map((item) => ({ ...item }))
      : [],
    updatedAt: toIsoOrNull(doc.updatedAt) ?? new Date().toISOString(),
  };
}

const IN_PROGRESS_STATUSES: GenerationJobStatus[] = [
  "preparing_context",
  "generating",
  "validating",
];

function toJobRecord(doc: {
  jobId: string;
  userId: string;
  idempotencyKey?: string;
  requestHash: string;
  tripRequest: TripPlanningRequest;
  status: GenerationJobStatus;
  stageLabel: string;
  attempt: number;
  maxAttempts: number;
  lockedBy?: string | null;
  lockedAt?: Date | null;
  leaseExpiresAt?: Date | null;
  itineraryId?: string;
  error?: StoredJobRecord["error"];
  createdAt: Date;
  updatedAt: Date;
}): StoredJobRecord {
  return {
    jobId: doc.jobId,
    userId: doc.userId,
    idempotencyKey: doc.idempotencyKey,
    requestHash: doc.requestHash,
    tripRequest: doc.tripRequest,
    status: doc.status,
    stageLabel: doc.stageLabel,
    attempt: doc.attempt,
    maxAttempts: doc.maxAttempts,
    lockedBy: doc.lockedBy ?? null,
    lockedAt: doc.lockedAt ?? null,
    leaseExpiresAt: doc.leaseExpiresAt ?? null,
    itineraryId: doc.itineraryId,
    error: doc.error,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class MongoPlannerRepository implements PlannerRepository {
  async findJobByIdempotencyKey(userId: string, idempotencyKey: string) {
    const doc = await GenerationJobModel.findOne({
      userId,
      idempotencyKey,
    }).lean();
    return doc ? toJobRecord(doc) : null;
  }

  async findActiveOrCompletedJobByHash(userId: string, requestHash: string) {
    const doc = await GenerationJobModel.findOne({
      userId,
      requestHash,
      status: {
        $in: ["queued", ...IN_PROGRESS_STATUSES, "completed"],
      },
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? toJobRecord(doc) : null;
  }

  async createJob(input: {
    jobId: string;
    userId: string;
    idempotencyKey?: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    maxAttempts: number;
  }) {
    const doc = await GenerationJobModel.create({
      jobId: input.jobId,
      userId: input.userId,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      status: "queued",
      stageLabel: "Queued for generation",
      attempt: 0,
      maxAttempts: input.maxAttempts,
    });
    return toJobRecord(doc);
  }

  async getJobById(jobId: string) {
    const doc = await GenerationJobModel.findOne({ jobId }).lean();
    return doc ? toJobRecord(doc) : null;
  }

  async claimNextAvailableJob(workerId: string, leaseDurationMs: number) {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationMs);

    const doc = await GenerationJobModel.findOneAndUpdate(
      {
        $or: [
          { status: "queued" },
          {
            status: { $in: IN_PROGRESS_STATUSES },
            leaseExpiresAt: { $lt: now },
          },
        ],
      },
      {
        $set: {
          status: "preparing_context",
          stageLabel: "Preparing destination & travel context",
          lockedBy: workerId,
          lockedAt: now,
          leaseExpiresAt,
        },
        $inc: { attempt: 1 },
      },
      {
        sort: { createdAt: 1 },
        new: true,
      }
    ).lean();

    return doc ? toJobRecord(doc) : null;
  }

  async updateJobProgress(
    jobId: string,
    workerId: string,
    patch: {
      status: GenerationJobStatus;
      stageLabel: string;
      leaseExpiresAt?: Date | null;
      itineraryId?: string;
      error?: StoredJobRecord["error"];
    }
  ) {
    const doc = await GenerationJobModel.findOneAndUpdate(
      { jobId, lockedBy: workerId, status: { $ne: "cancelled" } },
      {
        $set: {
          status: patch.status,
          stageLabel: patch.stageLabel,
          ...(patch.leaseExpiresAt !== undefined
            ? { leaseExpiresAt: patch.leaseExpiresAt }
            : {}),
          ...(patch.itineraryId !== undefined
            ? { itineraryId: patch.itineraryId }
            : {}),
          ...(patch.error !== undefined ? { error: patch.error } : {}),
          ...(patch.status === "completed" || patch.status === "failed"
            ? { lockedBy: null, leaseExpiresAt: null }
            : {}),
        },
      },
      { new: true }
    ).lean();

    return doc ? toJobRecord(doc) : null;
  }

  async requeueFailedJob(jobId: string) {
    const doc = await GenerationJobModel.findOneAndUpdate(
      { jobId, status: "failed" },
      {
        $set: {
          status: "queued",
          stageLabel: "Re-queued for generation",
          lockedBy: null,
          lockedAt: null,
          leaseExpiresAt: null,
          error: undefined,
        },
      },
      { new: true }
    ).lean();
    return doc ? toJobRecord(doc) : null;
  }

  async saveItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
  }) {
    const doc = await ItineraryModel.create({
      userId: input.userId,
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      itinerary: input.itinerary,
      originalItinerary: input.itinerary,
      itineraryVersion: 1,
      schemaVersion: input.itinerary.schemaVersion,
      promptVersion: input.itinerary.promptVersion,
      providerModel: input.providerModel,
      assumptions: input.itinerary.assumptions,
      factualVerification: input.itinerary.factualVerification,
    });

    const id = String(doc._id);
    return {
      id,
      userId: doc.userId,
      requestHash: doc.requestHash,
      tripRequest: doc.tripRequest,
      itinerary: { ...doc.itinerary, id },
      originalItinerary: doc.originalItinerary
        ? { ...doc.originalItinerary, id }
        : { ...doc.itinerary, id },
      itineraryVersion: doc.itineraryVersion ?? 1,
      schemaVersion: doc.schemaVersion,
      promptVersion: doc.promptVersion,
      providerModel: doc.providerModel,
      assumptions: doc.assumptions,
      factualVerification: doc.factualVerification,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async getItineraryById(id: string) {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await ItineraryModel.findById(id).lean();
    if (!doc) return null;
    const strId = String(doc._id);
    return {
      id: strId,
      userId: doc.userId,
      requestHash: doc.requestHash,
      tripRequest: doc.tripRequest,
      itinerary: { ...doc.itinerary, id: strId },
      originalItinerary: doc.originalItinerary
        ? { ...doc.originalItinerary, id: strId }
        : undefined,
      itineraryVersion: doc.itineraryVersion ?? 1,
      schemaVersion: doc.schemaVersion,
      promptVersion: doc.promptVersion,
      providerModel: doc.providerModel,
      assumptions: doc.assumptions,
      factualVerification: doc.factualVerification,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async listItinerariesByUser(userId: string) {
    const docs = await ItineraryModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return docs.map((doc) => {
      const strId = String(doc._id);
      return {
        id: strId,
        userId: doc.userId,
        requestHash: doc.requestHash,
        tripRequest: doc.tripRequest,
        itinerary: { ...doc.itinerary, id: strId },
        originalItinerary: doc.originalItinerary
          ? { ...doc.originalItinerary, id: strId }
          : undefined,
        itineraryVersion: doc.itineraryVersion ?? 1,
        schemaVersion: doc.schemaVersion,
        promptVersion: doc.promptVersion,
        providerModel: doc.providerModel,
        assumptions: doc.assumptions,
        factualVerification: doc.factualVerification,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      };
    });
  }

  async deleteItineraryById(id: string, userId: string) {
    if (!mongoose.isValidObjectId(id)) return false;
    const existing = await ItineraryModel.findOne({ _id: id, userId }).lean();
    if (!existing) return false;
    const res = await ItineraryModel.deleteOne({ _id: id, userId });
    if (res.deletedCount > 0) {
      await Promise.all([
        GenerationJobModel.updateMany(
          {
            userId,
            $or: [{ itineraryId: id }, { requestHash: existing.requestHash }],
            status: { $in: ["queued", ...IN_PROGRESS_STATUSES] },
          },
          { $set: { status: "cancelled", stageLabel: "Trip deleted", lockedBy: null, leaseExpiresAt: null } }
        ),
        GenerationJobModel.deleteMany({
          userId,
          $or: [{ itineraryId: id }, { requestHash: existing.requestHash }],
          status: "completed",
        }),
        ItineraryUserStateModel.deleteOne({ itineraryId: id, userId }),
        ItineraryRouteModel.deleteOne({ itineraryId: id, userId }),
        RouteOptimizationProposalModel.deleteMany({ itineraryId: id, userId }),
        TripBudgetModel.deleteOne({ itineraryId: id, userId }),
        ExpenseCategoryModel.deleteMany({ itineraryId: id, userId }),
        TripParticipantModel.deleteMany({ itineraryId: id, userId }),
        TripExpenseModel.deleteMany({ itineraryId: id, userId }),
        ExpenseSettlementModel.deleteMany({ itineraryId: id, userId }),
        AssistantConversationModel.deleteMany({ itineraryId: id, userId }),
        AssistantMessageModel.deleteMany({ itineraryId: id, userId }),
        ItineraryModificationProposalModel.deleteMany({ itineraryId: id, userId }),
        ItineraryVersionModel.deleteMany({ itineraryId: id, userId }),
        TripShareModel.deleteMany({ tripId: id, ownerId: userId }),
        PublicItinerarySnapshotModel.deleteMany({ tripId: id, ownerId: userId }),
        TripWeatherSnapshotModel.deleteOne({ itineraryId: id, userId }),
        TravelWeatherAlertModel.deleteMany({ tripId: id, userId }),
      ]);
      return true;
    }
    return false;
  }

  async getItineraryUserState(userId: string, itineraryId: string) {
    const doc = await ItineraryUserStateModel.findOne({
      userId,
      itineraryId,
    }).lean();
    return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
  }

  async getUserStatesByItineraryIds(userId: string, itineraryIds: string[]) {
    const map = new Map<string, ItineraryUserState>();
    if (itineraryIds.length === 0) return map;
    const docs = await ItineraryUserStateModel.find({
      userId,
      itineraryId: { $in: itineraryIds },
    }).lean();
    for (const doc of docs) {
      map.set(doc.itineraryId, normalizeUserStateDoc(doc));
    }
    return map;
  }

  async updateItineraryMetadata(
    userId: string,
    itineraryId: string,
    patch: { isSaved?: boolean; customTitle?: string | null }
  ) {
    const setFields: Record<string, unknown> = {};
    if (patch.isSaved !== undefined) {
      setFields.isSaved = patch.isSaved;
    }
    if (patch.customTitle !== undefined) {
      setFields.customTitle =
        patch.customTitle && patch.customTitle.trim().length > 0
          ? patch.customTitle.trim()
          : null;
    }

    const doc = await ItineraryUserStateModel.findOneAndUpdate(
      { userId, itineraryId },
      {
        $set: setFields,
        $setOnInsert: {
          userId,
          itineraryId,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
  }

  async updateActivityState(
    userId: string,
    itineraryId: string,
    activityId: string,
    patch: { status?: ActivityCompletionStatus; note?: string | null }
  ) {
    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, 1> = {};

    if (patch.status !== undefined) {
      if (patch.status === "pending") {
        unsetFields[`activityProgress.${activityId}`] = 1;
      } else {
        setFields[`activityProgress.${activityId}`] = patch.status;
      }
    }

    if (patch.note !== undefined) {
      if (patch.note === null || patch.note.length === 0) {
        unsetFields[`activityNotes.${activityId}`] = 1;
      } else {
        setFields[`activityNotes.${activityId}`] = patch.note;
      }
    }

    const updateDoc: Record<string, unknown> = {
      $setOnInsert: { userId, itineraryId },
    };
    if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
    if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

    const doc = await ItineraryUserStateModel.findOneAndUpdate(
      { userId, itineraryId },
      updateDoc,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
  }

  async updatePackingState(
    userId: string,
    itineraryId: string,
    operation: PackingUpdateOperation
  ) {
    let updateDoc: Record<string, unknown> = {};

    switch (operation.action) {
      case "toggleBuiltIn": {
        updateDoc = {
          $set: { [`packingState.${operation.itemId}`]: operation.packed },
          $setOnInsert: { userId, itineraryId },
        };
        break;
      }
      case "addCustom": {
        const newItem: CustomPackingItem = {
          id: `pack-${crypto.randomUUID().slice(0, 10)}`,
          item: operation.item,
          category: operation.category,
          essential: Boolean(operation.essential),
          packed: false,
        };
        updateDoc = {
          $push: { customPackingItems: newItem },
          $setOnInsert: { userId, itineraryId },
        };
        break;
      }
      case "toggleCustom": {
        const doc = await ItineraryUserStateModel.findOneAndUpdate(
          { userId, itineraryId, "customPackingItems.id": operation.itemId },
          { $set: { "customPackingItems.$.packed": operation.packed } },
          { new: true }
        ).lean();
        return doc
          ? normalizeUserStateDoc(doc)
          : await this.getItineraryUserState(userId, itineraryId);
      }
      case "removeCustom": {
        const doc = await ItineraryUserStateModel.findOneAndUpdate(
          { userId, itineraryId },
          { $pull: { customPackingItems: { id: operation.itemId } } },
          { new: true }
        ).lean();
        return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
      }
      case "resetAll": {
        const doc = await ItineraryUserStateModel.findOneAndUpdate(
          { userId, itineraryId },
          {
            $set: {
              packingState: {},
              "customPackingItems.$[].packed": false,
            },
            $setOnInsert: { userId, itineraryId },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        ).lean();
        return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
      }
    }

    const doc = await ItineraryUserStateModel.findOneAndUpdate(
      { userId, itineraryId },
      updateDoc,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    return doc ? normalizeUserStateDoc(doc) : createDefaultUserState();
  }

  async recordAIUsage(input: AIUsageRecordInput) {
    await AIUsageModel.create({
      ...input,
      requestCount: 1,
    });
  }

  async getDailyUsageCount(userId: string, dateKey: string) {
    return AIUsageModel.countDocuments({
      userId,
      dateKey,
      operation: { $in: ["discover", "generate"] },
    });
  }

  async getDailyAssistantUsageCount(userId: string, dateKey: string) {
    return AIUsageModel.countDocuments({
      userId,
      dateKey,
      operation: { $in: ["assistant_qa", "assistant_modify"] },
    });
  }

  async applyItineraryRouteUpdate(input: {
    id: string;
    userId: string;
    expectedVersion: number;
    nextItinerary: GeneratedItinerary;
    nextTripRequest?: TripPlanningRequest;
  }) {
    if (!mongoose.isValidObjectId(input.id)) {
      return { updated: null, conflict: false };
    }
    const existing = await ItineraryModel.findById(input.id).lean();
    if (!existing || existing.userId !== input.userId) {
      return { updated: null, conflict: false };
    }

    const doc = await ItineraryModel.findOneAndUpdate(
      {
        _id: input.id,
        userId: input.userId,
        itineraryVersion: input.expectedVersion,
      },
      {
        $set: {
          itinerary: input.nextItinerary,
          ...(input.nextTripRequest
            ? { tripRequest: input.nextTripRequest }
            : {}),
          originalItinerary: existing.originalItinerary ?? existing.itinerary,
        },
        $inc: { itineraryVersion: 1 },
      },
      { new: true }
    ).lean();

    if (!doc) {
      return { updated: null, conflict: true };
    }

    const strId = String(doc._id);
    return {
      conflict: false,
      updated: {
        id: strId,
        userId: doc.userId,
        requestHash: doc.requestHash,
        tripRequest: doc.tripRequest,
        itinerary: { ...doc.itinerary, id: strId },
        originalItinerary: doc.originalItinerary
          ? { ...doc.originalItinerary, id: strId }
          : undefined,
        itineraryVersion: doc.itineraryVersion ?? 1,
        schemaVersion: doc.schemaVersion,
        promptVersion: doc.promptVersion,
        providerModel: doc.providerModel,
        assumptions: doc.assumptions,
        factualVerification: doc.factualVerification,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    };
  }

  async getCachedResolvedLocation(lookupKey: string) {
    const doc = await ResolvedLocationCacheModel.findOne({
      lookupKey,
      expiresAt: { $gt: new Date() },
    }).lean();
    return doc ? (doc.location as ResolvedLocation) : null;
  }

  async setCachedResolvedLocation(
    lookupKey: string,
    location: ResolvedLocation,
    dataSource: string,
    ttlMs: number
  ) {
    await ResolvedLocationCacheModel.findOneAndUpdate(
      { lookupKey },
      {
        $set: {
          lookupKey,
          location,
          dataSource,
          expiresAt: new Date(Date.now() + ttlMs),
        },
      },
      { upsert: true }
    );
  }

  async getCachedRouteSegment(segmentKey: string) {
    const doc = await RouteSegmentCacheModel.findOne({
      segmentKey,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (!doc) return null;
    return {
      id: doc.segmentKey,
      fromInternalId: doc.originKey,
      toInternalId: doc.destinationKey,
      fromLabel: doc.originKey,
      toLabel: doc.destinationKey,
      mode: doc.mode,
      distanceMeters: doc.distanceMeters,
      durationSeconds: doc.durationSeconds,
      encodedPolyline: doc.encodedPolyline,
      polylinePoints: doc.polylinePoints ?? [],
      tollEstimate: doc.tollEstimate ?? null,
      providerName: doc.providerName,
      calculatedAt: doc.calculatedAt.toISOString(),
      verificationStatus: doc.verificationStatus,
      attributionText: doc.attributionText,
    } as RouteSegment;
  }

  async setCachedRouteSegment(
    segmentKey: string,
    segment: RouteSegment,
    originKey: string,
    destinationKey: string,
    ttlMs: number
  ) {
    await RouteSegmentCacheModel.findOneAndUpdate(
      { segmentKey },
      {
        $set: {
          segmentKey,
          originKey,
          destinationKey,
          mode: segment.mode,
          distanceMeters: segment.distanceMeters,
          durationSeconds: segment.durationSeconds,
          encodedPolyline: segment.encodedPolyline,
          polylinePoints: segment.polylinePoints,
          tollEstimate: segment.tollEstimate,
          providerName: segment.providerName,
          verificationStatus: segment.verificationStatus,
          attributionText: segment.attributionText,
          calculatedAt: new Date(segment.calculatedAt),
          expiresAt: new Date(Date.now() + ttlMs),
        },
      },
      { upsert: true }
    );
  }

  async getItineraryRoute(userId: string, itineraryId: string) {
    const doc = await ItineraryRouteModel.findOne({
      userId,
      itineraryId,
    }).lean();
    return doc ? toItineraryRouteRecord(doc) : null;
  }

  async saveItineraryRoute(route: Omit<ItineraryRouteRecord, "id">) {
    const doc = await ItineraryRouteModel.findOneAndUpdate(
      { userId: route.userId, itineraryId: route.itineraryId },
      {
        $set: {
          ...route,
          calculatedAt: new Date(route.calculatedAt),
        },
      },
      { upsert: true, new: true }
    ).lean();
    return doc
      ? toItineraryRouteRecord(doc)
      : { id: route.itineraryId, ...route };
  }

  async saveOptimizationProposal(proposal: RouteOptimizationProposal) {
    await RouteOptimizationProposalModel.findOneAndUpdate(
      { proposalId: proposal.proposalId },
      {
        $set: {
          ...proposal,
          expiresAt: new Date(proposal.expiresAt),
        },
      },
      { upsert: true }
    );
  }

  async getOptimizationProposal(proposalId: string) {
    const doc = await RouteOptimizationProposalModel.findOne({
      proposalId,
    }).lean();
    if (!doc) return null;
    if (doc.expiresAt.getTime() < Date.now() && doc.status === "pending") {
      return null;
    }
    return {
      proposalId: doc.proposalId,
      userId: doc.userId,
      itineraryId: doc.itineraryId,
      baseItineraryVersion: doc.baseItineraryVersion,
      status: doc.status,
      algorithmUsed: doc.algorithmUsed,
      matrixVerified: doc.matrixVerified,
      originalStops: doc.originalStops,
      proposedStops: doc.proposedStops,
      estimatedDistanceDeltaMeters: doc.estimatedDistanceDeltaMeters,
      estimatedDurationDeltaSeconds: doc.estimatedDurationDeltaSeconds,
      affectedDays: doc.affectedDays,
      constraintsRespected: doc.constraintsRespected,
      note: doc.note,
      createdAt: doc.createdAt.toISOString(),
      expiresAt: doc.expiresAt.toISOString(),
    };
  }

  async markProposalStatus(
    proposalId: string,
    status: RouteOptimizationProposal["status"]
  ) {
    await RouteOptimizationProposalModel.updateOne(
      { proposalId },
      { $set: { status } }
    );
  }

  async recordProviderUsage(input: ProviderUsageInput) {
    await ProviderUsageModel.create(input);
  }

  async getDailyProviderCredits(userId: string, dateKey: string) {
    const docs = await ProviderUsageModel.find({ userId, dateKey })
      .select({ creditsUsed: 1 })
      .lean();
    return docs.reduce((sum, d) => sum + (d.creditsUsed || 0), 0);
  }

  async getOrInitTripFinanceState(
    userId: string,
    record: StoredItineraryRecord
  ) {
    const itineraryId = record.id;

    let [catDocs, partDocs, budgetDoc] = await Promise.all([
      ExpenseCategoryModel.find({ userId, itineraryId })
        .sort({ sortOrder: 1 })
        .lean(),
      TripParticipantModel.find({ userId, itineraryId })
        .sort({ createdAt: 1 })
        .lean(),
      TripBudgetModel.findOne({ userId, itineraryId }).lean(),
    ]);

    if (catDocs.length === 0) {
      const defaults = createDefaultExpenseCategories(record.tripRequest);
      await ExpenseCategoryModel.bulkWrite(
        defaults.map((cat) => ({
          updateOne: {
            filter: { userId, itineraryId, categoryId: cat.categoryId },
            update: { $setOnInsert: { ...cat, userId, itineraryId } },
            upsert: true,
          },
        }))
      );
      catDocs = await ExpenseCategoryModel.find({ userId, itineraryId })
        .sort({ sortOrder: 1 })
        .lean();
    }

    if (partDocs.length === 0) {
      const initialParts = createInitialParticipants(record.tripRequest);
      await TripParticipantModel.bulkWrite(
        initialParts.map((p) => ({
          updateOne: {
            filter: { userId, itineraryId, participantId: p.participantId },
            update: { $setOnInsert: { ...p, userId, itineraryId } },
            upsert: true,
          },
        }))
      );
      partDocs = await TripParticipantModel.find({ userId, itineraryId })
        .sort({ createdAt: 1 })
        .lean();
    }

    const categories = catDocs.map(toExpenseCategoryDTO);
    if (!budgetDoc) {
      const routeDoc = await this.getItineraryRoute(userId, itineraryId);
      const initialBudget = buildInitialTripBudget({
        userId,
        itineraryId,
        tripRequest: record.tripRequest,
        itinerary: record.originalItinerary ?? record.itinerary,
        categories,
        routeRecord: routeDoc,
      });
      await TripBudgetModel.updateOne(
        { userId, itineraryId },
        { $setOnInsert: initialBudget },
        { upsert: true }
      );
      budgetDoc = await TripBudgetModel.findOne({ userId, itineraryId }).lean();
    }

    const [expenseDocs, settlementDocs] = await Promise.all([
      TripExpenseModel.find({ userId, itineraryId })
        .sort({ expenseDate: -1, createdAt: -1 })
        .lean(),
      ExpenseSettlementModel.find({ userId, itineraryId })
        .sort({ settlementDate: -1, createdAt: -1 })
        .lean(),
    ]);

    return {
      budget: toTripBudgetDTO(budgetDoc!),
      categories,
      participants: partDocs.map(toTripParticipantDTO),
      expenses: expenseDocs.map(toTripExpenseDTO),
      settlements: settlementDocs.map(toExpenseSettlementDTO),
    };
  }

  async updateTripBudget(
    userId: string,
    itineraryId: string,
    expectedVersion: number | undefined,
    patch: {
      totalBudgetMinor?: number;
      emergencyReserveMinor?: number;
      categoryAllocations?: BudgetCategoryAllocation[];
      roadTripAssumptions?: RoadTripCostAssumptions;
      alertsConfig?: BudgetAlertsConfig;
    }
  ) {
    const filter: Record<string, unknown> = { userId, itineraryId };
    if (expectedVersion !== undefined) {
      filter.version = expectedVersion;
    }

    const setFields: Record<string, unknown> = {};
    if (patch.totalBudgetMinor !== undefined) {
      setFields.totalBudgetMinor = patch.totalBudgetMinor;
    }
    if (patch.emergencyReserveMinor !== undefined) {
      setFields.emergencyReserveMinor = patch.emergencyReserveMinor;
    }
    if (patch.categoryAllocations !== undefined) {
      setFields.categoryAllocations = patch.categoryAllocations;
    }
    if (patch.roadTripAssumptions !== undefined) {
      setFields.roadTripAssumptions = patch.roadTripAssumptions;
    }
    if (patch.alertsConfig !== undefined) {
      setFields.alertsConfig = patch.alertsConfig;
    }

    const doc = await TripBudgetModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { version: 1 } },
      { new: true }
    ).lean();

    if (!doc) {
      const exists = await TripBudgetModel.exists({ userId, itineraryId });
      return { budget: null, conflict: Boolean(exists) };
    }
    return { budget: toTripBudgetDTO(doc), conflict: false };
  }

  async createCustomCategory(
    userId: string,
    itineraryId: string,
    category: ExpenseCategoryDTO
  ) {
    const doc = await ExpenseCategoryModel.create({
      userId,
      itineraryId,
      ...category,
    });
    return toExpenseCategoryDTO(doc);
  }

  async addParticipant(userId: string, itineraryId: string, name: string) {
    const participantId = `part-${crypto.randomUUID().slice(0, 8)}`;
    const doc = await TripParticipantModel.create({
      userId,
      itineraryId,
      participantId,
      name,
      isOwner: false,
    });
    return toTripParticipantDTO(doc);
  }

  async renameParticipant(
    userId: string,
    itineraryId: string,
    participantId: string,
    name: string
  ) {
    const doc = await TripParticipantModel.findOneAndUpdate(
      { userId, itineraryId, participantId },
      { $set: { name } },
      { new: true }
    ).lean();
    return doc ? toTripParticipantDTO(doc) : null;
  }

  async removeParticipant(
    userId: string,
    itineraryId: string,
    participantId: string
  ) {
    const target = await TripParticipantModel.findOne({
      userId,
      itineraryId,
      participantId,
    }).lean();
    if (!target) return { deleted: false };
    if (target.isOwner) return { deleted: false, isOwner: true };

    const [usedInExpense, usedInSettlement] = await Promise.all([
      TripExpenseModel.exists({
        userId,
        itineraryId,
        $or: [
          { paidByParticipantId: participantId },
          { "shares.participantId": participantId },
        ],
      }),
      ExpenseSettlementModel.exists({
        userId,
        itineraryId,
        $or: [
          { fromParticipantId: participantId },
          { toParticipantId: participantId },
        ],
      }),
    ]);

    if (usedInExpense || usedInSettlement) {
      return { deleted: false, hasRecords: true };
    }

    await TripParticipantModel.deleteOne({ userId, itineraryId, participantId });
    return { deleted: true };
  }

  async createExpense(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    amountMinor: number;
    categoryId: string;
    description: string;
    expenseDate: string;
    dayNumber: number | null;
    paidByParticipantId: string;
    paymentMethod: ExpensePaymentMethod;
    splitMethod: ExpenseSplitMethod;
    shares: ExpenseShareAllocation[];
    notes?: string;
    idempotencyKey?: string;
  }) {
    if (input.idempotencyKey) {
      const existing = await TripExpenseModel.findOne({
        userId: input.userId,
        itineraryId: input.itineraryId,
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (existing) {
        return { expense: toTripExpenseDTO(existing), duplicate: true };
      }
    }

    const expenseId = `exp-${crypto.randomUUID().slice(0, 12)}`;
    const doc = await TripExpenseModel.create({
      ...input,
      expenseId,
      version: 1,
    });
    return { expense: toTripExpenseDTO(doc), duplicate: false };
  }

  async updateExpense(
    userId: string,
    itineraryId: string,
    expenseId: string,
    expectedVersion: number | undefined,
    patch: {
      amountMinor: number;
      categoryId: string;
      description: string;
      expenseDate: string;
      dayNumber: number | null;
      paidByParticipantId: string;
      paymentMethod: ExpensePaymentMethod;
      splitMethod: ExpenseSplitMethod;
      shares: ExpenseShareAllocation[];
      notes?: string;
    }
  ) {
    const filter: Record<string, unknown> = { userId, itineraryId, expenseId };
    if (expectedVersion !== undefined) {
      filter.version = expectedVersion;
    }

    const doc = await TripExpenseModel.findOneAndUpdate(
      filter,
      { $set: patch, $inc: { version: 1 } },
      { new: true }
    ).lean();

    if (!doc) {
      const exists = await TripExpenseModel.exists({
        userId,
        itineraryId,
        expenseId,
      });
      return { expense: null, conflict: Boolean(exists) };
    }
    return { expense: toTripExpenseDTO(doc), conflict: false };
  }

  async deleteExpense(userId: string, itineraryId: string, expenseId: string) {
    const res = await TripExpenseModel.deleteOne({
      userId,
      itineraryId,
      expenseId,
    });
    return res.deletedCount > 0;
  }

  async createSettlement(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    fromParticipantId: string;
    toParticipantId: string;
    amountMinor: number;
    settlementDate: string;
    note?: string;
    idempotencyKey?: string;
  }) {
    if (input.idempotencyKey) {
      const existing = await ExpenseSettlementModel.findOne({
        userId: input.userId,
        itineraryId: input.itineraryId,
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (existing) {
        return { settlement: toExpenseSettlementDTO(existing), duplicate: true };
      }
    }

    const settlementId = `set-${crypto.randomUUID().slice(0, 12)}`;
    const doc = await ExpenseSettlementModel.create({
      ...input,
      settlementId,
    });
    return { settlement: toExpenseSettlementDTO(doc), duplicate: false };
  }

  // ============================================================
  // Component 09: AI Assistant & Version History (MongoDB)
  // ============================================================

  async createAssistantConversation(
    userId: string,
    itineraryId: string,
    title = "Trip Assistant"
  ) {
    const conversationId = `conv-${crypto.randomUUID().slice(0, 12)}`;
    const doc = await AssistantConversationModel.create({
      userId,
      itineraryId,
      conversationId,
      title,
      summaryDigest: "",
      messageCount: 0,
      lastMessageAt: new Date(),
      isArchived: false,
    });
    return toConversationDTO(doc);
  }

  async listAssistantConversations(userId: string, itineraryId: string) {
    const docs = await AssistantConversationModel.find({
      userId,
      itineraryId,
    })
      .sort({ lastMessageAt: -1 })
      .lean();
    return docs.map(toConversationDTO);
  }

  async getAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const doc = await AssistantConversationModel.findOne({
      userId,
      itineraryId,
      conversationId,
    }).lean();
    return doc ? toConversationDTO(doc) : null;
  }

  async clearAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const conv = await AssistantConversationModel.findOne({
      userId,
      itineraryId,
      conversationId,
    }).lean();
    if (!conv) return false;
    await AssistantMessageModel.deleteMany({
      userId,
      itineraryId,
      conversationId,
    });
    await AssistantConversationModel.updateOne(
      { userId, itineraryId, conversationId },
      { $set: { messageCount: 0, summaryDigest: "", lastMessageAt: new Date() } }
    );
    return true;
  }

  async updateConversationDigest(
    userId: string,
    itineraryId: string,
    conversationId: string,
    summaryDigest: string
  ) {
    await AssistantConversationModel.updateOne(
      { userId, itineraryId, conversationId },
      { $set: { summaryDigest } }
    );
  }

  async listAssistantMessages(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const docs = await AssistantMessageModel.find({
      userId,
      itineraryId,
      conversationId,
    })
      .sort({ createdAt: 1 })
      .lean();
    return docs.map(toMessageDTO);
  }

  async findAssistantMessageByIdempotency(
    userId: string,
    conversationId: string,
    idempotencyKey: string
  ) {
    const doc = await AssistantMessageModel.findOne({
      userId,
      conversationId,
      idempotencyKey,
    }).lean();
    return doc ? toMessageDTO(doc) : null;
  }

  async getAssistantMessage(
    userId: string,
    itineraryId: string,
    conversationId: string,
    messageId: string
  ) {
    const doc = await AssistantMessageModel.findOne({
      userId,
      itineraryId,
      conversationId,
      messageId,
    }).lean();
    return doc ? toMessageDTO(doc) : null;
  }

  async createAssistantMessage(input: {
    userId: string;
    itineraryId: string;
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    intent?: AssistantIntentType;
    context?: AssistantModificationContext;
    proposalId?: string;
    suggestedInstructions?: string[];
    verificationNote?: string;
    isVerifiedFactual?: boolean;
    status?: "completed" | "failed";
    retryable?: boolean;
    idempotencyKey?: string;
  }) {
    const messageId = `msg-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date();
    const doc = await AssistantMessageModel.create({
      userId: input.userId,
      itineraryId: input.itineraryId,
      conversationId: input.conversationId,
      messageId,
      role: input.role,
      content: input.content,
      intent: input.intent,
      context: input.context,
      proposalId: input.proposalId,
      suggestedInstructions: input.suggestedInstructions ?? [],
      verificationNote: input.verificationNote,
      isVerifiedFactual: input.isVerifiedFactual,
      status: input.status ?? "completed",
      retryable: input.retryable ?? false,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    });

    await AssistantConversationModel.updateOne(
      {
        userId: input.userId,
        itineraryId: input.itineraryId,
        conversationId: input.conversationId,
      },
      {
        $inc: { messageCount: 1 },
        $set: { lastMessageAt: now },
      }
    );
    return toMessageDTO(doc);
  }

  async updateAssistantMessage(
    userId: string,
    conversationId: string,
    messageId: string,
    patch: {
      content?: string;
      status?: "completed" | "failed";
      retryable?: boolean;
      proposalId?: string;
      intent?: AssistantIntentType;
    }
  ) {
    const setFields: Record<string, unknown> = {};
    if (patch.content !== undefined) setFields.content = patch.content;
    if (patch.status !== undefined) setFields.status = patch.status;
    if (patch.retryable !== undefined) setFields.retryable = patch.retryable;
    if (patch.proposalId !== undefined) setFields.proposalId = patch.proposalId;
    if (patch.intent !== undefined) setFields.intent = patch.intent;

    const doc = await AssistantMessageModel.findOneAndUpdate(
      { userId, conversationId, messageId },
      { $set: setFields },
      { new: true }
    ).lean();
    return doc ? toMessageDTO(doc) : null;
  }

  async createModificationProposal(input: {
    userId: string;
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
    candidateItinerary: GeneratedItinerary | null;
    candidateTripRequest: TripPlanningRequest | null;
  }) {
    const proposalId = `prop-${crypto.randomUUID().slice(0, 12)}`;
    const doc = await ItineraryModificationProposalModel.create({
      ...input,
      proposalId,
    });
    return toProposalRecord(doc);
  }

  async getModificationProposal(
    userId: string,
    itineraryId: string,
    proposalId: string
  ) {
    const doc = await ItineraryModificationProposalModel.findOne({
      userId,
      itineraryId,
      proposalId,
    }).lean();
    return doc ? toProposalRecord(doc) : null;
  }

  async listProposalsForItinerary(userId: string, itineraryId: string) {
    const docs = await ItineraryModificationProposalModel.find({
      userId,
      itineraryId,
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => toProposalRecord(d).dto);
  }

  async transitionProposalStatus(input: {
    userId: string;
    itineraryId: string;
    proposalId: string;
    expectedCurrentStatus: ProposalApprovalStatus;
    nextStatus: ProposalApprovalStatus;
    rejectionReason?: string;
    appliedVersionId?: string;
    appliedItineraryVersion?: number;
  }) {
    const setFields: Record<string, unknown> = { status: input.nextStatus };
    if (input.rejectionReason !== undefined) {
      setFields.rejectionReason = input.rejectionReason;
    }
    if (input.appliedVersionId !== undefined) {
      setFields.appliedVersionId = input.appliedVersionId;
    }
    if (input.appliedItineraryVersion !== undefined) {
      setFields.appliedItineraryVersion = input.appliedItineraryVersion;
    }

    const doc = await ItineraryModificationProposalModel.findOneAndUpdate(
      {
        userId: input.userId,
        itineraryId: input.itineraryId,
        proposalId: input.proposalId,
        status: input.expectedCurrentStatus,
      },
      { $set: setFields },
      { new: true }
    ).lean();

    if (!doc) {
      const exists = await ItineraryModificationProposalModel.exists({
        userId: input.userId,
        itineraryId: input.itineraryId,
        proposalId: input.proposalId,
      });
      return { proposal: null, alreadyResolved: Boolean(exists) };
    }
    return { proposal: toProposalRecord(doc), alreadyResolved: false };
  }

  async getOrInitItineraryVersions(
    userId: string,
    record: StoredItineraryRecord
  ) {
    let docs = await ItineraryVersionModel.find({
      userId,
      itineraryId: record.id,
    })
      .sort({ versionNumber: 1 })
      .lean();

    if (docs.length === 0) {
      const origSnap = record.originalItinerary ?? record.itinerary;
      await ItineraryVersionModel.create({
        userId,
        itineraryId: record.id,
        versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
        versionNumber: 1,
        parentVersionNumber: null,
        modificationInstruction: "Initial AI Itinerary Generation",
        modificationSummary: origSnap.title,
        isOriginal: true,
        isCurrent: (record.itineraryVersion ?? 1) === 1,
        proposalId: null,
        itinerarySnapshot: origSnap,
        tripRequestSnapshot: record.tripRequest,
      });
      if ((record.itineraryVersion ?? 1) > 1) {
        await ItineraryVersionModel.create({
          userId,
          itineraryId: record.id,
          versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
          versionNumber: record.itineraryVersion,
          parentVersionNumber: 1,
          modificationInstruction: "Prior Itinerary Update",
          modificationSummary: record.itinerary.title,
          isOriginal: false,
          isCurrent: true,
          proposalId: null,
          itinerarySnapshot: record.itinerary,
          tripRequestSnapshot: record.tripRequest,
        });
      }
      docs = await ItineraryVersionModel.find({
        userId,
        itineraryId: record.id,
      })
        .sort({ versionNumber: 1 })
        .lean();
    }

    return docs.map(toItineraryVersionRecord);
  }

  async getItineraryVersion(
    userId: string,
    itineraryId: string,
    versionId: string
  ) {
    const doc = await ItineraryVersionModel.findOne({
      userId,
      itineraryId,
      versionId,
    }).lean();
    return doc ? toItineraryVersionRecord(doc) : null;
  }

  async commitNewItineraryVersion(input: {
    userId: string;
    itineraryId: string;
    expectedItineraryVersion: number;
    parentVersionNumber: number;
    modificationInstruction: string;
    modificationSummary: string;
    proposalId: string | null;
    nextItinerary: GeneratedItinerary;
    nextTripRequest: TripPlanningRequest;
  }) {
    const currentRec = await this.getItineraryById(input.itineraryId);
    if (!currentRec || currentRec.userId !== input.userId) {
      return { updated: null, version: null, conflict: false };
    }
    await this.getOrInitItineraryVersions(input.userId, currentRec);

    const { updated, conflict } = await this.applyItineraryRouteUpdate({
      id: input.itineraryId,
      userId: input.userId,
      expectedVersion: input.expectedItineraryVersion,
      nextItinerary: input.nextItinerary,
      nextTripRequest: input.nextTripRequest,
    });

    if (conflict || !updated) {
      return { updated: null, version: null, conflict: Boolean(conflict) };
    }

    await ItineraryVersionModel.updateMany(
      { userId: input.userId, itineraryId: input.itineraryId },
      { $set: { isCurrent: false } }
    );

    const verDoc = await ItineraryVersionModel.create({
      userId: input.userId,
      itineraryId: input.itineraryId,
      versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
      versionNumber: updated.itineraryVersion,
      parentVersionNumber: input.parentVersionNumber,
      modificationInstruction: input.modificationInstruction,
      modificationSummary: input.modificationSummary,
      isOriginal: false,
      isCurrent: true,
      proposalId: input.proposalId,
      itinerarySnapshot: updated.itinerary,
      tripRequestSnapshot: updated.tripRequest,
    });

    return {
      updated,
      version: toItineraryVersionRecord(verDoc),
      conflict: false,
    };
  }

  // ============================================================
  // Component 10: Trip Lifecycle, Duplication & Draft Sync (MongoDB)
  // ============================================================

  async listJobsByUser(userId: string) {
    const docs = await GenerationJobModel.find({
      userId,
      status: { $in: ["queued", ...IN_PROGRESS_STATUSES, "failed"] },
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return docs.map(toJobRecord);
  }

  async cancelOrRemoveJob(jobId: string, userId: string) {
    const existing = await GenerationJobModel.findOne({ jobId, userId }).lean();
    if (!existing) return { cancelled: false, job: null };

    if (
      existing.status === "queued" ||
      IN_PROGRESS_STATUSES.includes(existing.status)
    ) {
      const updated = await GenerationJobModel.findOneAndUpdate(
        { jobId, userId },
        {
          $set: {
            status: "cancelled",
            stageLabel: "Cancelled by user",
            lockedBy: null,
            leaseExpiresAt: null,
          },
        },
        { new: true }
      ).lean();
      return {
        cancelled: true,
        job: updated ? toJobRecord(updated) : null,
      };
    }

    await GenerationJobModel.deleteOne({ jobId, userId });
    return { cancelled: true, job: null };
  }

  async updateTripLifecycleState(input: {
    userId: string;
    itineraryId: string;
    expectedMetadataVersion?: number;
    patch: {
      lifecycleStatus?: TripLifecycleStatus;
      isArchived?: boolean;
      archivedAt?: string | null;
      startedAt?: string | null;
      completedAt?: string | null;
      cancelledAt?: string | null;
      selectedCurrentDay?: number | null;
      timezone?: string;
      visitedDestinations?: string[];
      dateRevalidationWarnings?: string[];
      duplicatedFromItineraryId?: string | null;
    };
  }) {
    const existing = await ItineraryUserStateModel.findOne({
      userId: input.userId,
      itineraryId: input.itineraryId,
    }).lean();

    if (
      input.expectedMetadataVersion !== undefined &&
      (existing?.metadataVersion ?? 1) !== input.expectedMetadataVersion
    ) {
      return { userState: null, conflict: true };
    }

    const setFields: Record<string, unknown> = {};
    const { patch } = input;
    if (patch.lifecycleStatus !== undefined)
      setFields.lifecycleStatus = patch.lifecycleStatus;
    if (patch.isArchived !== undefined) setFields.isArchived = patch.isArchived;
    if (patch.archivedAt !== undefined)
      setFields.archivedAt = patch.archivedAt ? new Date(patch.archivedAt) : null;
    if (patch.startedAt !== undefined)
      setFields.startedAt = patch.startedAt ? new Date(patch.startedAt) : null;
    if (patch.completedAt !== undefined)
      setFields.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
    if (patch.cancelledAt !== undefined)
      setFields.cancelledAt = patch.cancelledAt ? new Date(patch.cancelledAt) : null;
    if (patch.selectedCurrentDay !== undefined)
      setFields.selectedCurrentDay = patch.selectedCurrentDay;
    if (patch.timezone !== undefined) setFields.timezone = patch.timezone;
    if (patch.visitedDestinations !== undefined)
      setFields.visitedDestinations = patch.visitedDestinations;
    if (patch.dateRevalidationWarnings !== undefined)
      setFields.dateRevalidationWarnings = patch.dateRevalidationWarnings;
    if (patch.duplicatedFromItineraryId !== undefined)
      setFields.duplicatedFromItineraryId = patch.duplicatedFromItineraryId;

    const filter: Record<string, unknown> = {
      userId: input.userId,
      itineraryId: input.itineraryId,
    };
    if (existing && input.expectedMetadataVersion !== undefined) {
      filter.metadataVersion = input.expectedMetadataVersion;
    }

    const doc = await ItineraryUserStateModel.findOneAndUpdate(
      filter,
      {
        $set: setFields,
        $inc: { metadataVersion: 1 },
        $setOnInsert: {
          userId: input.userId,
          itineraryId: input.itineraryId,
        },
      },
      { upsert: !existing, new: true, setDefaultsOnInsert: true }
    ).lean();

    if (!doc) {
      return { userState: null, conflict: true };
    }
    return { userState: normalizeUserStateDoc(doc), conflict: false };
  }

  async createDuplicatedItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
    initialUserState: Partial<ItineraryUserState>;
  }) {
    const saved = await this.saveItinerary({
      userId: input.userId,
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      itinerary: input.itinerary,
      providerModel: input.providerModel,
    });

    const doc = await ItineraryUserStateModel.findOneAndUpdate(
      { userId: input.userId, itineraryId: saved.id },
      {
        $set: {
          isSaved: false,
          customTitle: input.initialUserState.customTitle ?? null,
          lifecycleStatus: "planned",
          isArchived: false,
          archivedAt: null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
          selectedCurrentDay: null,
          timezone: input.initialUserState.timezone || "Asia/Kolkata",
          visitedDestinations: [],
          dateRevalidationWarnings:
            input.initialUserState.dateRevalidationWarnings ?? [],
          duplicatedFromItineraryId:
            input.initialUserState.duplicatedFromItineraryId ?? null,
          activityProgress: {},
          activityNotes: input.initialUserState.activityNotes ?? {},
          packingState: {},
          customPackingItems: [],
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    await this.getOrInitItineraryVersions(input.userId, saved);

    return {
      record: saved,
      userState: doc ? normalizeUserStateDoc(doc) : createDefaultUserState(),
    };
  }

  async getTripFinanceStatesByItineraryIds(
    userId: string,
    records: StoredItineraryRecord[]
  ) {
    const result = new Map<
      string,
      {
        budget: TripBudgetDTO;
        categories: ExpenseCategoryDTO[];
        participants: TripParticipantDTO[];
        expenses: TripExpenseDTO[];
        settlements: ExpenseSettlementDTO[];
      }
    >();
    if (records.length === 0) return result;
    const ids = records.map((r) => r.id);

    const [budgets, cats, parts, exps, sets] = await Promise.all([
      TripBudgetModel.find({ userId, itineraryId: { $in: ids } }).lean(),
      ExpenseCategoryModel.find({ userId, itineraryId: { $in: ids } }).lean(),
      TripParticipantModel.find({ userId, itineraryId: { $in: ids } }).lean(),
      TripExpenseModel.find({ userId, itineraryId: { $in: ids } }).lean(),
      ExpenseSettlementModel.find({ userId, itineraryId: { $in: ids } }).lean(),
    ]);

    const budgetMap = new Map(budgets.map((b) => [b.itineraryId, toTripBudgetDTO(b)]));
    for (const rec of records) {
      const budget = budgetMap.get(rec.id);
      if (!budget) continue;
      result.set(rec.id, {
        budget,
        categories: cats
          .filter((c) => c.itineraryId === rec.id)
          .map(toExpenseCategoryDTO),
        participants: parts
          .filter((p) => p.itineraryId === rec.id)
          .map(toTripParticipantDTO),
        expenses: exps
          .filter((e) => e.itineraryId === rec.id)
          .map(toTripExpenseDTO),
        settlements: sets
          .filter((s) => s.itineraryId === rec.id)
          .map(toExpenseSettlementDTO),
      });
    }
    return result;
  }

  async listSyncedDrafts(userId: string) {
    const docs = await TripDraftModel.find({ userId })
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean();
    return docs.map(toSyncedDraftDTO);
  }

  async upsertSyncedDraft(input: {
    userId: string;
    draftId: string;
    title?: string;
    currentStep: number;
    state: Record<string, unknown>;
  }) {
    const doc = await TripDraftModel.findOneAndUpdate(
      { userId: input.userId, draftId: input.draftId },
      {
        $set: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          currentStep: input.currentStep,
          state: input.state,
        },
        $setOnInsert: {
          userId: input.userId,
          draftId: input.draftId,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return toSyncedDraftDTO(doc!);
  }

  async renameSyncedDraft(userId: string, draftId: string, title: string) {
    const doc = await TripDraftModel.findOneAndUpdate(
      { userId, draftId },
      { $set: { title } },
      { new: true }
    ).lean();
    return doc ? toSyncedDraftDTO(doc) : null;
  }

  async deleteSyncedDraft(userId: string, draftId: string) {
    const res = await TripDraftModel.deleteOne({ userId, draftId });
    return res.deletedCount > 0;
  }

  async createTripShareAndSnapshot(input: {
    shareId: string;
    snapshotId: string;
    tripId: string;
    ownerId: string;
    itineraryVersion: number;
    selectedSections: ShareSectionKey[];
    tokenHash: string;
    tokenHint: string;
    expiresAt: Date | null;
    snapshot: PublicSharedItineraryPayload;
  }): Promise<StoredTripShareRecord> {
    await PublicItinerarySnapshotModel.create({
      snapshotId: input.snapshotId,
      shareId: input.shareId,
      tripId: input.tripId,
      ownerId: input.ownerId,
      itineraryVersion: input.itineraryVersion,
      selectedSections: input.selectedSections,
      snapshot: input.snapshot,
    });
    const doc = await TripShareModel.create({
      shareId: input.shareId,
      tripId: input.tripId,
      ownerId: input.ownerId,
      itineraryVersion: input.itineraryVersion,
      selectedSections: input.selectedSections,
      snapshotId: input.snapshotId,
      tokenHash: input.tokenHash,
      tokenHint: input.tokenHint,
      status: "active",
      expiresAt: input.expiresAt,
      revokedAt: null,
    });
    return {
      shareId: doc.shareId,
      tripId: doc.tripId,
      ownerId: doc.ownerId,
      itineraryVersion: doc.itineraryVersion,
      selectedSections: doc.selectedSections as ShareSectionKey[],
      snapshotId: doc.snapshotId,
      tokenHash: doc.tokenHash,
      tokenHint: doc.tokenHint,
      status: doc.status,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt,
      createdAt: doc.createdAt,
    };
  }

  async listTripSharesByTrip(
    ownerId: string,
    tripId: string
  ): Promise<StoredTripShareRecord[]> {
    const docs = await TripShareModel.find({ ownerId, tripId })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((doc) => ({
      shareId: doc.shareId,
      tripId: doc.tripId,
      ownerId: doc.ownerId,
      itineraryVersion: doc.itineraryVersion,
      selectedSections: doc.selectedSections as ShareSectionKey[],
      snapshotId: doc.snapshotId,
      tokenHash: doc.tokenHash,
      tokenHint: doc.tokenHint,
      status: doc.status,
      expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : null,
      revokedAt: doc.revokedAt ? new Date(doc.revokedAt) : null,
      createdAt: new Date(doc.createdAt),
    }));
  }

  async revokeTripShare(
    ownerId: string,
    tripId: string,
    shareId: string
  ): Promise<StoredTripShareRecord | null> {
    const doc = await TripShareModel.findOneAndUpdate(
      { ownerId, tripId, shareId },
      { $set: { status: "revoked", revokedAt: new Date() } },
      { new: true }
    ).lean();
    if (!doc) return null;
    return {
      shareId: doc.shareId,
      tripId: doc.tripId,
      ownerId: doc.ownerId,
      itineraryVersion: doc.itineraryVersion,
      selectedSections: doc.selectedSections as ShareSectionKey[],
      snapshotId: doc.snapshotId,
      tokenHash: doc.tokenHash,
      tokenHint: doc.tokenHint,
      status: doc.status,
      expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : null,
      revokedAt: doc.revokedAt ? new Date(doc.revokedAt) : null,
      createdAt: new Date(doc.createdAt),
    };
  }

  async getShareAndSnapshotByTokenHash(tokenHash: string) {
    const shareDoc = await TripShareModel.findOne({ tokenHash }).lean();
    if (!shareDoc) return null;
    const snapDoc = await PublicItinerarySnapshotModel.findOne({
      snapshotId: shareDoc.snapshotId,
    }).lean();
    if (!snapDoc) return null;
    return {
      share: {
        shareId: shareDoc.shareId,
        tripId: shareDoc.tripId,
        ownerId: shareDoc.ownerId,
        itineraryVersion: shareDoc.itineraryVersion,
        selectedSections: shareDoc.selectedSections as ShareSectionKey[],
        snapshotId: shareDoc.snapshotId,
        tokenHash: shareDoc.tokenHash,
        tokenHint: shareDoc.tokenHint,
        status: shareDoc.status,
        expiresAt: shareDoc.expiresAt ? new Date(shareDoc.expiresAt) : null,
        revokedAt: shareDoc.revokedAt ? new Date(shareDoc.revokedAt) : null,
        createdAt: new Date(shareDoc.createdAt),
      },
      snapshot: {
        snapshotId: snapDoc.snapshotId,
        shareId: snapDoc.shareId,
        tripId: snapDoc.tripId,
        ownerId: snapDoc.ownerId,
        itineraryVersion: snapDoc.itineraryVersion,
        selectedSections: snapDoc.selectedSections as ShareSectionKey[],
        snapshot: snapDoc.snapshot,
        createdAt: new Date(snapDoc.createdAt),
      },
    };
  }

  async getProcessedSyncOperation(
    userId: string,
    operationId: string
  ): Promise<SyncOperationResultDTO | null> {
    const doc = await ProcessedSyncOperationModel.findOne({
      userId,
      operationId,
    }).lean();
    return doc ? { ...doc.result } : null;
  }

  async saveProcessedSyncOperation(input: {
    userId: string;
    operationId: string;
    tripId: string;
    operationType: SyncOperationType;
    clientTimestamp: string;
    result: SyncOperationResultDTO;
  }): Promise<void> {
    await ProcessedSyncOperationModel.findOneAndUpdate(
      { userId: input.userId, operationId: input.operationId },
      {
        $setOnInsert: {
          userId: input.userId,
          operationId: input.operationId,
          tripId: input.tripId,
          operationType: input.operationType,
          clientTimestamp: input.clientTimestamp,
          result: input.result,
        },
      },
      { upsert: true }
    );
  }

  async getWeatherCache<T>(cacheKey: string): Promise<T | null> {
    const doc = await WeatherCacheModel.findOne({
      cacheKey,
      expiresAt: { $gt: new Date() },
    }).lean();
    return doc ? (doc.payload as T) : null;
  }

  async setWeatherCache(input: {
    cacheKey: string;
    kind: "forecast" | "climate";
    provider: string;
    payload: unknown;
    ttlMs: number;
  }): Promise<void> {
    const expiresAt = new Date(Date.now() + input.ttlMs);
    await WeatherCacheModel.findOneAndUpdate(
      { cacheKey: input.cacheKey },
      {
        $set: {
          kind: input.kind,
          provider: input.provider,
          payload: input.payload,
          expiresAt,
        },
        $setOnInsert: { cacheKey: input.cacheKey },
      },
      { upsert: true }
    );
  }

  async getTripWeatherSnapshot(userId: string, itineraryId: string) {
    const doc = await TripWeatherSnapshotModel.findOne({
      userId,
      itineraryId,
    }).lean();
    if (!doc) return null;
    return {
      snapshot: doc.snapshot,
      lastRefreshedAt: new Date(doc.lastRefreshedAt),
      nextRefreshDueAt: new Date(doc.nextRefreshDueAt),
      expiresAt: new Date(doc.expiresAt),
    };
  }

  async saveTripWeatherSnapshot(input: {
    userId: string;
    itineraryId: string;
    itineraryVersion: number;
    snapshot: TripWeatherSnapshotDTO;
    nextRefreshDueAt: Date;
    expiresAt: Date;
  }): Promise<void> {
    await TripWeatherSnapshotModel.findOneAndUpdate(
      { userId: input.userId, itineraryId: input.itineraryId },
      {
        $set: {
          itineraryVersion: input.itineraryVersion,
          snapshot: input.snapshot,
          lastRefreshedAt: new Date(),
          nextRefreshDueAt: input.nextRefreshDueAt,
          expiresAt: input.expiresAt,
        },
        $setOnInsert: {
          userId: input.userId,
          itineraryId: input.itineraryId,
        },
      },
      { upsert: true }
    );
  }

  async getDailyWeatherRefreshCount(
    userId: string,
    dateKey: string
  ): Promise<number> {
    return ProviderUsageModel.countDocuments({
      userId,
      dateKey,
      operation: "weather_refresh",
    });
  }

  async recordWeatherRefreshUsage(
    userId: string,
    dateKey: string,
    provider: string,
    callsUsed: number
  ): Promise<void> {
    await ProviderUsageModel.create({
      userId,
      dateKey,
      provider,
      operation: "weather_refresh",
      creditsUsed: callsUsed,
      cacheHit: false,
      latencyMs: 0,
      status: "success",
    });
  }

  async listAllItinerariesForWeatherMonitoring(): Promise<
    StoredItineraryRecord[]
  > {
    const docs = await ItineraryModel.find({ status: "completed" })
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean();
    return docs.map((doc) => ({
      id: String(doc._id),
      userId: doc.userId,
      requestHash: doc.requestHash,
      tripRequest: doc.tripRequest as TripPlanningRequest,
      itinerary: doc.itinerary as GeneratedItinerary,
      originalItinerary: doc.originalItinerary as GeneratedItinerary | undefined,
      itineraryVersion: doc.itineraryVersion ?? 1,
      schemaVersion: doc.schemaVersion,
      promptVersion: doc.promptVersion,
      providerModel: doc.providerModel,
      assumptions: doc.assumptions,
      factualVerification: doc.factualVerification,
      createdAt: new Date(doc.createdAt),
      updatedAt: new Date(doc.updatedAt),
    }));
  }

  async acquireWeatherMonitorLock(
    lockId: string,
    workerId: string,
    leaseDurationMs: number
  ): Promise<boolean> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationMs);
    try {
      const doc = await WeatherMonitorLockModel.findOneAndUpdate(
        {
          lockId,
          $or: [
            { leaseExpiresAt: { $lte: now } },
            { lockedBy: workerId },
          ],
        },
        { $set: { lockedBy: workerId, leaseExpiresAt }, $setOnInsert: { lockId } },
        { upsert: true, new: true }
      ).lean();
      return Boolean(doc && doc.lockedBy === workerId);
    } catch {
      return false;
    }
  }

  async releaseWeatherMonitorLock(
    lockId: string,
    workerId: string
  ): Promise<void> {
    await WeatherMonitorLockModel.deleteOne({ lockId, lockedBy: workerId });
  }

  async upsertWeatherAlert(input: {
    userId: string;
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
    reminderCooldownMs?: number;
  }): Promise<{ alert: TravelWeatherAlertDTO; shouldNotify: boolean }> {
    const now = new Date();
    const existing = await TravelWeatherAlertModel.findOne({
      userId: input.userId,
      dedupKey: input.dedupKey,
    });

    if (existing) {
      const cooldown = input.reminderCooldownMs ?? 12 * 60 * 60 * 1000;
      const elapsed = now.getTime() - new Date(existing.lastNotifiedAt).getTime();
      const unchanged =
        existing.title === input.title &&
        existing.message === input.message &&
        existing.severity === input.severity;

      if (unchanged && elapsed < cooldown) {
        return {
          alert: toTravelWeatherAlertDTO(existing),
          shouldNotify: false,
        };
      }

      existing.title = input.title;
      existing.message = input.message;
      existing.severity = input.severity;
      existing.preparationGuidance = input.preparationGuidance;
      existing.isRead = false;
      existing.resolvedAt = null;
      existing.lastNotifiedAt = now;
      await existing.save();
      return {
        alert: toTravelWeatherAlertDTO(existing),
        shouldNotify: !unchanged || elapsed >= cooldown,
      };
    }

    const alertId = `wal-${crypto.randomUUID().slice(0, 12)}`;
    const created = await TravelWeatherAlertModel.create({
      alertId,
      userId: input.userId,
      tripId: input.tripId,
      dedupKey: input.dedupKey,
      alertType: input.alertType,
      sourceKind: input.sourceKind,
      sourceLabel: input.sourceLabel,
      severity: input.severity,
      affectedDestination: input.affectedDestination,
      affectedDate: input.affectedDate,
      dayNumber: input.dayNumber,
      title: input.title,
      message: input.message,
      preparationGuidance: input.preparationGuidance,
      isRead: false,
      resolvedAt: null,
      lastNotifiedAt: now,
    });
    return {
      alert: toTravelWeatherAlertDTO(created),
      shouldNotify: true,
    };
  }

  async listWeatherAlertsByUser(
    userId: string,
    options?: { tripId?: string; unreadOnly?: boolean; limit?: number }
  ): Promise<TravelWeatherAlertDTO[]> {
    const query: Record<string, unknown> = { userId };
    if (options?.tripId) query.tripId = options.tripId;
    if (options?.unreadOnly) query.isRead = false;
    const docs = await TravelWeatherAlertModel.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(100, options?.limit ?? 50))
      .lean();
    return docs.map((d) =>
      toTravelWeatherAlertDTO(d as unknown as import("../models/WeatherModels.js").TravelWeatherAlertDocument)
    );
  }

  async markWeatherAlertRead(
    userId: string,
    alertId: string
  ): Promise<TravelWeatherAlertDTO | null> {
    const doc = await TravelWeatherAlertModel.findOneAndUpdate(
      { userId, alertId },
      { $set: { isRead: true } },
      { new: true }
    );
    return doc ? toTravelWeatherAlertDTO(doc) : null;
  }

  async markAllWeatherAlertsRead(
    userId: string,
    tripId?: string
  ): Promise<number> {
    const query: Record<string, unknown> = { userId, isRead: false };
    if (tripId) query.tripId = tripId;
    const res = await TravelWeatherAlertModel.updateMany(query, {
      $set: { isRead: true },
    });
    return res.modifiedCount;
  }

  async getNotificationPreferences(
    userId: string
  ): Promise<NotificationPreferenceDTO> {
    const doc = await NotificationPreferenceModel.findOne({ userId });
    return doc
      ? toNotificationPreferenceDTO(doc)
      : createDefaultNotificationPreference(userId);
  }

  async updateNotificationPreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferenceDTO, "userId" | "updatedAt">>
  ): Promise<NotificationPreferenceDTO> {
    const doc = await NotificationPreferenceModel.findOneAndUpdate(
      { userId },
      { $set: patch, $setOnInsert: { userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return toNotificationPreferenceDTO(doc!);
  }

  async upsertDevicePushToken(input: {
    userId: string;
    token: string;
    platform: "android" | "ios" | "web";
    deviceLabel?: string;
  }): Promise<DevicePushTokenDTO> {
    const doc = await DevicePushTokenModel.findOneAndUpdate(
      { userId: input.userId, token: input.token },
      {
        $set: {
          platform: input.platform,
          deviceLabel: input.deviceLabel,
          isValid: true,
        },
        $setOnInsert: { userId: input.userId, token: input.token },
      },
      { upsert: true, new: true }
    );
    return toDevicePushTokenDTO(doc!);
  }

  async removeDevicePushToken(userId: string, token: string): Promise<boolean> {
    const res = await DevicePushTokenModel.deleteOne({ userId, token });
    return res.deletedCount > 0;
  }

  async listValidDevicePushTokens(
    userId: string
  ): Promise<DevicePushTokenDTO[]> {
    const docs = await DevicePushTokenModel.find({ userId, isValid: true }).lean();
    return docs.map((d) =>
      toDevicePushTokenDTO(d as unknown as import("../models/WeatherModels.js").DevicePushTokenDocument)
    );
  }

  async invalidateDevicePushToken(token: string): Promise<void> {
    await DevicePushTokenModel.updateMany(
      { token },
      { $set: { isValid: false } }
    );
  }

  // ============================================================
  // Component 13: Profile, Personalization, Settings & Account Lifecycle
  // ============================================================

  async findAccountAuthByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    const doc = await UserProfileModel.findOne({ email: normalized });
    if (!doc) return null;
    return {
      userId: doc.userId,
      email: doc.email,
      displayName: doc.displayName,
      authMethod: doc.authMethod ?? "email_token",
      hasPassword: Boolean(doc.hasPassword),
      passwordHash: doc.passwordHash ?? null,
      isDeleted: Boolean(doc.isDeleted),
    };
  }

  async registerPasswordAccount(input: {
    userId: string;
    email: string;
    displayName: string;
    passwordHash: string;
  }): Promise<{ conflict: boolean; profile?: UserProfileDTO }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (await this.isAccountDeleted(input.userId)) {
      return { conflict: true };
    }
    const existing = await UserProfileModel.findOne({
      $or: [{ userId: input.userId }, { email: normalizedEmail }],
    });
    if (existing && (existing.hasPassword || existing.isDeleted)) {
      return { conflict: true };
    }
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId: input.userId },
      {
        $set: {
          displayName: input.displayName,
          email: normalizedEmail,
          authMethod: "password",
          hasPassword: true,
          passwordHash: input.passwordHash,
          passwordResetCodeHash: null,
          passwordResetExpiresAt: null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return { conflict: false, profile: toUserProfileDTO(doc!) };
  }

  async updateAccountPassword(
    userId: string,
    passwordHash: string
  ): Promise<boolean> {
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId, isDeleted: { $ne: true } },
      {
        $set: {
          authMethod: "password",
          hasPassword: true,
          passwordHash,
          passwordResetCodeHash: null,
          passwordResetExpiresAt: null,
        },
      },
      { new: true }
    );
    return Boolean(doc);
  }

  async initiatePasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ userId: string; email: string } | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const doc = await UserProfileModel.findOneAndUpdate(
      { email: normalizedEmail, hasPassword: true, isDeleted: { $ne: true } },
      {
        $set: {
          passwordResetCodeHash: resetCodeHash,
          passwordResetExpiresAt: expiresAt,
        },
      },
      { new: true }
    );
    if (!doc) return null;
    return { userId: doc.userId, email: doc.email };
  }

  async confirmPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ userId: string } | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const doc = await UserProfileModel.findOne({
      email: normalizedEmail,
      hasPassword: true,
      isDeleted: { $ne: true },
    });
    if (
      !doc ||
      !doc.passwordResetCodeHash ||
      !doc.passwordResetExpiresAt ||
      doc.passwordResetExpiresAt.getTime() <= Date.now()
    ) {
      return null;
    }
    const a = Buffer.from(doc.passwordResetCodeHash);
    const b = Buffer.from(resetCodeHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    doc.passwordHash = nextPasswordHash;
    doc.passwordResetCodeHash = null;
    doc.passwordResetExpiresAt = null;
    await doc.save();
    await this.revokeAllUserSessions(doc.userId);
    return { userId: doc.userId };
  }

  async getUserProfile(
    userId: string,
    seed?: { email?: string; displayName?: string; authMethod?: UserAuthMethod }
  ): Promise<UserProfileDTO> {
    const existing = await UserProfileModel.findOne({ userId });
    if (existing) {
      return toUserProfileDTO(existing);
    }
    const defaults = createDefaultUserProfile(userId, seed);
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $setOnInsert: {
          userId,
          displayName: defaults.displayName,
          email: defaults.email,
          emailVerified: defaults.emailVerified,
          authMethod: defaults.authMethod,
          hasPassword: false,
          schemaVersion: 1,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return toUserProfileDTO(doc!);
  }

  async updateUserProfile(
    userId: string,
    patch: {
      displayName?: string;
      phoneNumber?: string | null;
      defaultDepartureCity?: string | null;
    }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const $set: Record<string, unknown> = {};
    if (patch.displayName !== undefined) $set.displayName = patch.displayName;
    if (patch.phoneNumber !== undefined) $set.phoneNumber = patch.phoneNumber;
    if (patch.defaultDepartureCity !== undefined) {
      $set.defaultDepartureCity = patch.defaultDepartureCity;
    }
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set },
      { new: true }
    );
    return toUserProfileDTO(doc!);
  }

  async saveUserAvatar(
    userId: string,
    input: { mediaId: string; mimeType: string; dataUri: string }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          avatarMediaId: input.mediaId,
          avatarMimeType: input.mimeType,
          avatarDataUri: input.dataUri,
        },
      },
      { new: true }
    );
    return toUserProfileDTO(doc!);
  }

  async removeUserAvatar(userId: string): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          avatarMediaId: null,
          avatarMimeType: null,
          avatarDataUri: null,
        },
      },
      { new: true }
    );
    return toUserProfileDTO(doc!);
  }

  async initiateEmailChange(
    userId: string,
    input: {
      newEmail: string;
      verificationCodeHash: string;
      expiresAt: Date;
    }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          pendingEmail: input.newEmail,
          emailVerificationHash: input.verificationCodeHash,
          emailVerificationExpiresAt: input.expiresAt,
        },
      },
      { new: true }
    );
    return toUserProfileDTO(doc!);
  }

  async confirmEmailChange(
    userId: string,
    verificationCodeHash: string
  ): Promise<UserProfileDTO | null> {
    const doc = await UserProfileModel.findOne({ userId });
    if (
      !doc ||
      !doc.pendingEmail ||
      !doc.emailVerificationHash ||
      !doc.emailVerificationExpiresAt ||
      doc.emailVerificationExpiresAt.getTime() <= Date.now()
    ) {
      return null;
    }
    const a = Buffer.from(doc.emailVerificationHash);
    const b = Buffer.from(verificationCodeHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    doc.email = doc.pendingEmail;
    doc.pendingEmail = null;
    doc.emailVerificationHash = null;
    doc.emailVerificationExpiresAt = null;
    doc.emailVerified = true;
    await doc.save();
    return toUserProfileDTO(doc);
  }

  async getUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO> {
    const defaults = createDefaultTravelPreferences(userId);
    const doc = await UserTravelPreferencesModel.findOne({ userId }).lean();
    if (!doc) return defaults;
    return {
      ...defaults,
      ...(doc.data ?? {}),
      userId,
      schemaVersion: doc.schemaVersion ?? 1,
      updatedAt:
        doc.updatedAt instanceof Date
          ? doc.updatedAt.toISOString()
          : String(doc.updatedAt),
    };
  }

  async updateUserTravelPreferences(
    userId: string,
    patch: Partial<
      Omit<UserTravelPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<UserTravelPreferencesDTO> {
    const existing = await this.getUserTravelPreferences(userId);
    const mergedData = {
      defaultDepartureLocation:
        patch.defaultDepartureLocation !== undefined
          ? patch.defaultDepartureLocation
          : existing.defaultDepartureLocation,
      preferredTravelStyle:
        patch.preferredTravelStyle !== undefined
          ? patch.preferredTravelStyle
          : existing.preferredTravelStyle,
      preferredTransportMode:
        patch.preferredTransportMode !== undefined
          ? patch.preferredTransportMode
          : existing.preferredTransportMode,
      vehicleType:
        patch.vehicleType !== undefined
          ? patch.vehicleType
          : existing.vehicleType,
      fuelType:
        patch.fuelType !== undefined ? patch.fuelType : existing.fuelType,
      vehicleEfficiencyKmPerUnit:
        patch.vehicleEfficiencyKmPerUnit !== undefined
          ? patch.vehicleEfficiencyKmPerUnit
          : existing.vehicleEfficiencyKmPerUnit,
      maxDailyDrivingHours:
        patch.maxDailyDrivingHours !== undefined
          ? patch.maxDailyDrivingHours
          : existing.maxDailyDrivingHours,
      accommodationCategory:
        patch.accommodationCategory !== undefined
          ? patch.accommodationCategory
          : existing.accommodationCategory,
      preferredDailyBudgetPerPersonMinor:
        patch.preferredDailyBudgetPerPersonMinor !== undefined
          ? patch.preferredDailyBudgetPerPersonMinor
          : existing.preferredDailyBudgetPerPersonMinor,
      preferredBudgetCurrency:
        patch.preferredBudgetCurrency ?? existing.preferredBudgetCurrency,
      travelInterests:
        patch.travelInterests !== undefined
          ? patch.travelInterests
          : existing.travelInterests,
      travelPace:
        patch.travelPace !== undefined ? patch.travelPace : existing.travelPace,
      dietaryPreferences:
        patch.dietaryPreferences !== undefined
          ? patch.dietaryPreferences
          : existing.dietaryPreferences,
      accessibilityRequirements:
        patch.accessibilityRequirements !== undefined
          ? patch.accessibilityRequirements
          : existing.accessibilityRequirements,
      walkingPreference:
        patch.walkingPreference !== undefined
          ? patch.walkingPreference
          : existing.walkingPreference,
      additionalTravelInstructions:
        patch.additionalTravelInstructions !== undefined
          ? patch.additionalTravelInstructions
          : existing.additionalTravelInstructions,
    };

    const doc = await UserTravelPreferencesModel.findOneAndUpdate(
      { userId },
      { $set: { data: mergedData, schemaVersion: 1 }, $setOnInsert: { userId } },
      { upsert: true, new: true }
    );
    return {
      ...mergedData,
      userId,
      schemaVersion: 1,
      updatedAt:
        doc!.updatedAt instanceof Date
          ? doc!.updatedAt.toISOString()
          : new Date().toISOString(),
    };
  }

  async resetUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO> {
    await UserTravelPreferencesModel.deleteOne({ userId });
    return createDefaultTravelPreferences(userId);
  }

  async getApplicationPreferences(userId: string): Promise<ApplicationPreferencesDTO> {
    const doc = await ApplicationPreferencesModel.findOne({ userId });
    return doc
      ? toApplicationPreferencesDTO(doc)
      : createDefaultApplicationPreferences(userId);
  }

  async updateApplicationPreferences(
    userId: string,
    patch: Partial<
      Omit<ApplicationPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<ApplicationPreferencesDTO> {
    const doc = await ApplicationPreferencesModel.findOneAndUpdate(
      { userId },
      { $set: patch, $setOnInsert: { userId, schemaVersion: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return toApplicationPreferencesDTO(doc!);
  }

  async getPrivacyPreferences(userId: string): Promise<PrivacyPreferencesDTO> {
    const doc = await PrivacyPreferencesModel.findOne({ userId });
    return doc
      ? toPrivacyPreferencesDTO(doc)
      : createDefaultPrivacyPreferences(userId);
  }

  async updatePrivacyPreferences(
    userId: string,
    patch: Partial<
      Omit<
        PrivacyPreferencesDTO,
        "userId" | "schemaVersion" | "analyticsConsentUpdatedAt" | "updatedAt"
      >
    >
  ): Promise<PrivacyPreferencesDTO> {
    const $set: Record<string, unknown> = { ...patch };
    if (patch.analyticsOptIn !== undefined) {
      $set.analyticsConsentUpdatedAt = new Date();
    }
    const doc = await PrivacyPreferencesModel.findOneAndUpdate(
      { userId },
      { $set, $setOnInsert: { userId, schemaVersion: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return toPrivacyPreferencesDTO(doc!);
  }

  async createUserSession(input: {
    sessionId: string;
    userId: string;
    deviceLabel: string;
    platform: string;
    authMethod: UserAuthMethod;
    expiresAt: Date;
  }): Promise<UserSessionDTO> {
    const doc = await UserSessionModel.create({
      sessionId: input.sessionId,
      userId: input.userId,
      deviceLabel: input.deviceLabel,
      platform: input.platform,
      authMethod: input.authMethod,
      lastActiveAt: new Date(),
      expiresAt: input.expiresAt,
      revokedAt: null,
    });
    return toUserSessionDTO(doc, input.sessionId);
  }

  async isUserSessionActive(userId: string, sessionId: string): Promise<boolean> {
    const doc = await UserSessionModel.findOne({
      userId,
      sessionId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select({ _id: 1 })
      .lean();
    return Boolean(doc);
  }

  async listUserSessions(
    userId: string,
    currentSessionId?: string
  ): Promise<UserSessionDTO[]> {
    const docs = await UserSessionModel.find({
      userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ lastActiveAt: -1 });
    return docs.map((d) => toUserSessionDTO(d, currentSessionId));
  }

  async revokeUserSession(userId: string, sessionId: string): Promise<boolean> {
    const res = await UserSessionModel.updateOne(
      { userId, sessionId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return res.modifiedCount > 0;
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    const res = await UserSessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return res.modifiedCount;
  }

  async listAllUserShares(userId: string): Promise<PublicLinkOverviewItemDTO[]> {
    const [shares, itineraries] = await Promise.all([
      TripShareModel.find({ ownerId: userId }).sort({ createdAt: -1 }).lean(),
      ItineraryModel.find({ userId }).lean(),
    ]);
    const titleById = new Map<string, string>();
    for (const it of itineraries) {
      titleById.set(String(it._id), it.itinerary?.title || "Trip Itinerary");
    }
    const now = new Date();
    return shares.map((s) => ({
      shareId: s.shareId,
      tripId: s.tripId,
      tripTitle: titleById.get(s.tripId) ?? "Trip Itinerary",
      tokenHint: s.tokenHint,
      selectedSections: s.selectedSections as ShareSectionKey[],
      status: computeEffectiveShareStatus(
        {
          status: s.status as "active" | "revoked",
          expiresAt: s.expiresAt ? new Date(s.expiresAt) : null,
        },
        now
      ),
      expiresAt: s.expiresAt ? new Date(s.expiresAt).toISOString() : null,
      createdAt:
        s.createdAt instanceof Date
          ? s.createdAt.toISOString()
          : new Date().toISOString(),
      accessCount: 0,
    }));
  }

  async createSupportTicket(input: {
    userId: string;
    category: SupportTicketCategory;
    subject: string;
    description: string;
    attachmentName?: string | null;
    attachmentMimeType?: string | null;
    attachmentDataUri?: string | null;
    diagnosticsIncluded: boolean;
    diagnosticsSummary?: Record<string, string> | null;
  }): Promise<SupportTicketDTO> {
    const doc = await SupportTicketModel.create({
      ticketId: `tkt-${crypto.randomUUID().slice(0, 12)}`,
      userId: input.userId,
      category: input.category,
      subject: input.subject,
      description: input.description,
      attachmentName: input.attachmentName ?? null,
      attachmentMimeType: input.attachmentMimeType ?? null,
      attachmentDataUri: input.attachmentDataUri ?? null,
      diagnosticsIncluded: input.diagnosticsIncluded,
      diagnosticsSummary: input.diagnosticsSummary ?? null,
      status: "submitted",
    });
    return toSupportTicketDTO(doc);
  }

  async listSupportTickets(userId: string): Promise<SupportTicketDTO[]> {
    const docs = await SupportTicketModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50);
    return docs.map(toSupportTicketDTO);
  }

  async createDataExportRequest(input: {
    userId: string;
    exportId: string;
    tokenHash: string;
    payloadJson: string;
    payloadSizeBytes: number;
    expiresAt: Date;
  }): Promise<DataExportRequestDTO> {
    const doc = await DataExportRequestModel.create({
      exportId: input.exportId,
      userId: input.userId,
      tokenHash: input.tokenHash,
      status: "ready",
      payloadJson: input.payloadJson,
      payloadSizeBytes: input.payloadSizeBytes,
      expiresAt: input.expiresAt,
    });
    return toDataExportRequestDTO(doc);
  }

  async getDataExportPayloadById(
    userId: string,
    exportId: string,
    tokenHash: string
  ): Promise<{ exportMeta: DataExportRequestDTO; payloadJson: string } | null> {
    const doc = await DataExportRequestModel.findOne({ exportId, userId });
    if (!doc || doc.expiresAt.getTime() <= Date.now()) return null;
    const a = Buffer.from(doc.tokenHash);
    const b = Buffer.from(tokenHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return {
      exportMeta: toDataExportRequestDTO(doc),
      payloadJson: doc.payloadJson,
    };
  }

  async isAccountDeleted(userId: string): Promise<boolean> {
    const userIdHash = crypto.createHash("sha256").update(userId).digest("hex");
    const rec = await AccountDeletionRequestModel.exists({
      userIdHash,
      status: "completed",
    });
    return Boolean(rec);
  }

  async deleteEntireAccountCascade(input: {
    userId: string;
    retentionNotice: string;
  }): Promise<AccountDeletionResultDTO> {
    const { userId, retentionNotice } = input;
    const deletionId = `del-${crypto.randomUUID().slice(0, 12)}`;
    const userIdHash = crypto.createHash("sha256").update(userId).digest("hex");
    const requestedAt = new Date();

    const activeJobsRes = await GenerationJobModel.updateMany(
      { userId, status: { $in: ["queued", ...IN_PROGRESS_STATUSES] } },
      {
        $set: {
          status: "cancelled",
          stageLabel: "Account deleted",
          lockedBy: null,
          leaseExpiresAt: null,
        },
      }
    );
    const sessionsRes = await UserSessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: requestedAt } }
    );

    const [
      itinerariesRes,
      versionsRes,
      draftsRes,
      expensesRes,
      settlementsRes,
      convosRes,
      sharesRes,
      tokensRes,
      weatherSnapRes,
      weatherAlertsRes,
    ] = await Promise.all([
      ItineraryModel.deleteMany({ userId }),
      ItineraryVersionModel.deleteMany({ userId }),
      TripDraftModel.deleteMany({ accountId: userId }),
      TripExpenseModel.deleteMany({ userId }),
      ExpenseSettlementModel.deleteMany({ userId }),
      AssistantConversationModel.deleteMany({ userId }),
      TripShareModel.deleteMany({ ownerId: userId }),
      DevicePushTokenModel.deleteMany({ userId }),
      TripWeatherSnapshotModel.deleteMany({ userId }),
      TravelWeatherAlertModel.deleteMany({ userId }),
      ItineraryUserStateModel.deleteMany({ userId }),
      ItineraryRouteModel.deleteMany({ userId }),
      RouteOptimizationProposalModel.deleteMany({ userId }),
      TripBudgetModel.deleteMany({ userId }),
      ExpenseCategoryModel.deleteMany({ userId }),
      TripParticipantModel.deleteMany({ userId }),
      AssistantMessageModel.deleteMany({ userId }),
      ItineraryModificationProposalModel.deleteMany({ userId }),
      PublicItinerarySnapshotModel.deleteMany({ ownerId: userId }),
      ProcessedSyncOperationModel.deleteMany({ userId }),
      NotificationPreferenceModel.deleteMany({ userId }),
      UserProfileModel.deleteMany({ userId }),
      UserTravelPreferencesModel.deleteMany({ userId }),
      ApplicationPreferencesModel.deleteMany({ userId }),
      PrivacyPreferencesModel.deleteMany({ userId }),
      SupportTicketModel.deleteMany({ userId }),
      DataExportRequestModel.deleteMany({ userId }),
      GenerationJobModel.deleteMany({
        userId,
        status: { $in: ["completed", "failed"] },
      }),
      AIUsageModel.deleteMany({ userId }),
      ProviderUsageModel.deleteMany({ userId }),
    ]);

    const completedAt = new Date();
    const deletedCounts: AccountDeletionResultDTO["deletedCounts"] = {
      itineraries: itinerariesRes.deletedCount ?? 0,
      versions: versionsRes.deletedCount ?? 0,
      drafts: draftsRes.deletedCount ?? 0,
      expenses: expensesRes.deletedCount ?? 0,
      settlements: settlementsRes.deletedCount ?? 0,
      conversations: convosRes.deletedCount ?? 0,
      shares: sharesRes.deletedCount ?? 0,
      pushTokens: tokensRes.deletedCount ?? 0,
      weatherRecords:
        (weatherSnapRes.deletedCount ?? 0) +
        (weatherAlertsRes.deletedCount ?? 0),
      jobsCancelled: activeJobsRes.modifiedCount ?? 0,
      sessionsRevoked: sessionsRes.modifiedCount ?? 0,
    };

    await AccountDeletionRequestModel.create({
      deletionId,
      userIdHash,
      status: "completed",
      deletedCounts,
      retentionNotice,
      requestedAt,
      completedAt,
    });

    return {
      deletionId,
      status: "completed",
      requestedAt: requestedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      deletedCounts,
      retentionNotice,
    };
  }
}

/**
 * In-memory implementation mirroring MongoDB repository semantics for automated testing.
 */
export class InMemoryPlannerRepository implements PlannerRepository {
  readonly jobs = new Map<string, StoredJobRecord>();
  readonly itineraries = new Map<string, StoredItineraryRecord>();
  readonly userStates = new Map<string, ItineraryUserState>();
  readonly usage: (AIUsageRecordInput & { createdAt: Date })[] = [];
  readonly locationCache = new Map<
    string,
    { location: ResolvedLocation; expiresAt: number }
  >();
  readonly segmentCache = new Map<
    string,
    { segment: RouteSegment; expiresAt: number }
  >();
  readonly itineraryRoutes = new Map<string, ItineraryRouteRecord>();
  readonly proposals = new Map<string, RouteOptimizationProposal>();
  readonly providerUsage: (ProviderUsageInput & { createdAt: Date })[] = [];
  readonly tripBudgets = new Map<string, TripBudgetDTO>();
  readonly tripCategories = new Map<string, ExpenseCategoryDTO[]>();
  readonly tripParticipants = new Map<string, TripParticipantDTO[]>();
  readonly tripExpenses = new Map<string, (TripExpenseDTO & { idempotencyKey?: string })[]>();
  readonly tripSettlements = new Map<
    string,
    (ExpenseSettlementDTO & { idempotencyKey?: string })[]
  >();
  readonly assistantConversations = new Map<string, AssistantConversationDTO[]>();
  readonly assistantMessages = new Map<
    string,
    (AssistantMessageDTO & { idempotencyKey?: string })[]
  >();
  readonly assistantProposals = new Map<string, StoredModificationProposal[]>();
  readonly itineraryVersions = new Map<string, StoredItineraryVersion[]>();
  readonly syncedDrafts = new Map<string, SyncedTripDraftDTO>();
  readonly tripShares = new Map<string, StoredTripShareRecord>();
  readonly publicSnapshots = new Map<string, StoredPublicSnapshotRecord>();
  readonly processedSyncOps = new Map<string, SyncOperationResultDTO>();
  readonly weatherCache = new Map<
    string,
    { payload: unknown; expiresAt: number }
  >();
  readonly tripWeatherSnapshots = new Map<
    string,
    {
      snapshot: TripWeatherSnapshotDTO;
      lastRefreshedAt: Date;
      nextRefreshDueAt: Date;
      expiresAt: Date;
    }
  >();
  readonly weatherAlerts = new Map<string, TravelWeatherAlertDTO>();
  readonly notificationPreferences = new Map<string, NotificationPreferenceDTO>();
  readonly devicePushTokens = new Map<string, DevicePushTokenDTO & { userId: string; isValid: boolean }>();
  readonly weatherMonitorLocks = new Map<
    string,
    { lockedBy: string; leaseExpiresAt: number }
  >();
  readonly weatherRefreshLog: { userId: string; dateKey: string; provider: string; callsUsed: number }[] = [];
  readonly userProfiles = new Map<
    string,
    UserProfileDTO & {
      emailVerificationHash?: string | null;
      emailVerificationExpiresAt?: Date | null;
      avatarMimeType?: string | null;
      passwordHash?: string | null;
      passwordResetCodeHash?: string | null;
      passwordResetExpiresAt?: Date | null;
    }
  >();
  readonly travelPreferences = new Map<string, UserTravelPreferencesDTO>();
  readonly applicationPreferences = new Map<string, ApplicationPreferencesDTO>();
  readonly privacyPreferences = new Map<string, PrivacyPreferencesDTO>();
  readonly userSessions = new Map<
    string,
    UserSessionDTO & { userId: string; revokedAt: Date | null }
  >();
  readonly supportTickets = new Map<string, SupportTicketDTO[]>();
  readonly dataExports = new Map<
    string,
    {
      exportMeta: DataExportRequestDTO;
      userId: string;
      tokenHash: string;
      payloadJson: string;
    }
  >();
  readonly deletedAccountHashes = new Set<string>();

  private stateKey(userId: string, itineraryId: string) {
    return `${userId}:${itineraryId}`;
  }

  async findJobByIdempotencyKey(userId: string, idempotencyKey: string) {
    for (const job of this.jobs.values()) {
      if (job.userId === userId && job.idempotencyKey === idempotencyKey) {
        return { ...job };
      }
    }
    return null;
  }

  async findActiveOrCompletedJobByHash(userId: string, requestHash: string) {
    const matches = Array.from(this.jobs.values())
      .filter(
        (j) =>
          j.userId === userId &&
          j.requestHash === requestHash &&
          (j.status === "queued" ||
            IN_PROGRESS_STATUSES.includes(j.status) ||
            j.status === "completed")
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matches[0] ? { ...matches[0] } : null;
  }

  async createJob(input: {
    jobId: string;
    userId: string;
    idempotencyKey?: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    maxAttempts: number;
  }) {
    const now = new Date();
    const job: StoredJobRecord = {
      jobId: input.jobId,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      status: "queued",
      stageLabel: "Queued for generation",
      attempt: 0,
      maxAttempts: input.maxAttempts,
      lockedBy: null,
      lockedAt: null,
      leaseExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.jobId, job);
    return { ...job };
  }

  async getJobById(jobId: string) {
    const job = this.jobs.get(jobId);
    return job ? { ...job } : null;
  }

  async claimNextAvailableJob(workerId: string, leaseDurationMs: number) {
    const now = new Date();
    const candidates = Array.from(this.jobs.values())
      .filter(
        (job) =>
          job.status === "queued" ||
          (IN_PROGRESS_STATUSES.includes(job.status) &&
            job.leaseExpiresAt !== null &&
            job.leaseExpiresAt !== undefined &&
            job.leaseExpiresAt.getTime() < now.getTime())
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const target = candidates[0];
    if (!target) return null;

    target.status = "preparing_context";
    target.stageLabel = "Preparing destination & travel context";
    target.lockedBy = workerId;
    target.lockedAt = now;
    target.leaseExpiresAt = new Date(now.getTime() + leaseDurationMs);
    target.attempt += 1;
    target.updatedAt = new Date();
    return { ...target };
  }

  async updateJobProgress(
    jobId: string,
    workerId: string,
    patch: {
      status: GenerationJobStatus;
      stageLabel: string;
      leaseExpiresAt?: Date | null;
      itineraryId?: string;
      error?: StoredJobRecord["error"];
    }
  ) {
    const job = this.jobs.get(jobId);
    if (!job || job.lockedBy !== workerId || job.status === "cancelled") return null;

    job.status = patch.status;
    job.stageLabel = patch.stageLabel;
    if (patch.leaseExpiresAt !== undefined) job.leaseExpiresAt = patch.leaseExpiresAt;
    if (patch.itineraryId !== undefined) job.itineraryId = patch.itineraryId;
    if (patch.error !== undefined) job.error = patch.error;
    if (patch.status === "completed" || patch.status === "failed") {
      job.lockedBy = null;
      job.leaseExpiresAt = null;
    }
    job.updatedAt = new Date();
    return { ...job };
  }

  async requeueFailedJob(jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "failed") return null;

    job.status = "queued";
    job.stageLabel = "Re-queued for generation";
    job.lockedBy = null;
    job.lockedAt = null;
    job.leaseExpiresAt = null;
    job.error = undefined;
    job.updatedAt = new Date();
    return { ...job };
  }

  async saveItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
  }) {
    const id = `itin-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date();
    const record: StoredItineraryRecord = {
      id,
      userId: input.userId,
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      itinerary: { ...input.itinerary, id },
      originalItinerary: { ...input.itinerary, id },
      itineraryVersion: 1,
      schemaVersion: input.itinerary.schemaVersion,
      promptVersion: input.itinerary.promptVersion,
      providerModel: input.providerModel,
      assumptions: input.itinerary.assumptions,
      factualVerification: input.itinerary.factualVerification,
      createdAt: now,
      updatedAt: now,
    };
    this.itineraries.set(id, record);
    return { ...record };
  }

  async getItineraryById(id: string) {
    const rec = this.itineraries.get(id);
    return rec ? { ...rec } : null;
  }

  async listItinerariesByUser(userId: string) {
    return Array.from(this.itineraries.values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async deleteItineraryById(id: string, userId: string) {
    const rec = this.itineraries.get(id);
    if (!rec || rec.userId !== userId) return false;
    this.userStates.delete(this.stateKey(userId, id));
    this.itineraryRoutes.delete(this.stateKey(userId, id));
    this.tripBudgets.delete(this.stateKey(userId, id));
    this.tripCategories.delete(this.stateKey(userId, id));
    this.tripParticipants.delete(this.stateKey(userId, id));
    this.tripExpenses.delete(this.stateKey(userId, id));
    this.tripSettlements.delete(this.stateKey(userId, id));
    this.assistantConversations.delete(this.stateKey(userId, id));
    this.assistantMessages.delete(this.stateKey(userId, id));
    this.assistantProposals.delete(this.stateKey(userId, id));
    this.itineraryVersions.delete(this.stateKey(userId, id));
    this.tripWeatherSnapshots.delete(this.stateKey(userId, id));
    for (const [aid, alert] of this.weatherAlerts.entries()) {
      if (alert.tripId === id) {
        this.weatherAlerts.delete(aid);
      }
    }
    for (const [sid, share] of this.tripShares.entries()) {
      if (share.ownerId === userId && share.tripId === id) {
        this.tripShares.delete(sid);
        this.publicSnapshots.delete(share.snapshotId);
      }
    }
    for (const [pid, prop] of this.proposals.entries()) {
      if (prop.userId === userId && prop.itineraryId === id) {
        this.proposals.delete(pid);
      }
    }
    if (rec && rec.userId === userId) {
      for (const job of this.jobs.values()) {
        if (
          job.userId === userId &&
          (job.itineraryId === id || job.requestHash === rec.requestHash)
        ) {
          if (job.status === "queued" || IN_PROGRESS_STATUSES.includes(job.status)) {
            job.status = "cancelled";
            job.stageLabel = "Trip deleted";
            job.lockedBy = null;
            job.leaseExpiresAt = null;
            job.updatedAt = new Date();
          } else if (job.status === "completed") {
            this.jobs.delete(job.jobId);
          }
        }
      }
    }
    return this.itineraries.delete(id);
  }

  async getItineraryUserState(userId: string, itineraryId: string) {
    const existing = this.userStates.get(this.stateKey(userId, itineraryId));
    return existing ? normalizeUserStateDoc({
      ...existing,
      updatedAt: new Date(existing.updatedAt),
    }) : createDefaultUserState();
  }

  async getUserStatesByItineraryIds(userId: string, itineraryIds: string[]) {
    const map = new Map<string, ItineraryUserState>();
    for (const id of itineraryIds) {
      const existing = this.userStates.get(this.stateKey(userId, id));
      if (existing) {
        map.set(
          id,
          normalizeUserStateDoc({
            ...existing,
            updatedAt: new Date(existing.updatedAt),
          })
        );
      }
    }
    return map;
  }

  private getOrCreateMutableState(
    userId: string,
    itineraryId: string
  ): ItineraryUserState {
    const key = this.stateKey(userId, itineraryId);
    let current = this.userStates.get(key);
    if (!current) {
      current = createDefaultUserState();
      this.userStates.set(key, current);
    }
    return current;
  }

  async updateItineraryMetadata(
    userId: string,
    itineraryId: string,
    patch: { isSaved?: boolean; customTitle?: string | null }
  ) {
    const current = this.getOrCreateMutableState(userId, itineraryId);
    if (patch.isSaved !== undefined) {
      current.isSaved = patch.isSaved;
    }
    if (patch.customTitle !== undefined) {
      current.customTitle =
        patch.customTitle && patch.customTitle.trim().length > 0
          ? patch.customTitle.trim()
          : null;
    }
    current.updatedAt = new Date().toISOString();
    return this.getItineraryUserState(userId, itineraryId);
  }

  async updateActivityState(
    userId: string,
    itineraryId: string,
    activityId: string,
    patch: { status?: ActivityCompletionStatus; note?: string | null }
  ) {
    const current = this.getOrCreateMutableState(userId, itineraryId);
    if (patch.status !== undefined) {
      if (patch.status === "pending") {
        delete current.activityProgress[activityId];
      } else {
        current.activityProgress[activityId] = patch.status;
      }
    }
    if (patch.note !== undefined) {
      if (patch.note === null || patch.note.length === 0) {
        delete current.activityNotes[activityId];
      } else {
        current.activityNotes[activityId] = patch.note;
      }
    }
    current.updatedAt = new Date().toISOString();
    return this.getItineraryUserState(userId, itineraryId);
  }

  async updatePackingState(
    userId: string,
    itineraryId: string,
    operation: PackingUpdateOperation
  ) {
    const current = this.getOrCreateMutableState(userId, itineraryId);
    switch (operation.action) {
      case "toggleBuiltIn": {
        current.packingState[operation.itemId] = operation.packed;
        break;
      }
      case "addCustom": {
        current.customPackingItems.push({
          id: `pack-${crypto.randomUUID().slice(0, 10)}`,
          item: operation.item,
          category: operation.category,
          essential: Boolean(operation.essential),
          packed: false,
        });
        break;
      }
      case "toggleCustom": {
        const target = current.customPackingItems.find(
          (i) => i.id === operation.itemId
        );
        if (target) target.packed = operation.packed;
        break;
      }
      case "removeCustom": {
        current.customPackingItems = current.customPackingItems.filter(
          (i) => i.id !== operation.itemId
        );
        break;
      }
      case "resetAll": {
        current.packingState = {};
        current.customPackingItems = current.customPackingItems.map((item) => ({
          ...item,
          packed: false,
        }));
        break;
      }
    }
    current.updatedAt = new Date().toISOString();
    return this.getItineraryUserState(userId, itineraryId);
  }

  async recordAIUsage(input: AIUsageRecordInput) {
    this.usage.push({ ...input, createdAt: new Date() });
  }

  async getDailyUsageCount(userId: string, dateKey: string) {
    return this.usage.filter(
      (u) =>
        u.userId === userId &&
        u.dateKey === dateKey &&
        (u.operation === "discover" || u.operation === "generate")
    ).length;
  }

  async getDailyAssistantUsageCount(userId: string, dateKey: string) {
    return this.usage.filter(
      (u) =>
        u.userId === userId &&
        u.dateKey === dateKey &&
        (u.operation === "assistant_qa" || u.operation === "assistant_modify")
    ).length;
  }

  async applyItineraryRouteUpdate(input: {
    id: string;
    userId: string;
    expectedVersion: number;
    nextItinerary: GeneratedItinerary;
    nextTripRequest?: TripPlanningRequest;
  }) {
    const rec = this.itineraries.get(input.id);
    if (!rec || rec.userId !== input.userId) {
      return { updated: null, conflict: false };
    }
    if (rec.itineraryVersion !== input.expectedVersion) {
      return { updated: null, conflict: true };
    }

    const updated: StoredItineraryRecord = {
      ...rec,
      originalItinerary: rec.originalItinerary ?? rec.itinerary,
      itinerary: { ...input.nextItinerary, id: rec.id },
      tripRequest: input.nextTripRequest ?? rec.tripRequest,
      itineraryVersion: rec.itineraryVersion + 1,
      updatedAt: new Date(),
    };
    this.itineraries.set(rec.id, updated);
    return { updated: { ...updated }, conflict: false };
  }

  async getCachedResolvedLocation(lookupKey: string) {
    const entry = this.locationCache.get(lookupKey);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.locationCache.delete(lookupKey);
      return null;
    }
    return { ...entry.location };
  }

  async setCachedResolvedLocation(
    lookupKey: string,
    location: ResolvedLocation,
    _dataSource: string,
    ttlMs: number
  ) {
    this.locationCache.set(lookupKey, {
      location: { ...location },
      expiresAt: Date.now() + ttlMs,
    });
  }

  async getCachedRouteSegment(segmentKey: string) {
    const entry = this.segmentCache.get(segmentKey);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.segmentCache.delete(segmentKey);
      return null;
    }
    return { ...entry.segment };
  }

  async setCachedRouteSegment(
    segmentKey: string,
    segment: RouteSegment,
    _originKey: string,
    _destinationKey: string,
    ttlMs: number
  ) {
    this.segmentCache.set(segmentKey, {
      segment: { ...segment },
      expiresAt: Date.now() + ttlMs,
    });
  }

  async getItineraryRoute(userId: string, itineraryId: string) {
    const route = this.itineraryRoutes.get(this.stateKey(userId, itineraryId));
    return route ? { ...route } : null;
  }

  async saveItineraryRoute(route: Omit<ItineraryRouteRecord, "id">) {
    const record: ItineraryRouteRecord = {
      id: `route-${route.itineraryId}`,
      ...route,
    };
    this.itineraryRoutes.set(
      this.stateKey(route.userId, route.itineraryId),
      record
    );
    return { ...record };
  }

  async saveOptimizationProposal(proposal: RouteOptimizationProposal) {
    this.proposals.set(proposal.proposalId, { ...proposal });
  }

  async getOptimizationProposal(proposalId: string) {
    const prop = this.proposals.get(proposalId);
    if (!prop) return null;
    if (
      prop.status === "pending" &&
      new Date(prop.expiresAt).getTime() < Date.now()
    ) {
      return null;
    }
    return { ...prop };
  }

  async markProposalStatus(
    proposalId: string,
    status: RouteOptimizationProposal["status"]
  ) {
    const prop = this.proposals.get(proposalId);
    if (prop) {
      prop.status = status;
    }
  }

  async recordProviderUsage(input: ProviderUsageInput) {
    this.providerUsage.push({ ...input, createdAt: new Date() });
  }

  async getDailyProviderCredits(userId: string, dateKey: string) {
    return this.providerUsage
      .filter((u) => u.userId === userId && u.dateKey === dateKey)
      .reduce((sum, u) => sum + u.creditsUsed, 0);
  }

  async getOrInitTripFinanceState(
    userId: string,
    record: StoredItineraryRecord
  ) {
    const key = this.stateKey(userId, record.id);

    let categories = this.tripCategories.get(key);
    if (!categories) {
      categories = createDefaultExpenseCategories(record.tripRequest);
      this.tripCategories.set(key, categories);
    }

    let participants = this.tripParticipants.get(key);
    if (!participants) {
      const now = new Date().toISOString();
      participants = createInitialParticipants(record.tripRequest).map((p) => ({
        ...p,
        createdAt: now,
        updatedAt: now,
      }));
      this.tripParticipants.set(key, participants);
    }

    let budget = this.tripBudgets.get(key);
    if (!budget) {
      const route = await this.getItineraryRoute(userId, record.id);
      const init = buildInitialTripBudget({
        userId,
        itineraryId: record.id,
        tripRequest: record.tripRequest,
        itinerary: record.originalItinerary ?? record.itinerary,
        categories,
        routeRecord: route,
      });
      budget = { ...init, updatedAt: new Date().toISOString() };
      this.tripBudgets.set(key, budget);
    }

    const expenses = (this.tripExpenses.get(key) ?? [])
      .slice()
      .sort((a, b) =>
        b.expenseDate !== a.expenseDate
          ? b.expenseDate.localeCompare(a.expenseDate)
          : b.createdAt.localeCompare(a.createdAt)
      )
      .map((e) => toTripExpenseDTO(e));

    const settlements = (this.tripSettlements.get(key) ?? [])
      .slice()
      .sort((a, b) =>
        b.settlementDate !== a.settlementDate
          ? b.settlementDate.localeCompare(a.settlementDate)
          : b.createdAt.localeCompare(a.createdAt)
      )
      .map((s) => toExpenseSettlementDTO(s));

    return {
      budget: toTripBudgetDTO(budget),
      categories: categories.map(toExpenseCategoryDTO),
      participants: participants.map(toTripParticipantDTO),
      expenses,
      settlements,
    };
  }

  async updateTripBudget(
    userId: string,
    itineraryId: string,
    expectedVersion: number | undefined,
    patch: {
      totalBudgetMinor?: number;
      emergencyReserveMinor?: number;
      categoryAllocations?: BudgetCategoryAllocation[];
      roadTripAssumptions?: RoadTripCostAssumptions;
      alertsConfig?: BudgetAlertsConfig;
    }
  ) {
    const key = this.stateKey(userId, itineraryId);
    const existing = this.tripBudgets.get(key);
    if (!existing) return { budget: null, conflict: false };
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return { budget: null, conflict: true };
    }

    const updated: TripBudgetDTO = {
      ...existing,
      ...(patch.totalBudgetMinor !== undefined
        ? { totalBudgetMinor: patch.totalBudgetMinor }
        : {}),
      ...(patch.emergencyReserveMinor !== undefined
        ? { emergencyReserveMinor: patch.emergencyReserveMinor }
        : {}),
      ...(patch.categoryAllocations !== undefined
        ? { categoryAllocations: patch.categoryAllocations.map((a) => ({ ...a })) }
        : {}),
      ...(patch.roadTripAssumptions !== undefined
        ? { roadTripAssumptions: { ...patch.roadTripAssumptions } }
        : {}),
      ...(patch.alertsConfig !== undefined
        ? { alertsConfig: { ...patch.alertsConfig } }
        : {}),
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };
    this.tripBudgets.set(key, updated);
    return { budget: toTripBudgetDTO(updated), conflict: false };
  }

  async createCustomCategory(
    userId: string,
    itineraryId: string,
    category: ExpenseCategoryDTO
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripCategories.get(key) ?? [];
    list.push({ ...category });
    this.tripCategories.set(key, list);
    return toExpenseCategoryDTO(category);
  }

  async addParticipant(userId: string, itineraryId: string, name: string) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripParticipants.get(key) ?? [];
    const now = new Date().toISOString();
    const created: TripParticipantDTO = {
      participantId: `part-${crypto.randomUUID().slice(0, 8)}`,
      name,
      isOwner: false,
      createdAt: now,
      updatedAt: now,
    };
    list.push(created);
    this.tripParticipants.set(key, list);
    return toTripParticipantDTO(created);
  }

  async renameParticipant(
    userId: string,
    itineraryId: string,
    participantId: string,
    name: string
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripParticipants.get(key) ?? [];
    const target = list.find((p) => p.participantId === participantId);
    if (!target) return null;
    target.name = name;
    target.updatedAt = new Date().toISOString();
    return toTripParticipantDTO(target);
  }

  async removeParticipant(
    userId: string,
    itineraryId: string,
    participantId: string
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripParticipants.get(key) ?? [];
    const target = list.find((p) => p.participantId === participantId);
    if (!target) return { deleted: false };
    if (target.isOwner) return { deleted: false, isOwner: true };

    const expenses = this.tripExpenses.get(key) ?? [];
    const settlements = this.tripSettlements.get(key) ?? [];
    const hasExp = expenses.some(
      (e) =>
        e.paidByParticipantId === participantId ||
        e.shares.some((s) => s.participantId === participantId)
    );
    const hasSet = settlements.some(
      (s) =>
        s.fromParticipantId === participantId ||
        s.toParticipantId === participantId
    );
    if (hasExp || hasSet) {
      return { deleted: false, hasRecords: true };
    }

    this.tripParticipants.set(
      key,
      list.filter((p) => p.participantId !== participantId)
    );
    return { deleted: true };
  }

  async createExpense(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    amountMinor: number;
    categoryId: string;
    description: string;
    expenseDate: string;
    dayNumber: number | null;
    paidByParticipantId: string;
    paymentMethod: ExpensePaymentMethod;
    splitMethod: ExpenseSplitMethod;
    shares: ExpenseShareAllocation[];
    notes?: string;
    idempotencyKey?: string;
  }) {
    const key = this.stateKey(input.userId, input.itineraryId);
    const list = this.tripExpenses.get(key) ?? [];
    if (input.idempotencyKey) {
      const dup = list.find((e) => e.idempotencyKey === input.idempotencyKey);
      if (dup) return { expense: toTripExpenseDTO(dup), duplicate: true };
    }

    const now = new Date().toISOString();
    const record: TripExpenseDTO & { idempotencyKey?: string } = {
      expenseId: `exp-${crypto.randomUUID().slice(0, 12)}`,
      itineraryId: input.itineraryId,
      currency: input.currency,
      amountMinor: input.amountMinor,
      categoryId: input.categoryId,
      description: input.description,
      expenseDate: input.expenseDate,
      dayNumber: input.dayNumber,
      paidByParticipantId: input.paidByParticipantId,
      paymentMethod: input.paymentMethod,
      splitMethod: input.splitMethod,
      shares: input.shares.map((s) => ({ ...s })),
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    list.push(record);
    this.tripExpenses.set(key, list);
    return { expense: toTripExpenseDTO(record), duplicate: false };
  }

  async updateExpense(
    userId: string,
    itineraryId: string,
    expenseId: string,
    expectedVersion: number | undefined,
    patch: {
      amountMinor: number;
      categoryId: string;
      description: string;
      expenseDate: string;
      dayNumber: number | null;
      paidByParticipantId: string;
      paymentMethod: ExpensePaymentMethod;
      splitMethod: ExpenseSplitMethod;
      shares: ExpenseShareAllocation[];
      notes?: string;
    }
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripExpenses.get(key) ?? [];
    const target = list.find((e) => e.expenseId === expenseId);
    if (!target) return { expense: null, conflict: false };
    if (expectedVersion !== undefined && target.version !== expectedVersion) {
      return { expense: null, conflict: true };
    }

    Object.assign(target, {
      ...patch,
      shares: patch.shares.map((s) => ({ ...s })),
      version: target.version + 1,
      updatedAt: new Date().toISOString(),
    });
    return { expense: toTripExpenseDTO(target), conflict: false };
  }

  async deleteExpense(userId: string, itineraryId: string, expenseId: string) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.tripExpenses.get(key) ?? [];
    const next = list.filter((e) => e.expenseId !== expenseId);
    if (next.length === list.length) return false;
    this.tripExpenses.set(key, next);
    return true;
  }

  async createSettlement(input: {
    userId: string;
    itineraryId: string;
    currency: CurrencyCode;
    fromParticipantId: string;
    toParticipantId: string;
    amountMinor: number;
    settlementDate: string;
    note?: string;
    idempotencyKey?: string;
  }) {
    const key = this.stateKey(input.userId, input.itineraryId);
    const list = this.tripSettlements.get(key) ?? [];
    if (input.idempotencyKey) {
      const dup = list.find((s) => s.idempotencyKey === input.idempotencyKey);
      if (dup) {
        return { settlement: toExpenseSettlementDTO(dup), duplicate: true };
      }
    }

    const now = new Date().toISOString();
    const record: ExpenseSettlementDTO & { idempotencyKey?: string } = {
      settlementId: `set-${crypto.randomUUID().slice(0, 12)}`,
      itineraryId: input.itineraryId,
      currency: input.currency,
      fromParticipantId: input.fromParticipantId,
      toParticipantId: input.toParticipantId,
      amountMinor: input.amountMinor,
      settlementDate: input.settlementDate,
      ...(input.note ? { note: input.note } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      createdAt: now,
    };
    list.push(record);
    this.tripSettlements.set(key, list);
    return { settlement: toExpenseSettlementDTO(record), duplicate: false };
  }

  // ============================================================
  // Component 09: AI Assistant & Version History (In-Memory)
  // ============================================================

  async createAssistantConversation(
    userId: string,
    itineraryId: string,
    title = "Trip Assistant"
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.assistantConversations.get(key) ?? [];
    const now = new Date().toISOString();
    const conv: AssistantConversationDTO = {
      conversationId: `conv-${crypto.randomUUID().slice(0, 12)}`,
      itineraryId,
      title,
      summaryDigest: "",
      messageCount: 0,
      lastMessageAt: now,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    list.push(conv);
    this.assistantConversations.set(key, list);
    return { ...conv };
  }

  async listAssistantConversations(userId: string, itineraryId: string) {
    const list = this.assistantConversations.get(this.stateKey(userId, itineraryId)) ?? [];
    return list
      .slice()
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((c) => ({ ...c }));
  }

  async getAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const list = this.assistantConversations.get(this.stateKey(userId, itineraryId)) ?? [];
    const hit = list.find((c) => c.conversationId === conversationId);
    return hit ? { ...hit } : null;
  }

  async clearAssistantConversation(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const key = this.stateKey(userId, itineraryId);
    const list = this.assistantConversations.get(key) ?? [];
    const conv = list.find((c) => c.conversationId === conversationId);
    if (!conv) return false;

    const msgs = this.assistantMessages.get(key) ?? [];
    this.assistantMessages.set(
      key,
      msgs.filter((m) => m.conversationId !== conversationId)
    );
    conv.messageCount = 0;
    conv.summaryDigest = "";
    conv.lastMessageAt = new Date().toISOString();
    conv.updatedAt = conv.lastMessageAt;
    return true;
  }

  async updateConversationDigest(
    userId: string,
    itineraryId: string,
    conversationId: string,
    summaryDigest: string
  ) {
    const list = this.assistantConversations.get(this.stateKey(userId, itineraryId)) ?? [];
    const conv = list.find((c) => c.conversationId === conversationId);
    if (conv) {
      conv.summaryDigest = summaryDigest;
      conv.updatedAt = new Date().toISOString();
    }
  }

  async listAssistantMessages(
    userId: string,
    itineraryId: string,
    conversationId: string
  ) {
    const msgs = this.assistantMessages.get(this.stateKey(userId, itineraryId)) ?? [];
    return msgs
      .filter((m) => m.conversationId === conversationId)
      .map((m) => ({ ...m }));
  }

  async findAssistantMessageByIdempotency(
    userId: string,
    conversationId: string,
    idempotencyKey: string
  ) {
    for (const [key, list] of this.assistantMessages.entries()) {
      if (!key.startsWith(`${userId}:`)) continue;
      const hit = list.find(
        (m) => m.conversationId === conversationId && m.idempotencyKey === idempotencyKey
      );
      if (hit) return { ...hit };
    }
    return null;
  }

  async getAssistantMessage(
    userId: string,
    itineraryId: string,
    conversationId: string,
    messageId: string
  ) {
    const list = this.assistantMessages.get(this.stateKey(userId, itineraryId)) ?? [];
    const hit = list.find(
      (m) => m.conversationId === conversationId && m.messageId === messageId
    );
    return hit ? { ...hit } : null;
  }

  async createAssistantMessage(input: {
    userId: string;
    itineraryId: string;
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    intent?: AssistantIntentType;
    context?: AssistantModificationContext;
    proposalId?: string;
    suggestedInstructions?: string[];
    verificationNote?: string;
    isVerifiedFactual?: boolean;
    status?: "completed" | "failed";
    retryable?: boolean;
    idempotencyKey?: string;
  }) {
    const key = this.stateKey(input.userId, input.itineraryId);
    const list = this.assistantMessages.get(key) ?? [];
    const now = new Date().toISOString();
    const msg: AssistantMessageDTO & { idempotencyKey?: string } = {
      messageId: `msg-${crypto.randomUUID().slice(0, 12)}`,
      conversationId: input.conversationId,
      itineraryId: input.itineraryId,
      role: input.role,
      content: input.content,
      ...(input.intent ? { intent: input.intent } : {}),
      ...(input.context ? { context: input.context } : {}),
      ...(input.proposalId ? { proposalId: input.proposalId } : {}),
      suggestedInstructions: input.suggestedInstructions ?? [],
      ...(input.verificationNote ? { verificationNote: input.verificationNote } : {}),
      ...(input.isVerifiedFactual !== undefined
        ? { isVerifiedFactual: input.isVerifiedFactual }
        : {}),
      status: input.status ?? "completed",
      ...(input.retryable !== undefined ? { retryable: input.retryable } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      createdAt: now,
    };
    list.push(msg);
    this.assistantMessages.set(key, list);

    const convs = this.assistantConversations.get(key) ?? [];
    const conv = convs.find((c) => c.conversationId === input.conversationId);
    if (conv) {
      conv.messageCount += 1;
      conv.lastMessageAt = now;
      conv.updatedAt = now;
    }

    return { ...msg };
  }

  async updateAssistantMessage(
    userId: string,
    conversationId: string,
    messageId: string,
    patch: {
      content?: string;
      status?: "completed" | "failed";
      retryable?: boolean;
      proposalId?: string;
      intent?: AssistantIntentType;
    }
  ) {
    for (const [key, list] of this.assistantMessages.entries()) {
      if (!key.startsWith(`${userId}:`)) continue;
      const target = list.find(
        (m) => m.conversationId === conversationId && m.messageId === messageId
      );
      if (target) {
        Object.assign(target, patch);
        return { ...target };
      }
    }
    return null;
  }

  async createModificationProposal(input: {
    userId: string;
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
    candidateItinerary: GeneratedItinerary | null;
    candidateTripRequest: TripPlanningRequest | null;
  }) {
    const key = this.stateKey(input.userId, input.itineraryId);
    const list = this.assistantProposals.get(key) ?? [];
    const now = new Date().toISOString();
    const record: StoredModificationProposal = {
      dto: {
        proposalId: `prop-${crypto.randomUUID().slice(0, 12)}`,
        itineraryId: input.itineraryId,
        conversationId: input.conversationId,
        originalItineraryVersion: input.originalItineraryVersion,
        userInstruction: input.userInstruction,
        intent: input.intent,
        summary: input.summary,
        affectedDays: input.affectedDays,
        operations: input.operations,
        reasons: input.reasons,
        addedActivities: input.addedActivities,
        removedActivities: input.removedActivities,
        modifiedActivities: input.modifiedActivities,
        budgetImpact: input.budgetImpact,
        routeImpact: input.routeImpact,
        durationImpact: input.durationImpact,
        warnings: input.warnings,
        limitations: input.limitations,
        conflictsWithCompletedActivities: input.conflictsWithCompletedActivities,
        requiresExplicitConfirmation: input.requiresExplicitConfirmation,
        clarificationQuestions: input.clarificationQuestions,
        status: input.status,
        validationStatus: input.validationStatus,
        createdAt: now,
        updatedAt: now,
      },
      candidateItinerary: input.candidateItinerary,
      candidateTripRequest: input.candidateTripRequest,
    };
    list.push(record);
    this.assistantProposals.set(key, list);
    return {
      dto: { ...record.dto },
      candidateItinerary: record.candidateItinerary,
      candidateTripRequest: record.candidateTripRequest,
    };
  }

  async getModificationProposal(
    userId: string,
    itineraryId: string,
    proposalId: string
  ) {
    const list = this.assistantProposals.get(this.stateKey(userId, itineraryId)) ?? [];
    const hit = list.find((p) => p.dto.proposalId === proposalId);
    return hit
      ? {
          dto: { ...hit.dto },
          candidateItinerary: hit.candidateItinerary,
          candidateTripRequest: hit.candidateTripRequest,
        }
      : null;
  }

  async listProposalsForItinerary(userId: string, itineraryId: string) {
    const list = this.assistantProposals.get(this.stateKey(userId, itineraryId)) ?? [];
    return list
      .slice()
      .sort((a, b) => b.dto.createdAt.localeCompare(a.dto.createdAt))
      .map((p) => ({ ...p.dto }));
  }

  async transitionProposalStatus(input: {
    userId: string;
    itineraryId: string;
    proposalId: string;
    expectedCurrentStatus: ProposalApprovalStatus;
    nextStatus: ProposalApprovalStatus;
    rejectionReason?: string;
    appliedVersionId?: string;
    appliedItineraryVersion?: number;
  }) {
    const list =
      this.assistantProposals.get(
        this.stateKey(input.userId, input.itineraryId)
      ) ?? [];
    const hit = list.find((p) => p.dto.proposalId === input.proposalId);
    if (!hit) return { proposal: null, alreadyResolved: false };
    if (hit.dto.status !== input.expectedCurrentStatus) {
      return { proposal: null, alreadyResolved: true };
    }
    hit.dto.status = input.nextStatus;
    if (input.rejectionReason !== undefined) {
      hit.dto.rejectionReason = input.rejectionReason;
    }
    if (input.appliedVersionId !== undefined) {
      hit.dto.appliedVersionId = input.appliedVersionId;
    }
    if (input.appliedItineraryVersion !== undefined) {
      hit.dto.appliedItineraryVersion = input.appliedItineraryVersion;
    }
    hit.dto.updatedAt = new Date().toISOString();
    return {
      proposal: {
        dto: { ...hit.dto },
        candidateItinerary: hit.candidateItinerary,
        candidateTripRequest: hit.candidateTripRequest,
      },
      alreadyResolved: false,
    };
  }

  async getOrInitItineraryVersions(
    userId: string,
    record: StoredItineraryRecord
  ) {
    const key = this.stateKey(userId, record.id);
    let list = this.itineraryVersions.get(key);
    if (!list || list.length === 0) {
      const now = new Date().toISOString();
      const origSnap = record.originalItinerary ?? record.itinerary;
      list = [
        {
          dto: {
            versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
            itineraryId: record.id,
            versionNumber: 1,
            parentVersionNumber: null,
            modificationInstruction: "Initial AI Itinerary Generation",
            modificationSummary: origSnap.title,
            isOriginal: true,
            isCurrent: (record.itineraryVersion ?? 1) === 1,
            proposalId: null,
            createdByUserId: userId,
            createdAt: now,
          },
          itinerarySnapshot: JSON.parse(JSON.stringify(origSnap)),
          tripRequestSnapshot: JSON.parse(JSON.stringify(record.tripRequest)),
        },
      ];
      if ((record.itineraryVersion ?? 1) > 1) {
        list.push({
          dto: {
            versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
            itineraryId: record.id,
            versionNumber: record.itineraryVersion,
            parentVersionNumber: 1,
            modificationInstruction: "Prior Itinerary Update",
            modificationSummary: record.itinerary.title,
            isOriginal: false,
            isCurrent: true,
            proposalId: null,
            createdByUserId: userId,
            createdAt: now,
          },
          itinerarySnapshot: JSON.parse(JSON.stringify(record.itinerary)),
          tripRequestSnapshot: JSON.parse(JSON.stringify(record.tripRequest)),
        });
      }
      this.itineraryVersions.set(key, list);
    }
    return list.map((v) => ({ ...v, dto: { ...v.dto } }));
  }

  async getItineraryVersion(
    userId: string,
    itineraryId: string,
    versionId: string
  ) {
    const list =
      this.itineraryVersions.get(this.stateKey(userId, itineraryId)) ?? [];
    const hit = list.find((v) => v.dto.versionId === versionId);
    return hit ? { ...hit, dto: { ...hit.dto } } : null;
  }

  async commitNewItineraryVersion(input: {
    userId: string;
    itineraryId: string;
    expectedItineraryVersion: number;
    parentVersionNumber: number;
    modificationInstruction: string;
    modificationSummary: string;
    proposalId: string | null;
    nextItinerary: GeneratedItinerary;
    nextTripRequest: TripPlanningRequest;
  }) {
    const currentRec = await this.getItineraryById(input.itineraryId);
    if (!currentRec || currentRec.userId !== input.userId) {
      return { updated: null, version: null, conflict: false };
    }
    await this.getOrInitItineraryVersions(input.userId, currentRec);

    const { updated, conflict } = await this.applyItineraryRouteUpdate({
      id: input.itineraryId,
      userId: input.userId,
      expectedVersion: input.expectedItineraryVersion,
      nextItinerary: input.nextItinerary,
      nextTripRequest: input.nextTripRequest,
    });

    if (conflict || !updated) {
      return { updated: null, version: null, conflict: Boolean(conflict) };
    }

    const key = this.stateKey(input.userId, input.itineraryId);
    const list = this.itineraryVersions.get(key) ?? [];
    list.forEach((v) => {
      v.dto.isCurrent = false;
    });

    const newVer: StoredItineraryVersion = {
      dto: {
        versionId: `ver-${crypto.randomUUID().slice(0, 12)}`,
        itineraryId: input.itineraryId,
        versionNumber: updated.itineraryVersion,
        parentVersionNumber: input.parentVersionNumber,
        modificationInstruction: input.modificationInstruction,
        modificationSummary: input.modificationSummary,
        isOriginal: false,
        isCurrent: true,
        proposalId: input.proposalId,
        createdByUserId: input.userId,
        createdAt: new Date().toISOString(),
      },
      itinerarySnapshot: JSON.parse(JSON.stringify(updated.itinerary)),
      tripRequestSnapshot: JSON.parse(JSON.stringify(updated.tripRequest)),
    };
    list.push(newVer);
    this.itineraryVersions.set(key, list);

    return {
      updated,
      version: { ...newVer, dto: { ...newVer.dto } },
      conflict: false,
    };
  }

  // ============================================================
  // Component 10: Trip Lifecycle, Duplication & Draft Sync (In-Memory)
  // ============================================================

  async listJobsByUser(userId: string) {
    return Array.from(this.jobs.values())
      .filter(
        (j) =>
          j.userId === userId &&
          (j.status === "queued" ||
            IN_PROGRESS_STATUSES.includes(j.status) ||
            j.status === "failed")
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((j) => ({ ...j }));
  }

  async cancelOrRemoveJob(jobId: string, userId: string) {
    const existing = this.jobs.get(jobId);
    if (!existing || existing.userId !== userId) {
      return { cancelled: false, job: null };
    }
    if (
      existing.status === "queued" ||
      IN_PROGRESS_STATUSES.includes(existing.status)
    ) {
      existing.status = "cancelled";
      existing.stageLabel = "Cancelled by user";
      existing.lockedBy = null;
      existing.leaseExpiresAt = null;
      existing.updatedAt = new Date();
      return { cancelled: true, job: { ...existing } };
    }
    this.jobs.delete(jobId);
    return { cancelled: true, job: null };
  }

  async updateTripLifecycleState(input: {
    userId: string;
    itineraryId: string;
    expectedMetadataVersion?: number;
    patch: {
      lifecycleStatus?: TripLifecycleStatus;
      isArchived?: boolean;
      archivedAt?: string | null;
      startedAt?: string | null;
      completedAt?: string | null;
      cancelledAt?: string | null;
      selectedCurrentDay?: number | null;
      timezone?: string;
      visitedDestinations?: string[];
      dateRevalidationWarnings?: string[];
      duplicatedFromItineraryId?: string | null;
    };
  }) {
    const current = this.getOrCreateMutableState(input.userId, input.itineraryId);
    if (
      input.expectedMetadataVersion !== undefined &&
      (current.metadataVersion ?? 1) !== input.expectedMetadataVersion
    ) {
      return { userState: null, conflict: true };
    }

    const { patch } = input;
    if (patch.lifecycleStatus !== undefined)
      current.lifecycleStatus = patch.lifecycleStatus;
    if (patch.isArchived !== undefined) current.isArchived = patch.isArchived;
    if (patch.archivedAt !== undefined) current.archivedAt = patch.archivedAt;
    if (patch.startedAt !== undefined) current.startedAt = patch.startedAt;
    if (patch.completedAt !== undefined) current.completedAt = patch.completedAt;
    if (patch.cancelledAt !== undefined) current.cancelledAt = patch.cancelledAt;
    if (patch.selectedCurrentDay !== undefined)
      current.selectedCurrentDay = patch.selectedCurrentDay;
    if (patch.timezone !== undefined) current.timezone = patch.timezone;
    if (patch.visitedDestinations !== undefined)
      current.visitedDestinations = [...patch.visitedDestinations];
    if (patch.dateRevalidationWarnings !== undefined)
      current.dateRevalidationWarnings = [...patch.dateRevalidationWarnings];
    if (patch.duplicatedFromItineraryId !== undefined)
      current.duplicatedFromItineraryId = patch.duplicatedFromItineraryId;

    current.metadataVersion = (current.metadataVersion ?? 1) + 1;
    current.updatedAt = new Date().toISOString();
    return {
      userState: await this.getItineraryUserState(input.userId, input.itineraryId),
      conflict: false,
    };
  }

  async createDuplicatedItinerary(input: {
    userId: string;
    requestHash: string;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    providerModel: string;
    initialUserState: Partial<ItineraryUserState>;
  }) {
    const saved = await this.saveItinerary({
      userId: input.userId,
      requestHash: input.requestHash,
      tripRequest: input.tripRequest,
      itinerary: input.itinerary,
      providerModel: input.providerModel,
    });

    const state: ItineraryUserState = {
      ...createDefaultUserState(),
      customTitle: input.initialUserState.customTitle ?? null,
      timezone: input.initialUserState.timezone || "Asia/Kolkata",
      dateRevalidationWarnings:
        input.initialUserState.dateRevalidationWarnings ?? [],
      duplicatedFromItineraryId:
        input.initialUserState.duplicatedFromItineraryId ?? null,
      activityNotes: { ...(input.initialUserState.activityNotes ?? {}) },
    };
    this.userStates.set(this.stateKey(input.userId, saved.id), state);
    await this.getOrInitItineraryVersions(input.userId, saved);

    return {
      record: saved,
      userState: await this.getItineraryUserState(input.userId, saved.id),
    };
  }

  async getTripFinanceStatesByItineraryIds(
    userId: string,
    records: StoredItineraryRecord[]
  ) {
    const map = new Map<
      string,
      {
        budget: TripBudgetDTO;
        categories: ExpenseCategoryDTO[];
        participants: TripParticipantDTO[];
        expenses: TripExpenseDTO[];
        settlements: ExpenseSettlementDTO[];
      }
    >();
    for (const rec of records) {
      const key = this.stateKey(userId, rec.id);
      const budget = this.tripBudgets.get(key);
      if (!budget) continue;
      map.set(rec.id, {
        budget: { ...budget },
        categories: [...(this.tripCategories.get(key) ?? [])],
        participants: [...(this.tripParticipants.get(key) ?? [])],
        expenses: [...(this.tripExpenses.get(key) ?? [])],
        settlements: [...(this.tripSettlements.get(key) ?? [])],
      });
    }
    return map;
  }

  async listSyncedDrafts(userId: string) {
    return Array.from(this.syncedDrafts.values())
      .filter((d) => d.accountId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((d) => ({ ...d }));
  }

  async upsertSyncedDraft(input: {
    userId: string;
    draftId: string;
    title?: string;
    currentStep: number;
    state: Record<string, unknown>;
  }) {
    const key = `${input.userId}:${input.draftId}`;
    const prev = this.syncedDrafts.get(key);
    const dto: SyncedTripDraftDTO = {
      id: input.draftId,
      accountId: input.userId,
      ...(input.title !== undefined
        ? { title: input.title }
        : prev?.title
          ? { title: prev.title }
          : {}),
      currentStep: input.currentStep,
      state: input.state,
      updatedAt: new Date().toISOString(),
    };
    this.syncedDrafts.set(key, dto);
    return { ...dto };
  }

  async renameSyncedDraft(userId: string, draftId: string, title: string) {
    const key = `${userId}:${draftId}`;
    const existing = this.syncedDrafts.get(key);
    if (!existing) return null;
    existing.title = title;
    existing.updatedAt = new Date().toISOString();
    return { ...existing };
  }

  async deleteSyncedDraft(userId: string, draftId: string) {
    return this.syncedDrafts.delete(`${userId}:${draftId}`);
  }

  async createTripShareAndSnapshot(input: {
    shareId: string;
    snapshotId: string;
    tripId: string;
    ownerId: string;
    itineraryVersion: number;
    selectedSections: ShareSectionKey[];
    tokenHash: string;
    tokenHint: string;
    expiresAt: Date | null;
    snapshot: PublicSharedItineraryPayload;
  }): Promise<StoredTripShareRecord> {
    const now = new Date();
    const snapRecord: StoredPublicSnapshotRecord = {
      snapshotId: input.snapshotId,
      shareId: input.shareId,
      tripId: input.tripId,
      ownerId: input.ownerId,
      itineraryVersion: input.itineraryVersion,
      selectedSections: [...input.selectedSections],
      snapshot: structuredClone(input.snapshot),
      createdAt: now,
    };
    const shareRecord: StoredTripShareRecord = {
      shareId: input.shareId,
      tripId: input.tripId,
      ownerId: input.ownerId,
      itineraryVersion: input.itineraryVersion,
      selectedSections: [...input.selectedSections],
      snapshotId: input.snapshotId,
      tokenHash: input.tokenHash,
      tokenHint: input.tokenHint,
      status: "active",
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: now,
    };
    this.publicSnapshots.set(input.snapshotId, snapRecord);
    this.tripShares.set(input.shareId, shareRecord);
    return { ...shareRecord, selectedSections: [...shareRecord.selectedSections] };
  }

  async listTripSharesByTrip(
    ownerId: string,
    tripId: string
  ): Promise<StoredTripShareRecord[]> {
    return Array.from(this.tripShares.values())
      .filter((s) => s.ownerId === ownerId && s.tripId === tripId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((s) => ({ ...s, selectedSections: [...s.selectedSections] }));
  }

  async revokeTripShare(
    ownerId: string,
    tripId: string,
    shareId: string
  ): Promise<StoredTripShareRecord | null> {
    const existing = this.tripShares.get(shareId);
    if (!existing || existing.ownerId !== ownerId || existing.tripId !== tripId) {
      return null;
    }
    existing.status = "revoked";
    existing.revokedAt = new Date();
    return { ...existing, selectedSections: [...existing.selectedSections] };
  }

  async getShareAndSnapshotByTokenHash(tokenHash: string) {
    for (const share of this.tripShares.values()) {
      if (share.tokenHash === tokenHash) {
        const snapshot = this.publicSnapshots.get(share.snapshotId);
        if (!snapshot) return null;
        return {
          share: { ...share, selectedSections: [...share.selectedSections] },
          snapshot: {
            ...snapshot,
            selectedSections: [...snapshot.selectedSections],
            snapshot: structuredClone(snapshot.snapshot),
          },
        };
      }
    }
    return null;
  }

  async getProcessedSyncOperation(
    userId: string,
    operationId: string
  ): Promise<SyncOperationResultDTO | null> {
    const existing = this.processedSyncOps.get(`${userId}:${operationId}`);
    return existing ? structuredClone(existing) : null;
  }

  async saveProcessedSyncOperation(input: {
    userId: string;
    operationId: string;
    tripId: string;
    operationType: SyncOperationType;
    clientTimestamp: string;
    result: SyncOperationResultDTO;
  }): Promise<void> {
    const key = `${input.userId}:${input.operationId}`;
    if (!this.processedSyncOps.has(key)) {
      this.processedSyncOps.set(key, structuredClone(input.result));
    }
  }

  async getWeatherCache<T>(cacheKey: string): Promise<T | null> {
    const entry = this.weatherCache.get(cacheKey);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.weatherCache.delete(cacheKey);
      return null;
    }
    return structuredClone(entry.payload) as T;
  }

  async setWeatherCache(input: {
    cacheKey: string;
    kind: "forecast" | "climate";
    provider: string;
    payload: unknown;
    ttlMs: number;
  }): Promise<void> {
    this.weatherCache.set(input.cacheKey, {
      payload: structuredClone(input.payload),
      expiresAt: Date.now() + input.ttlMs,
    });
  }

  async getTripWeatherSnapshot(userId: string, itineraryId: string) {
    const hit = this.tripWeatherSnapshots.get(this.stateKey(userId, itineraryId));
    if (!hit) return null;
    return {
      snapshot: structuredClone(hit.snapshot),
      lastRefreshedAt: new Date(hit.lastRefreshedAt),
      nextRefreshDueAt: new Date(hit.nextRefreshDueAt),
      expiresAt: new Date(hit.expiresAt),
    };
  }

  async saveTripWeatherSnapshot(input: {
    userId: string;
    itineraryId: string;
    itineraryVersion: number;
    snapshot: TripWeatherSnapshotDTO;
    nextRefreshDueAt: Date;
    expiresAt: Date;
  }): Promise<void> {
    this.tripWeatherSnapshots.set(
      this.stateKey(input.userId, input.itineraryId),
      {
        snapshot: structuredClone(input.snapshot),
        lastRefreshedAt: new Date(),
        nextRefreshDueAt: input.nextRefreshDueAt,
        expiresAt: input.expiresAt,
      }
    );
  }

  async getDailyWeatherRefreshCount(
    userId: string,
    dateKey: string
  ): Promise<number> {
    return this.weatherRefreshLog.filter(
      (x) => x.userId === userId && x.dateKey === dateKey
    ).length;
  }

  async recordWeatherRefreshUsage(
    userId: string,
    dateKey: string,
    provider: string,
    callsUsed: number
  ): Promise<void> {
    this.weatherRefreshLog.push({ userId, dateKey, provider, callsUsed });
  }

  async listAllItinerariesForWeatherMonitoring(): Promise<
    StoredItineraryRecord[]
  > {
    return Array.from(this.itineraries.values())
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, 200)
      .map((r) => ({ ...r }));
  }

  async acquireWeatherMonitorLock(
    lockId: string,
    workerId: string,
    leaseDurationMs: number
  ): Promise<boolean> {
    const now = Date.now();
    const existing = this.weatherMonitorLocks.get(lockId);
    if (existing && existing.leaseExpiresAt > now && existing.lockedBy !== workerId) {
      return false;
    }
    this.weatherMonitorLocks.set(lockId, {
      lockedBy: workerId,
      leaseExpiresAt: now + leaseDurationMs,
    });
    return true;
  }

  async releaseWeatherMonitorLock(
    lockId: string,
    workerId: string
  ): Promise<void> {
    const existing = this.weatherMonitorLocks.get(lockId);
    if (existing && existing.lockedBy === workerId) {
      this.weatherMonitorLocks.delete(lockId);
    }
  }

  async upsertWeatherAlert(input: {
    userId: string;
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
    reminderCooldownMs?: number;
  }): Promise<{ alert: TravelWeatherAlertDTO; shouldNotify: boolean }> {
    const now = new Date();
    const key = `${input.userId}:${input.dedupKey}`;
    const existing = this.weatherAlerts.get(key);
    if (existing) {
      const cooldown = input.reminderCooldownMs ?? 12 * 60 * 60 * 1000;
      const elapsed = now.getTime() - Date.parse(existing.lastNotifiedAt);
      const unchanged =
        existing.title === input.title &&
        existing.message === input.message &&
        existing.severity === input.severity;

      if (unchanged && elapsed < cooldown) {
        return { alert: structuredClone(existing), shouldNotify: false };
      }

      const updated: TravelWeatherAlertDTO = {
        ...existing,
        title: input.title,
        message: input.message,
        severity: input.severity,
        preparationGuidance: [...input.preparationGuidance],
        isRead: false,
        resolvedAt: null,
        lastNotifiedAt: now.toISOString(),
      };
      this.weatherAlerts.set(key, updated);
      return {
        alert: structuredClone(updated),
        shouldNotify: !unchanged || elapsed >= cooldown,
      };
    }

    const created: TravelWeatherAlertDTO = {
      alertId: `wal-${crypto.randomUUID().slice(0, 12)}`,
      tripId: input.tripId,
      dedupKey: input.dedupKey,
      alertType: input.alertType,
      sourceKind: input.sourceKind,
      sourceLabel: input.sourceLabel,
      severity: input.severity,
      affectedDestination: input.affectedDestination,
      affectedDate: input.affectedDate,
      dayNumber: input.dayNumber,
      title: input.title,
      message: input.message,
      preparationGuidance: [...input.preparationGuidance],
      isRead: false,
      resolvedAt: null,
      createdAt: now.toISOString(),
      lastNotifiedAt: now.toISOString(),
    };
    this.weatherAlerts.set(key, created);
    return { alert: structuredClone(created), shouldNotify: true };
  }

  async listWeatherAlertsByUser(
    userId: string,
    options?: { tripId?: string; unreadOnly?: boolean; limit?: number }
  ): Promise<TravelWeatherAlertDTO[]> {
    const prefix = `${userId}:`;
    const list: TravelWeatherAlertDTO[] = [];
    for (const [key, alert] of this.weatherAlerts.entries()) {
      if (!key.startsWith(prefix)) continue;
      if (options?.tripId && alert.tripId !== options.tripId) continue;
      if (options?.unreadOnly && alert.isRead) continue;
      list.push(structuredClone(alert));
    }
    return list
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.min(100, options?.limit ?? 50));
  }

  async markWeatherAlertRead(
    userId: string,
    alertId: string
  ): Promise<TravelWeatherAlertDTO | null> {
    const prefix = `${userId}:`;
    for (const [key, alert] of this.weatherAlerts.entries()) {
      if (key.startsWith(prefix) && alert.alertId === alertId) {
        alert.isRead = true;
        return structuredClone(alert);
      }
    }
    return null;
  }

  async markAllWeatherAlertsRead(
    userId: string,
    tripId?: string
  ): Promise<number> {
    const prefix = `${userId}:`;
    let count = 0;
    for (const [key, alert] of this.weatherAlerts.entries()) {
      if (!key.startsWith(prefix)) continue;
      if (tripId && alert.tripId !== tripId) continue;
      if (!alert.isRead) {
        alert.isRead = true;
        count += 1;
      }
    }
    return count;
  }

  async getNotificationPreferences(
    userId: string
  ): Promise<NotificationPreferenceDTO> {
    return (
      this.notificationPreferences.get(userId) ??
      createDefaultNotificationPreference(userId)
    );
  }

  async updateNotificationPreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferenceDTO, "userId" | "updatedAt">>
  ): Promise<NotificationPreferenceDTO> {
    const base = await this.getNotificationPreferences(userId);
    const updated: NotificationPreferenceDTO = {
      ...base,
      ...patch,
      userId,
      updatedAt: new Date().toISOString(),
    };
    this.notificationPreferences.set(userId, updated);
    return { ...updated };
  }

  async upsertDevicePushToken(input: {
    userId: string;
    token: string;
    platform: "android" | "ios" | "web";
    deviceLabel?: string;
  }): Promise<DevicePushTokenDTO> {
    const nowIso = new Date().toISOString();
    const record = {
      userId: input.userId,
      token: input.token,
      platform: input.platform,
      ...(input.deviceLabel ? { deviceLabel: input.deviceLabel } : {}),
      isValid: true,
      updatedAt: nowIso,
    };
    this.devicePushTokens.set(`${input.userId}:${input.token}`, record);
    return {
      token: record.token,
      platform: record.platform,
      ...(record.deviceLabel ? { deviceLabel: record.deviceLabel } : {}),
      updatedAt: record.updatedAt,
    };
  }

  async removeDevicePushToken(userId: string, token: string): Promise<boolean> {
    return this.devicePushTokens.delete(`${userId}:${token}`);
  }

  async listValidDevicePushTokens(
    userId: string
  ): Promise<DevicePushTokenDTO[]> {
    const out: DevicePushTokenDTO[] = [];
    for (const rec of this.devicePushTokens.values()) {
      if (rec.userId === userId && rec.isValid) {
        out.push({
          token: rec.token,
          platform: rec.platform,
          ...(rec.deviceLabel ? { deviceLabel: rec.deviceLabel } : {}),
          updatedAt: rec.updatedAt,
        });
      }
    }
    return out;
  }

  async invalidateDevicePushToken(token: string): Promise<void> {
    for (const rec of this.devicePushTokens.values()) {
      if (rec.token === token) {
        rec.isValid = false;
      }
    }
  }

  private stripProfileSecrets(
    stored: UserProfileDTO & {
      emailVerificationHash?: string | null;
      emailVerificationExpiresAt?: Date | null;
      avatarMimeType?: string | null;
      passwordHash?: string | null;
      passwordResetCodeHash?: string | null;
      passwordResetExpiresAt?: Date | null;
    }
  ): UserProfileDTO {
    const {
      emailVerificationHash: _h,
      emailVerificationExpiresAt: _e,
      avatarMimeType: _m,
      passwordHash: _ph,
      passwordResetCodeHash: _prh,
      passwordResetExpiresAt: _pre,
      ...dto
    } = stored;
    return structuredClone(dto);
  }

  async findAccountAuthByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    for (const stored of this.userProfiles.values()) {
      if (stored.email.trim().toLowerCase() === normalized) {
        return {
          userId: stored.userId,
          email: stored.email,
          displayName: stored.displayName,
          authMethod: stored.authMethod,
          hasPassword: Boolean(stored.hasPassword),
          passwordHash: stored.passwordHash ?? null,
          isDeleted: await this.isAccountDeleted(stored.userId),
        };
      }
    }
    return null;
  }

  async registerPasswordAccount(input: {
    userId: string;
    email: string;
    displayName: string;
    passwordHash: string;
  }): Promise<{ conflict: boolean; profile?: UserProfileDTO }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (await this.isAccountDeleted(input.userId)) {
      return { conflict: true };
    }
    const existingById = this.userProfiles.get(input.userId);
    if (existingById?.hasPassword) {
      return { conflict: true };
    }
    for (const p of this.userProfiles.values()) {
      if (p.email.trim().toLowerCase() === normalizedEmail && p.hasPassword) {
        return { conflict: true };
      }
    }
    const base =
      existingById ??
      createDefaultUserProfile(input.userId, {
        email: normalizedEmail,
        displayName: input.displayName,
        authMethod: "password",
      });
    const nextStored = {
      ...base,
      displayName: input.displayName,
      email: normalizedEmail,
      authMethod: "password" as const,
      hasPassword: true,
      passwordHash: input.passwordHash,
      passwordResetCodeHash: null,
      passwordResetExpiresAt: null,
      updatedAt: new Date().toISOString(),
    };
    this.userProfiles.set(input.userId, nextStored);
    return { conflict: false, profile: this.stripProfileSecrets(nextStored) };
  }

  async updateAccountPassword(
    userId: string,
    passwordHash: string
  ): Promise<boolean> {
    if (await this.isAccountDeleted(userId)) {
      return false;
    }
    const existing = this.userProfiles.get(userId);
    if (!existing) return false;
    existing.authMethod = "password";
    existing.hasPassword = true;
    existing.passwordHash = passwordHash;
    existing.passwordResetCodeHash = null;
    existing.passwordResetExpiresAt = null;
    existing.updatedAt = new Date().toISOString();
    return true;
  }

  async initiatePasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ userId: string; email: string } | null> {
    const normalizedEmail = email.trim().toLowerCase();
    for (const stored of this.userProfiles.values()) {
      if (
        stored.email.trim().toLowerCase() === normalizedEmail &&
        stored.hasPassword &&
        !(await this.isAccountDeleted(stored.userId))
      ) {
        stored.passwordResetCodeHash = resetCodeHash;
        stored.passwordResetExpiresAt = expiresAt;
        return { userId: stored.userId, email: stored.email };
      }
    }
    return null;
  }

  async confirmPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ userId: string } | null> {
    const normalizedEmail = email.trim().toLowerCase();
    for (const stored of this.userProfiles.values()) {
      if (
        stored.email.trim().toLowerCase() === normalizedEmail &&
        stored.hasPassword
      ) {
        if (
          !stored.passwordResetCodeHash ||
          !stored.passwordResetExpiresAt ||
          stored.passwordResetExpiresAt.getTime() <= Date.now()
        ) {
          return null;
        }
        const a = Buffer.from(stored.passwordResetCodeHash);
        const b = Buffer.from(resetCodeHash);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return null;
        }
        stored.passwordHash = nextPasswordHash;
        stored.passwordResetCodeHash = null;
        stored.passwordResetExpiresAt = null;
        stored.updatedAt = new Date().toISOString();
        await this.revokeAllUserSessions(stored.userId);
        return { userId: stored.userId };
      }
    }
    return null;
  }

  async getUserProfile(
    userId: string,
    seed?: { email?: string; displayName?: string; authMethod?: UserAuthMethod }
  ): Promise<UserProfileDTO> {
    const existing = this.userProfiles.get(userId);
    if (existing) {
      return this.stripProfileSecrets(existing);
    }
    const created = createDefaultUserProfile(userId, seed);
    this.userProfiles.set(userId, structuredClone(created));
    return this.stripProfileSecrets(created);
  }

  async updateUserProfile(
    userId: string,
    patch: {
      displayName?: string;
      phoneNumber?: string | null;
      defaultDepartureCity?: string | null;
    }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const existing = this.userProfiles.get(userId)!;
    if (patch.displayName !== undefined) existing.displayName = patch.displayName;
    if (patch.phoneNumber !== undefined) existing.phoneNumber = patch.phoneNumber;
    if (patch.defaultDepartureCity !== undefined) {
      existing.defaultDepartureCity = patch.defaultDepartureCity;
    }
    existing.updatedAt = new Date().toISOString();
    return this.stripProfileSecrets(existing);
  }

  async saveUserAvatar(
    userId: string,
    input: { mediaId: string; mimeType: string; dataUri: string }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const existing = this.userProfiles.get(userId)!;
    existing.avatarMediaId = input.mediaId;
    existing.avatarMimeType = input.mimeType;
    existing.avatarUrl = input.dataUri;
    existing.updatedAt = new Date().toISOString();
    return this.stripProfileSecrets(existing);
  }

  async removeUserAvatar(userId: string): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const existing = this.userProfiles.get(userId)!;
    existing.avatarMediaId = null;
    existing.avatarMimeType = null;
    existing.avatarUrl = null;
    existing.updatedAt = new Date().toISOString();
    return this.stripProfileSecrets(existing);
  }

  async initiateEmailChange(
    userId: string,
    input: {
      newEmail: string;
      verificationCodeHash: string;
      expiresAt: Date;
    }
  ): Promise<UserProfileDTO> {
    await this.getUserProfile(userId);
    const existing = this.userProfiles.get(userId)!;
    existing.pendingEmail = input.newEmail;
    existing.emailVerificationHash = input.verificationCodeHash;
    existing.emailVerificationExpiresAt = input.expiresAt;
    existing.updatedAt = new Date().toISOString();
    return this.stripProfileSecrets(existing);
  }

  async confirmEmailChange(
    userId: string,
    verificationCodeHash: string
  ): Promise<UserProfileDTO | null> {
    const existing = this.userProfiles.get(userId);
    if (
      !existing ||
      !existing.pendingEmail ||
      !existing.emailVerificationHash ||
      !existing.emailVerificationExpiresAt ||
      existing.emailVerificationExpiresAt.getTime() <= Date.now()
    ) {
      return null;
    }
    const a = Buffer.from(existing.emailVerificationHash);
    const b = Buffer.from(verificationCodeHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    existing.email = existing.pendingEmail;
    existing.pendingEmail = null;
    existing.emailVerificationHash = null;
    existing.emailVerificationExpiresAt = null;
    existing.emailVerified = true;
    existing.updatedAt = new Date().toISOString();
    return this.stripProfileSecrets(existing);
  }

  async getUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO> {
    const existing = this.travelPreferences.get(userId);
    return existing
      ? structuredClone(existing)
      : createDefaultTravelPreferences(userId);
  }

  async updateUserTravelPreferences(
    userId: string,
    patch: Partial<
      Omit<UserTravelPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<UserTravelPreferencesDTO> {
    const base = await this.getUserTravelPreferences(userId);
    const updated: UserTravelPreferencesDTO = {
      ...base,
      ...patch,
      userId,
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    this.travelPreferences.set(userId, structuredClone(updated));
    return structuredClone(updated);
  }

  async resetUserTravelPreferences(userId: string): Promise<UserTravelPreferencesDTO> {
    this.travelPreferences.delete(userId);
    return createDefaultTravelPreferences(userId);
  }

  async getApplicationPreferences(userId: string): Promise<ApplicationPreferencesDTO> {
    const existing = this.applicationPreferences.get(userId);
    return existing
      ? structuredClone(existing)
      : createDefaultApplicationPreferences(userId);
  }

  async updateApplicationPreferences(
    userId: string,
    patch: Partial<
      Omit<ApplicationPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >
  ): Promise<ApplicationPreferencesDTO> {
    const base = await this.getApplicationPreferences(userId);
    const updated: ApplicationPreferencesDTO = {
      ...base,
      ...patch,
      userId,
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    this.applicationPreferences.set(userId, structuredClone(updated));
    return structuredClone(updated);
  }

  async getPrivacyPreferences(userId: string): Promise<PrivacyPreferencesDTO> {
    const existing = this.privacyPreferences.get(userId);
    return existing
      ? structuredClone(existing)
      : createDefaultPrivacyPreferences(userId);
  }

  async updatePrivacyPreferences(
    userId: string,
    patch: Partial<
      Omit<
        PrivacyPreferencesDTO,
        "userId" | "schemaVersion" | "analyticsConsentUpdatedAt" | "updatedAt"
      >
    >
  ): Promise<PrivacyPreferencesDTO> {
    const base = await this.getPrivacyPreferences(userId);
    const nowIso = new Date().toISOString();
    const updated: PrivacyPreferencesDTO = {
      ...base,
      ...patch,
      analyticsConsentUpdatedAt:
        patch.analyticsOptIn !== undefined
          ? nowIso
          : base.analyticsConsentUpdatedAt,
      userId,
      schemaVersion: 1,
      updatedAt: nowIso,
    };
    this.privacyPreferences.set(userId, structuredClone(updated));
    return structuredClone(updated);
  }

  async createUserSession(input: {
    sessionId: string;
    userId: string;
    deviceLabel: string;
    platform: string;
    authMethod: UserAuthMethod;
    expiresAt: Date;
  }): Promise<UserSessionDTO> {
    const nowIso = new Date().toISOString();
    const stored = {
      sessionId: input.sessionId,
      userId: input.userId,
      deviceLabel: input.deviceLabel,
      platform: input.platform,
      authMethod: input.authMethod,
      createdAt: nowIso,
      lastActiveAt: nowIso,
      expiresAt: input.expiresAt.toISOString(),
      isCurrent: true,
      isRevoked: false,
      revokedAt: null,
    };
    this.userSessions.set(input.sessionId, stored);
    const { userId: _u, revokedAt: _r, ...dto } = stored;
    return { ...dto };
  }

  async isUserSessionActive(userId: string, sessionId: string): Promise<boolean> {
    const s = this.userSessions.get(sessionId);
    if (!s || s.userId !== userId || s.revokedAt) return false;
    return Date.parse(s.expiresAt) > Date.now();
  }

  async listUserSessions(
    userId: string,
    currentSessionId?: string
  ): Promise<UserSessionDTO[]> {
    const now = Date.now();
    return Array.from(this.userSessions.values())
      .filter(
        (s) =>
          s.userId === userId &&
          !s.revokedAt &&
          Date.parse(s.expiresAt) > now
      )
      .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt))
      .map(({ userId: _u, revokedAt: _r, ...dto }) => ({
        ...dto,
        isCurrent: Boolean(currentSessionId && dto.sessionId === currentSessionId),
      }));
  }

  async revokeUserSession(userId: string, sessionId: string): Promise<boolean> {
    const s = this.userSessions.get(sessionId);
    if (!s || s.userId !== userId || s.revokedAt) return false;
    s.revokedAt = new Date();
    s.isRevoked = true;
    return true;
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    let count = 0;
    const now = new Date();
    for (const s of this.userSessions.values()) {
      if (s.userId === userId && !s.revokedAt) {
        s.revokedAt = now;
        s.isRevoked = true;
        count += 1;
      }
    }
    return count;
  }

  async listAllUserShares(userId: string): Promise<PublicLinkOverviewItemDTO[]> {
    const now = new Date();
    const out: PublicLinkOverviewItemDTO[] = [];
    for (const share of this.tripShares.values()) {
      if (share.ownerId !== userId) continue;
      const trip = this.itineraries.get(share.tripId);
      out.push({
        shareId: share.shareId,
        tripId: share.tripId,
        tripTitle: trip?.itinerary.title ?? "Trip Itinerary",
        tokenHint: share.tokenHint,
        selectedSections: [...share.selectedSections],
        status: computeEffectiveShareStatus(share, now),
        expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
        createdAt: share.createdAt.toISOString(),
        accessCount: 0,
      });
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createSupportTicket(input: {
    userId: string;
    category: SupportTicketCategory;
    subject: string;
    description: string;
    attachmentName?: string | null;
    attachmentMimeType?: string | null;
    attachmentDataUri?: string | null;
    diagnosticsIncluded: boolean;
    diagnosticsSummary?: Record<string, string> | null;
  }): Promise<SupportTicketDTO> {
    const nowIso = new Date().toISOString();
    const ticket: SupportTicketDTO = {
      ticketId: `tkt-${crypto.randomUUID().slice(0, 12)}`,
      userId: input.userId,
      category: input.category,
      subject: input.subject,
      description: input.description,
      attachmentName: input.attachmentName ?? null,
      attachmentMimeType: input.attachmentMimeType ?? null,
      diagnosticsIncluded: input.diagnosticsIncluded,
      diagnosticsSummary: input.diagnosticsSummary ?? null,
      status: "submitted",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const list = this.supportTickets.get(input.userId) ?? [];
    list.unshift(ticket);
    this.supportTickets.set(input.userId, list);
    return structuredClone(ticket);
  }

  async listSupportTickets(userId: string): Promise<SupportTicketDTO[]> {
    return structuredClone(this.supportTickets.get(userId) ?? []);
  }

  async createDataExportRequest(input: {
    userId: string;
    exportId: string;
    tokenHash: string;
    payloadJson: string;
    payloadSizeBytes: number;
    expiresAt: Date;
  }): Promise<DataExportRequestDTO> {
    const meta: DataExportRequestDTO = {
      exportId: input.exportId,
      status: "ready",
      format: "json",
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresAt.toISOString(),
      payloadSizeBytes: input.payloadSizeBytes,
    };
    this.dataExports.set(input.exportId, {
      exportMeta: meta,
      userId: input.userId,
      tokenHash: input.tokenHash,
      payloadJson: input.payloadJson,
    });
    return structuredClone(meta);
  }

  async getDataExportPayloadById(
    userId: string,
    exportId: string,
    tokenHash: string
  ): Promise<{ exportMeta: DataExportRequestDTO; payloadJson: string } | null> {
    const entry = this.dataExports.get(exportId);
    if (!entry || entry.userId !== userId) return null;
    if (Date.parse(entry.exportMeta.expiresAt) <= Date.now()) return null;
    const a = Buffer.from(entry.tokenHash);
    const b = Buffer.from(tokenHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return {
      exportMeta: structuredClone(entry.exportMeta),
      payloadJson: entry.payloadJson,
    };
  }

  async isAccountDeleted(userId: string): Promise<boolean> {
    const userIdHash = crypto.createHash("sha256").update(userId).digest("hex");
    return this.deletedAccountHashes.has(userIdHash);
  }

  async deleteEntireAccountCascade(input: {
    userId: string;
    retentionNotice: string;
  }): Promise<AccountDeletionResultDTO> {
    const { userId, retentionNotice } = input;
    const requestedAt = new Date();
    const userIdHash = crypto.createHash("sha256").update(userId).digest("hex");
    this.deletedAccountHashes.add(userIdHash);

    let jobsCancelled = 0;
    for (const [jid, job] of this.jobs.entries()) {
      if (job.userId !== userId) continue;
      if (job.status === "queued" || IN_PROGRESS_STATUSES.includes(job.status)) {
        job.status = "cancelled";
        job.stageLabel = "Account deleted";
        job.lockedBy = null;
        job.leaseExpiresAt = null;
        job.updatedAt = requestedAt;
        jobsCancelled += 1;
      } else {
        this.jobs.delete(jid);
      }
    }

    const sessionsRevoked = await this.revokeAllUserSessions(userId);

    const ownedTripIds = Array.from(this.itineraries.values())
      .filter((it) => it.userId === userId)
      .map((it) => it.id);

    let versions = 0;
    let expenses = 0;
    let settlements = 0;
    let conversations = 0;
    for (const tid of ownedTripIds) {
      const k = this.stateKey(userId, tid);
      versions += (this.itineraryVersions.get(k) ?? []).length;
      expenses += (this.tripExpenses.get(k) ?? []).length;
      settlements += (this.tripSettlements.get(k) ?? []).length;
      conversations += (this.assistantConversations.get(k) ?? []).length;
      this.itineraries.delete(tid);
      this.userStates.delete(k);
      this.itineraryRoutes.delete(k);
      this.tripBudgets.delete(k);
      this.tripCategories.delete(k);
      this.tripParticipants.delete(k);
      this.tripExpenses.delete(k);
      this.tripSettlements.delete(k);
      this.assistantConversations.delete(k);
      this.assistantMessages.delete(k);
      this.assistantProposals.delete(k);
      this.itineraryVersions.delete(k);
      this.tripWeatherSnapshots.delete(k);
    }

    let drafts = 0;
    for (const [dk, d] of this.syncedDrafts.entries()) {
      if (d.accountId === userId) {
        this.syncedDrafts.delete(dk);
        drafts += 1;
      }
    }

    let shares = 0;
    for (const [sid, s] of this.tripShares.entries()) {
      if (s.ownerId === userId) {
        this.tripShares.delete(sid);
        this.publicSnapshots.delete(s.snapshotId);
        shares += 1;
      }
    }

    let pushTokens = 0;
    for (const [tk, pt] of this.devicePushTokens.entries()) {
      if (pt.userId === userId) {
        this.devicePushTokens.delete(tk);
        pushTokens += 1;
      }
    }

    let weatherRecords = ownedTripIds.length;
    for (const [aid] of this.weatherAlerts.entries()) {
      if (aid.startsWith(`${userId}:`)) {
        this.weatherAlerts.delete(aid);
        weatherRecords += 1;
      }
    }

    for (const [pid, prop] of this.proposals.entries()) {
      if (prop.userId === userId) this.proposals.delete(pid);
    }
    for (const [ok] of this.processedSyncOps.entries()) {
      if (ok.startsWith(`${userId}:`)) this.processedSyncOps.delete(ok);
    }
    for (const [eid, ex] of this.dataExports.entries()) {
      if (ex.userId === userId) this.dataExports.delete(eid);
    }

    this.notificationPreferences.delete(userId);
    this.userProfiles.delete(userId);
    this.travelPreferences.delete(userId);
    this.applicationPreferences.delete(userId);
    this.privacyPreferences.delete(userId);
    this.supportTickets.delete(userId);

    const completedAt = new Date();
    return {
      deletionId: `del-${crypto.randomUUID().slice(0, 12)}`,
      status: "completed",
      requestedAt: requestedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      deletedCounts: {
        itineraries: ownedTripIds.length,
        versions,
        drafts,
        expenses,
        settlements,
        conversations,
        shares,
        pushTokens,
        weatherRecords,
        jobsCancelled,
        sessionsRevoked,
      },
      retentionNotice,
    };
  }
}
