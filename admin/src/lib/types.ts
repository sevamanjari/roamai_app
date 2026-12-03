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
  authMethod: string;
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
  tripStats: {
    totalSavedTrips: number;
    upcomingTripsCount: number;
    ongoingTripsCount: number;
    completedTripsCount: number;
    cancelledTripsCount: number;
    countriesVisitedCount: number;
    destinationsVisitedCount: number;
    totalTravelDays: number;
    totalRecordedExpensesByCurrency: Record<string, number>;
    actualTravelDistanceKm: number | null;
  };
  aiUsage: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedCostUsd: number | null;
  };
  supportTickets: SupportTicketSummary[];
  activeSessionCount: number;
}

export interface AdminTripOperationRowDTO {
  tripId: string | null;
  jobId: string | null;
  userId: string;
  title: string;
  lifecycleStatus: string | null;
  generationStatus: string;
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
  billingPeriod: string;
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
  defaultCurrency: "INR" | "USD" | "EUR" | "GBP" | "AED";
  defaultLanguage: "en" | "hi";
  featureFlags: FeatureFlagsDTO;
  costControls: CostControlConfigDTO;
  updatedByAdminId: string | null;
  updatedAt: string;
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
  serviceKey: string;
  displayName: string;
  status: ServiceHealthState;
  lastSuccessfulCheckAt: string | null;
  lastCheckedAt: string;
  latencyMs: number | null;
  sanitizedDetail: string;
}

export interface AdminBackgroundJobDTO {
  jobId: string;
  jobType: string;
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

export interface SupportTicketReplyDTO {
  replyId: string;
  authorRole: "admin" | "user";
  authorLabel: string;
  body: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  ticketId: string;
  userId: string;
  category: string;
  subject: string;
  description: string;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  diagnosticsIncluded: boolean;
  diagnosticsSummary: Record<string, string> | null;
  status: string;
  priority?: string;
  assignedAdminId?: string | null;
  replies?: SupportTicketReplyDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminSupportTicketDetailDTO extends SupportTicketSummary {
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
  audience: "all_opted_in" | "active_last_30d" | "upcoming_trip_owners";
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
