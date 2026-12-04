import mongoose, { Schema, type Document } from "mongoose";
import type {
  AdminAccountDTO,
  AdminAuditLogDTO,
  AdminBackgroundJobDTO,
  AdminPermission,
  AdminRoleDefinitionDTO,
  AdminRoleSlug,
  AdminSessionDTO,
  AnalyticsEventDTO,
  AnalyticsEventName,
  AnnouncementAudience,
  AnnouncementDTO,
  AppConfigVersionHistoryItemDTO,
  ApplicationConfigurationDTO,
  DestinationContentDTO,
  DestinationContentStatus,
  PromptFeatureKey,
  PromptVersionDTO,
  ProviderInvoiceReconciliationDTO,
  ProviderPricingVersionDTO,
  ProviderUsageRecordDTO,
  ServiceHealthRecordDTO,
  ServiceHealthState,
  TrackedProviderName,
  TrackedServiceCategory,
} from "../types/shared.js";
import {
  DISCOVERY_PROMPT_VERSION,
  DISCOVERY_SYSTEM_INSTRUCTION,
  ITINERARY_PROMPT_VERSION,
  ITINERARY_SYSTEM_INSTRUCTION,
} from "../ai/prompts.js";
import { CURATED_INDIAN_DESTINATIONS } from "../data/curatedDestinations.js";

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  "admin:dashboard:read",
  "admin:users:read",
  "admin:users:manage",
  "admin:trips:read",
  "admin:trips:retry",
  "admin:destinations:read",
  "admin:destinations:write",
  "admin:destinations:publish",
  "admin:ai:read",
  "admin:ai:configure",
  "admin:prompts:read",
  "admin:prompts:manage",
  "admin:usage:read",
  "admin:pricing:manage",
  "admin:cost_controls:manage",
  "admin:health:read",
  "admin:jobs:read",
  "admin:jobs:retry",
  "admin:support:read",
  "admin:support:manage",
  "admin:notifications:read",
  "admin:notifications:send",
  "admin:config:read",
  "admin:config:write",
  "admin:analytics:read",
  "admin:roles:read",
  "admin:roles:manage",
  "admin:audit:read",
];

export const DEFAULT_ADMIN_ROLES: Omit<AdminRoleDefinitionDTO, "updatedAt">[] = [
  {
    roleSlug: "super_admin",
    displayName: "Super Admin",
    description:
      "Full administrative authority across security, RBAC, configuration, AI cost controls, and audit logs.",
    permissions: [...ALL_ADMIN_PERMISSIONS],
    isSystemRole: true,
  },
  {
    roleSlug: "operations_manager",
    displayName: "Operations Manager",
    description:
      "Manages users, trips, background jobs, AI limits, cost controls, health checks, and notifications.",
    permissions: [
      "admin:dashboard:read",
      "admin:users:read",
      "admin:users:manage",
      "admin:trips:read",
      "admin:trips:retry",
      "admin:destinations:read",
      "admin:ai:read",
      "admin:ai:configure",
      "admin:prompts:read",
      "admin:usage:read",
      "admin:cost_controls:manage",
      "admin:health:read",
      "admin:jobs:read",
      "admin:jobs:retry",
      "admin:support:read",
      "admin:support:manage",
      "admin:notifications:read",
      "admin:notifications:send",
      "admin:config:read",
      "admin:analytics:read",
      "admin:roles:read",
      "admin:audit:read",
    ],
    isSystemRole: true,
  },
  {
    roleSlug: "content_manager",
    displayName: "Content Manager",
    description:
      "Manages curated destinations, publishing workflows, featured lists, and non-security prompt guidance.",
    permissions: [
      "admin:dashboard:read",
      "admin:destinations:read",
      "admin:destinations:write",
      "admin:destinations:publish",
      "admin:prompts:read",
      "admin:prompts:manage",
      "admin:analytics:read",
    ],
    isSystemRole: true,
  },
  {
    roleSlug: "support_executive",
    displayName: "Support Executive",
    description:
      "Handles user support tickets, replies, internal notes, and account troubleshooting.",
    permissions: [
      "admin:dashboard:read",
      "admin:users:read",
      "admin:trips:read",
      "admin:support:read",
      "admin:support:manage",
      "admin:jobs:read",
      "admin:health:read",
    ],
    isSystemRole: true,
  },
  {
    roleSlug: "readonly_analyst",
    displayName: "Read-only Analyst",
    description:
      "Read-only visibility into dashboards, business analytics, usage metrics, health, and audit trails.",
    permissions: [
      "admin:dashboard:read",
      "admin:trips:read",
      "admin:destinations:read",
      "admin:ai:read",
      "admin:usage:read",
      "admin:health:read",
      "admin:jobs:read",
      "admin:analytics:read",
      "admin:config:read",
    ],
    isSystemRole: true,
  },
];

// 1. AdminRole
export interface AdminRoleDocument extends Document {
  roleSlug: AdminRoleSlug;
  displayName: string;
  description: string;
  permissions: AdminPermission[];
  isSystemRole: boolean;
  updatedAt: Date;
}

const AdminRoleSchema = new Schema<AdminRoleDocument>(
  {
    roleSlug: {
      type: String,
      required: true,
      unique: true,
      enum: [
        "super_admin",
        "operations_manager",
        "content_manager",
        "support_executive",
        "readonly_analyst",
      ],
    },
    displayName: { type: String, required: true },
    description: { type: String, required: true },
    permissions: { type: [String], default: [] },
    isSystemRole: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const AdminRoleModel =
  (mongoose.models.AdminRole as mongoose.Model<AdminRoleDocument>) ||
  mongoose.model<AdminRoleDocument>("AdminRole", AdminRoleSchema);

// 2. AdminAccount
export interface AdminAccountDocument extends Document {
  adminId: string;
  email: string;
  name: string;
  passwordHash: string;
  roleSlug: AdminRoleSlug;
  extraPermissions: AdminPermission[];
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  passwordResetCodeHash: string | null;
  passwordResetExpiresAt: Date | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminAccountSchema = new Schema<AdminAccountDocument>(
  {
    adminId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    passwordHash: { type: String, required: true },
    roleSlug: {
      type: String,
      required: true,
      enum: [
        "super_admin",
        "operations_manager",
        "content_manager",
        "support_executive",
        "readonly_analyst",
      ],
    },
    extraPermissions: { type: [String], default: [] },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecretEncrypted: { type: String, default: null },
    passwordResetCodeHash: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true, index: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AdminAccountModel =
  (mongoose.models.AdminAccount as mongoose.Model<AdminAccountDocument>) ||
  mongoose.model<AdminAccountDocument>("AdminAccount", AdminAccountSchema);

// 3. AdminSession
export interface AdminSessionDocument extends Document {
  sessionId: string;
  adminId: string;
  mfaVerified: boolean;
  emailOtpHash: string | null;
  emailOtpExpiresAt: Date | null;
  emailOtpAttempts: number;
  deviceLabel: string;
  ipAddress: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

const AdminSessionSchema = new Schema<AdminSessionDocument>(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    adminId: { type: String, required: true, index: true },
    mfaVerified: { type: Boolean, default: false },
    emailOtpHash: { type: String, default: null },
    emailOtpExpiresAt: { type: Date, default: null },
    emailOtpAttempts: { type: Number, default: 0 },
    deviceLabel: { type: String, default: "Admin Console" },
    ipAddress: { type: String, default: null },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AdminSessionModel =
  (mongoose.models.AdminSession as mongoose.Model<AdminSessionDocument>) ||
  mongoose.model<AdminSessionDocument>("AdminSession", AdminSessionSchema);

// 4. AdminAuditLog (Append-only immutable audit ledger)
export interface AdminAuditLogDocument extends Document {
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
  createdAt: Date;
}

const AdminAuditLogSchema = new Schema<AdminAuditLogDocument>(
  {
    auditId: { type: String, required: true, unique: true, index: true },
    adminId: { type: String, required: true, index: true },
    adminEmail: { type: String, required: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String, default: null },
    reason: { type: String, default: null },
    requestId: { type: String, default: null },
    outcome: { type: String, enum: ["success", "failure"], required: true },
    beforeState: { type: Schema.Types.Mixed, default: null },
    afterState: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

function rejectAuditMutation(next: (err?: Error) => void) {
  next(new Error("AdminAuditLog records are append-only and immutable."));
}
AdminAuditLogSchema.pre("updateOne", rejectAuditMutation);
AdminAuditLogSchema.pre("updateMany", rejectAuditMutation);
AdminAuditLogSchema.pre("findOneAndUpdate", rejectAuditMutation);
AdminAuditLogSchema.pre("deleteOne", rejectAuditMutation);
AdminAuditLogSchema.pre("deleteMany", rejectAuditMutation);
AdminAuditLogSchema.pre("findOneAndDelete", rejectAuditMutation);

export const AdminAuditLogModel =
  (mongoose.models.AdminAuditLog as mongoose.Model<AdminAuditLogDocument>) ||
  mongoose.model<AdminAuditLogDocument>("AdminAuditLog", AdminAuditLogSchema);

// 5. ApplicationConfiguration + Version History (Config + FeatureFlags + CostControls)
export interface ApplicationConfigurationDocument extends Document {
  key: string;
  config: ApplicationConfigurationDTO;
}

const ApplicationConfigurationSchema =
  new Schema<ApplicationConfigurationDocument>(
    {
      key: { type: String, required: true, unique: true, default: "singleton" },
      config: { type: Schema.Types.Mixed, required: true },
    },
    { timestamps: true }
  );

export const ApplicationConfigurationModel =
  (mongoose.models
    .ApplicationConfiguration as mongoose.Model<ApplicationConfigurationDocument>) ||
  mongoose.model<ApplicationConfigurationDocument>(
    "ApplicationConfiguration",
    ApplicationConfigurationSchema
  );

export interface ApplicationConfigVersionDocument extends Document {
  versionId: string;
  configVersion: number;
  snapshot: ApplicationConfigurationDTO;
  changeNote: string;
  changedByAdminId: string | null;
  createdAt: Date;
}

const ApplicationConfigVersionSchema =
  new Schema<ApplicationConfigVersionDocument>(
    {
      versionId: { type: String, required: true, unique: true },
      configVersion: { type: Number, required: true, index: true },
      snapshot: { type: Schema.Types.Mixed, required: true },
      changeNote: { type: String, required: true },
      changedByAdminId: { type: String, default: null },
    },
    { timestamps: true }
  );

export const ApplicationConfigVersionModel =
  (mongoose.models
    .ApplicationConfigVersion as mongoose.Model<ApplicationConfigVersionDocument>) ||
  mongoose.model<ApplicationConfigVersionDocument>(
    "ApplicationConfigVersion",
    ApplicationConfigVersionSchema
  );

// 6. ProviderPricingVersion, ProviderUsageRecord, ProviderInvoiceReconciliation
export interface ProviderPricingVersionDocument extends Document {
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
  effectiveFrom: Date;
  notes: string;
  updatedByAdminId: string | null;
  createdAt: Date;
}

const ProviderPricingVersionSchema =
  new Schema<ProviderPricingVersionDocument>(
    {
      pricingId: { type: String, required: true, unique: true, index: true },
      provider: { type: String, required: true, index: true },
      service: { type: String, required: true, index: true },
      modelOrTier: { type: String, required: true },
      currency: { type: String, enum: ["USD"], default: "USD" },
      unitType: {
        type: String,
        enum: ["per_1m_tokens", "per_1k_requests", "per_request"],
        required: true,
      },
      inputRate: { type: Number, default: null },
      outputRate: { type: Number, default: null },
      flatRequestRate: { type: Number, default: null },
      pricingAvailable: { type: Boolean, default: false },
      effectiveFrom: { type: Date, required: true, index: true },
      notes: { type: String, default: "" },
      updatedByAdminId: { type: String, default: null },
    },
    { timestamps: true }
  );

export const ProviderPricingVersionModel =
  (mongoose.models
    .ProviderPricingVersion as mongoose.Model<ProviderPricingVersionDocument>) ||
  mongoose.model<ProviderPricingVersionDocument>(
    "ProviderPricingVersion",
    ProviderPricingVersionSchema
  );

export interface ProviderUsageRecordDocument extends Document {
  recordId: string;
  provider: TrackedProviderName;
  service: TrackedServiceCategory;
  feature: string;
  userIdHash: string | null;
  dateKey: string;
  monthKey: string;
  requestQuantity: number;
  inputTokens: number;
  outputTokens: number;
  status: "success" | "failure";
  latencyMs: number;
  pricingVersionId: string | null;
  currency: "USD";
  estimatedCostUsd: number | null;
  createdAt: Date;
}

const ProviderUsageRecordSchema = new Schema<ProviderUsageRecordDocument>(
  {
    recordId: { type: String, required: true, unique: true, index: true },
    provider: { type: String, required: true, index: true },
    service: { type: String, required: true, index: true },
    feature: { type: String, required: true, index: true },
    userIdHash: { type: String, default: null, index: true },
    dateKey: { type: String, required: true, index: true },
    monthKey: { type: String, required: true, index: true },
    requestQuantity: { type: Number, default: 1 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    status: { type: String, enum: ["success", "failure"], required: true },
    latencyMs: { type: Number, default: 0 },
    pricingVersionId: { type: String, default: null },
    currency: { type: String, enum: ["USD"], default: "USD" },
    estimatedCostUsd: { type: Number, default: null },
  },
  { timestamps: true }
);

export const ProviderUsageRecordModel =
  (mongoose.models
    .ProviderUsageRecord as mongoose.Model<ProviderUsageRecordDocument>) ||
  mongoose.model<ProviderUsageRecordDocument>(
    "ProviderUsageRecord",
    ProviderUsageRecordSchema
  );

export interface ProviderInvoiceReconciliationDocument extends Document {
  reconciliationId: string;
  provider: TrackedProviderName;
  billingPeriod: string;
  actualBilledUsd: number;
  estimatedUsageUsd: number | null;
  varianceUsd: number | null;
  invoiceReference: string;
  notes: string;
  recordedByAdminId: string;
  createdAt: Date;
}

const ProviderInvoiceReconciliationSchema =
  new Schema<ProviderInvoiceReconciliationDocument>(
    {
      reconciliationId: { type: String, required: true, unique: true },
      provider: { type: String, required: true, index: true },
      billingPeriod: { type: String, required: true, index: true },
      actualBilledUsd: { type: Number, required: true },
      estimatedUsageUsd: { type: Number, default: null },
      varianceUsd: { type: Number, default: null },
      invoiceReference: { type: String, required: true },
      notes: { type: String, default: "" },
      recordedByAdminId: { type: String, required: true },
    },
    { timestamps: true }
  );

export const ProviderInvoiceReconciliationModel =
  (mongoose.models
    .ProviderInvoiceReconciliation as mongoose.Model<ProviderInvoiceReconciliationDocument>) ||
  mongoose.model<ProviderInvoiceReconciliationDocument>(
    "ProviderInvoiceReconciliation",
    ProviderInvoiceReconciliationSchema
  );

// 7. DestinationContent
export interface DestinationContentDocument extends Document {
  destinationId: string;
  data: DestinationContentDTO;
  status: DestinationContentStatus;
  displayPriority: number;
  isFeatured: boolean;
  updatedAt: Date;
}

const DestinationContentSchema = new Schema<DestinationContentDocument>(
  {
    destinationId: { type: String, required: true, unique: true, index: true },
    data: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    displayPriority: { type: Number, default: 100, index: true },
    isFeatured: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

export const DestinationContentModel =
  (mongoose.models
    .DestinationContent as mongoose.Model<DestinationContentDocument>) ||
  mongoose.model<DestinationContentDocument>(
    "DestinationContent",
    DestinationContentSchema
  );

// 8. PromptVersion
export interface PromptVersionDocument extends Document {
  promptId: string;
  feature: PromptFeatureKey;
  version: string;
  title: string;
  editableGuidance: string;
  immutableSecurityNotice: string;
  status: "draft" | "published" | "archived";
  changeNote: string;
  createdByAdminId: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PromptVersionSchema = new Schema<PromptVersionDocument>(
  {
    promptId: { type: String, required: true, unique: true, index: true },
    feature: {
      type: String,
      enum: ["discovery", "itinerary", "assistant"],
      required: true,
      index: true,
    },
    version: { type: String, required: true },
    title: { type: String, required: true },
    editableGuidance: { type: String, required: true },
    immutableSecurityNotice: { type: String, required: true },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    changeNote: { type: String, default: "" },
    createdByAdminId: { type: String, default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const PromptVersionModel =
  (mongoose.models.PromptVersion as mongoose.Model<PromptVersionDocument>) ||
  mongoose.model<PromptVersionDocument>("PromptVersion", PromptVersionSchema);

// 9. Announcement
export interface AnnouncementDocument extends Document {
  announcementId: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  status: "draft" | "scheduled" | "sent" | "cancelled";
  scheduledFor: Date | null;
  sentAt: Date | null;
  eligibleRecipientCount: number;
  deliveredCount: number;
  testModeOnly: boolean;
  createdByAdminId: string;
  createdAt: Date;
  updatedAt: Date;
}

const AnnouncementSchema = new Schema<AnnouncementDocument>(
  {
    announcementId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    audience: {
      type: String,
      enum: ["all_opted_in", "active_last_30d", "upcoming_trip_owners"],
      default: "all_opted_in",
    },
    status: {
      type: String,
      enum: ["draft", "scheduled", "sent", "cancelled"],
      default: "draft",
      index: true,
    },
    scheduledFor: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    eligibleRecipientCount: { type: Number, default: 0 },
    deliveredCount: { type: Number, default: 0 },
    testModeOnly: { type: Boolean, default: true },
    createdByAdminId: { type: String, required: true },
  },
  { timestamps: true }
);

export const AnnouncementModel =
  (mongoose.models.Announcement as mongoose.Model<AnnouncementDocument>) ||
  mongoose.model<AnnouncementDocument>("Announcement", AnnouncementSchema);

// 10. AnalyticsEvent
export interface AnalyticsEventDocument extends Document {
  eventId: string;
  eventName: AnalyticsEventName;
  userIdHash: string | null;
  dateKey: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: Date;
}

const AnalyticsEventSchema = new Schema<AnalyticsEventDocument>(
  {
    eventId: { type: String, required: true, unique: true },
    eventName: { type: String, required: true, index: true },
    userIdHash: { type: String, default: null, index: true },
    dateKey: { type: String, required: true, index: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const AnalyticsEventModel =
  (mongoose.models.AnalyticsEvent as mongoose.Model<AnalyticsEventDocument>) ||
  mongoose.model<AnalyticsEventDocument>("AnalyticsEvent", AnalyticsEventSchema);

// 11. ServiceHealthRecord
export interface ServiceHealthRecordDocument extends Document {
  serviceKey: ServiceHealthRecordDTO["serviceKey"];
  displayName: string;
  status: ServiceHealthState;
  lastSuccessfulCheckAt: Date | null;
  lastCheckedAt: Date;
  latencyMs: number | null;
  sanitizedDetail: string;
}

const ServiceHealthRecordSchema = new Schema<ServiceHealthRecordDocument>(
  {
    serviceKey: { type: String, required: true, unique: true, index: true },
    displayName: { type: String, required: true },
    status: {
      type: String,
      enum: ["operational", "degraded", "unavailable", "unknown"],
      default: "unknown",
    },
    lastSuccessfulCheckAt: { type: Date, default: null },
    lastCheckedAt: { type: Date, required: true },
    latencyMs: { type: Number, default: null },
    sanitizedDetail: { type: String, default: "" },
  },
  { timestamps: true }
);

export const ServiceHealthRecordModel =
  (mongoose.models
    .ServiceHealthRecord as mongoose.Model<ServiceHealthRecordDocument>) ||
  mongoose.model<ServiceHealthRecordDocument>(
    "ServiceHealthRecord",
    ServiceHealthRecordSchema
  );

// ============================================================
// Seed / Default Helpers
// ============================================================

export function createDefaultApplicationConfiguration(): ApplicationConfigurationDTO {
  return {
    configVersion: 1,
    maintenanceMode: false,
    maintenanceMessage:
      "RoamAI is undergoing brief scheduled maintenance. Downloaded offline trips remain accessible.",
    minSupportedAppVersion: "1.0.0",
    recommendedAppVersion: "1.0.0",
    approvedAiModel: "gemini-3.5-flash-lite",
    dailyItineraryGenerationLimit: 15,
    dailyAssistantRequestLimit: 40,
    maxTripDays: 14,
    aiMaxInputChars: 1000,
    aiMaxOutputTokens: 8192,
    aiRequestTimeoutMs: 45000,
    aiMaxRetries: 2,
    weatherRefreshIntervalMinutes: 180,
    notificationDailyCapPerUser: 5,
    defaultCurrency: "INR",
    defaultLanguage: "en",
    featureFlags: {
      aiGenerationEnabled: true,
      aiAssistantEnabled: true,
      aiDiscoveryEnabled: true,
      exploreRemoteCatalogueEnabled: true,
      weatherMonitoringEnabled: true,
      tripSharingEnabled: true,
      offlineSyncEnabled: true,
      analyticsCollectionEnabled: true,
    },
    costControls: {
      dailyEstimatedSpendLimitUsd: null,
      monthlyEstimatedSpendLimitUsd: null,
      warningThresholdPct: 80,
      emergencyAiDisabled: false,
      emergencyDisableReason: null,
      exceededPolicy: "warn_only",
    },
    updatedByAdminId: null,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultCuratedDestinations(): DestinationContentDTO[] {
  const now = new Date().toISOString();
  return CURATED_INDIAN_DESTINATIONS.map((item, idx) => ({
    id: item.id,
    name: item.name,
    cities: [...item.cities],
    stateOrRegion: item.stateOrRegion,
    region: item.region,
    country: item.country,
    coverImage: "",
    imageAttribution: "RoamAI Curated Catalogue",
    shortDescription: item.shortDescription,
    categories: [...item.categories],
    recommendedMonths: [...item.recommendedMonths],
    recommendedDuration: { ...item.recommendedDuration },
    ...(item.estimatedDailyExpenses
      ? { estimatedDailyExpenses: { ...item.estimatedDailyExpenses } }
      : {}),
    coordinates: { ...item.coordinates },
    majorAttractions: [...item.majorAttractions],
    travelTips: [...item.travelTips],
    travelConsiderations: [...item.travelTips],
    informationSources: ["RoamAI Curated Dataset"],
    status: "published" as const,
    isFeatured: idx < 4,
    displayPriority: idx + 1,
    verifiedAt: now,
    version: 1,
    updatedByAdminId: null,
    createdAt: now,
    updatedAt: now,
  }));
}

export function createDefaultPromptVersions(): PromptVersionDTO[] {
  const now = new Date().toISOString();
  return [
    {
      promptId: "prompt-discovery-v1",
      feature: "discovery",
      version: DISCOVERY_PROMPT_VERSION,
      title: "Destination Discovery Prompt",
      editableGuidance:
        "Prioritize diverse regional suggestions with transparent season, transit, and indicative daily cost trade-offs.",
      immutableSecurityNotice: DISCOVERY_SYSTEM_INSTRUCTION,
      status: "published",
      changeNote: "Initial baseline published prompt.",
      createdByAdminId: null,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      promptId: "prompt-itinerary-v1",
      feature: "itinerary",
      version: ITINERARY_PROMPT_VERSION,
      title: "Itinerary Generation Prompt",
      editableGuidance:
        "Balance morning/afternoon/evening pacing and avoid unnecessary backtracking between stops.",
      immutableSecurityNotice: ITINERARY_SYSTEM_INSTRUCTION,
      status: "published",
      changeNote: "Initial baseline published prompt.",
      createdByAdminId: null,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      promptId: "prompt-assistant-v1",
      feature: "assistant",
      title: "AI Travel Assistant Prompt",
      version: "assistant-v1.0.0",
      editableGuidance:
        "Explain proposed modifications concisely and never alter completed days or recorded expenses.",
      immutableSecurityNotice:
        "All assistant JSON schemas, ownership isolation, and untrusted input delimiters remain enforced in backend code.",
      status: "published",
      changeNote: "Initial baseline published prompt.",
      createdByAdminId: null,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDefaultPricingCatalog(): ProviderPricingVersionDTO[] {
  const now = new Date().toISOString();
  return [
    {
      pricingId: "price-gemini-2.5-flash-v1",
      provider: "gemini",
      service: "ai",
      modelOrTier: "gemini-2.5-flash",
      currency: "USD",
      unitType: "per_1m_tokens",
      inputRate: 0.15,
      outputRate: 0.6,
      flatRequestRate: null,
      pricingAvailable: true,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      notes:
        "Estimated reference pricing per 1M tokens for internal budget alerts; reconcile against Google AI invoice.",
      updatedByAdminId: null,
      createdAt: now,
    },
    {
      pricingId: "price-curated-zero-v1",
      provider: "curated",
      service: "geocoding",
      modelOrTier: "curated-local",
      currency: "USD",
      unitType: "per_request",
      inputRate: null,
      outputRate: null,
      flatRequestRate: 0,
      pricingAvailable: true,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      notes: "Local curated dataset; zero per-request charge.",
      updatedByAdminId: null,
      createdAt: now,
    },
    {
      pricingId: "price-open-meteo-v1",
      provider: "open_meteo",
      service: "weather",
      modelOrTier: "open-meteo-api",
      currency: "USD",
      unitType: "per_1k_requests",
      inputRate: null,
      outputRate: null,
      flatRequestRate: null,
      pricingAvailable: false,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      notes:
        "Configure commercial Open-Meteo tier pricing here when using a paid plan; left unavailable so costs are never fabricated.",
      updatedByAdminId: null,
      createdAt: now,
    },
  ];
}

export function resolveAdminEffectivePermissions(
  roleSlug: AdminRoleSlug,
  extraPermissions: AdminPermission[] = [],
  rolesList: Pick<AdminRoleDefinitionDTO, "roleSlug" | "permissions">[] = DEFAULT_ADMIN_ROLES
): AdminPermission[] {
  const roleDef = rolesList.find((r) => r.roleSlug === roleSlug);
  return Array.from(
    new Set([...(roleDef?.permissions ?? []), ...extraPermissions])
  );
}

export function toAdminAccountDTO(
  doc: Pick<
    AdminAccountDocument,
    | "adminId"
    | "email"
    | "name"
    | "roleSlug"
    | "extraPermissions"
    | "mfaEnabled"
    | "isActive"
    | "lastLoginAt"
    | "createdAt"
    | "updatedAt"
  >,
  rolesList?: Pick<AdminRoleDefinitionDTO, "roleSlug" | "permissions">[]
): AdminAccountDTO {
  return {
    adminId: doc.adminId,
    email: doc.email,
    name: doc.name,
    roleSlug: doc.roleSlug,
    extraPermissions: [...(doc.extraPermissions ?? [])],
    effectivePermissions: resolveAdminEffectivePermissions(
      doc.roleSlug,
      doc.extraPermissions ?? [],
      rolesList
    ),
    mfaEnabled: Boolean(doc.mfaEnabled),
    isActive: Boolean(doc.isActive),
    lastLoginAt: doc.lastLoginAt ? doc.lastLoginAt.toISOString() : null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

export function toAdminSessionDTO(
  doc: Pick<
    AdminSessionDocument,
    | "sessionId"
    | "adminId"
    | "mfaVerified"
    | "deviceLabel"
    | "ipAddress"
    | "createdAt"
    | "expiresAt"
    | "revokedAt"
  >,
  currentSessionId?: string
): AdminSessionDTO {
  return {
    sessionId: doc.sessionId,
    adminId: doc.adminId,
    mfaVerified: Boolean(doc.mfaVerified),
    deviceLabel: doc.deviceLabel || "Admin Browser",
    ipAddress: doc.ipAddress ?? null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    expiresAt:
      doc.expiresAt instanceof Date
        ? doc.expiresAt.toISOString()
        : String(doc.expiresAt),
    isCurrent: Boolean(currentSessionId && doc.sessionId === currentSessionId),
    isRevoked: Boolean(doc.revokedAt),
  };
}

export function toAdminAuditLogDTO(
  doc: Pick<
    AdminAuditLogDocument,
    | "auditId"
    | "adminId"
    | "adminEmail"
    | "action"
    | "resourceType"
    | "resourceId"
    | "reason"
    | "requestId"
    | "outcome"
    | "beforeState"
    | "afterState"
    | "createdAt"
  >
): AdminAuditLogDTO {
  return {
    auditId: doc.auditId,
    adminId: doc.adminId,
    adminEmail: doc.adminEmail,
    action: doc.action,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId ?? null,
    reason: doc.reason ?? null,
    requestId: doc.requestId ?? null,
    outcome: doc.outcome,
    beforeState: doc.beforeState ?? null,
    afterState: doc.afterState ?? null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
  };
}

export function toPromptVersionDTO(
  doc: Pick<
    PromptVersionDocument,
    | "promptId"
    | "feature"
    | "version"
    | "title"
    | "editableGuidance"
    | "immutableSecurityNotice"
    | "status"
    | "changeNote"
    | "createdByAdminId"
    | "publishedAt"
    | "createdAt"
    | "updatedAt"
  >
): PromptVersionDTO {
  return {
    promptId: doc.promptId,
    feature: doc.feature,
    version: doc.version,
    title: doc.title,
    editableGuidance: doc.editableGuidance,
    immutableSecurityNotice: doc.immutableSecurityNotice,
    status: doc.status,
    changeNote: doc.changeNote ?? "",
    createdByAdminId: doc.createdByAdminId ?? null,
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

export function toAnnouncementDTO(
  doc: Pick<
    AnnouncementDocument,
    | "announcementId"
    | "title"
    | "body"
    | "audience"
    | "status"
    | "scheduledFor"
    | "sentAt"
    | "eligibleRecipientCount"
    | "deliveredCount"
    | "testModeOnly"
    | "createdByAdminId"
    | "createdAt"
    | "updatedAt"
  >
): AnnouncementDTO {
  return {
    announcementId: doc.announcementId,
    title: doc.title,
    body: doc.body,
    audience: doc.audience,
    status: doc.status,
    scheduledFor: doc.scheduledFor ? doc.scheduledFor.toISOString() : null,
    sentAt: doc.sentAt ? doc.sentAt.toISOString() : null,
    eligibleRecipientCount: doc.eligibleRecipientCount ?? 0,
    deliveredCount: doc.deliveredCount ?? 0,
    testModeOnly: Boolean(doc.testModeOnly),
    createdByAdminId: doc.createdByAdminId,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

export type {
  AdminBackgroundJobDTO,
  AnalyticsEventDTO,
  AnalyticsEventName,
  AppConfigVersionHistoryItemDTO,
  ProviderInvoiceReconciliationDTO,
  ProviderPricingVersionDTO,
  ProviderUsageRecordDTO,
  ServiceHealthRecordDTO,
};
