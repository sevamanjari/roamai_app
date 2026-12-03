import mongoose, { Schema, type Document } from "mongoose";
import type {
  AccountDeletionResultDTO,
  ApplicationPreferencesDTO,
  DataExportRequestDTO,
  PrivacyPreferencesDTO,
  SupportTicketCategory,
  SupportTicketDTO,
  SupportTicketPriority,
  SupportTicketReplyDTO,
  SupportTicketStatus,
  UserAuthMethod,
  UserProfileDTO,
  UserSessionDTO,
  UserTravelPreferencesDTO,
  UserUsageLimitOverrideDTO,
} from "../types/shared.js";

/**
 * 1. UserProfile — Account-owned public profile & verified identity metadata.
 */
export interface UserProfileDocument extends Document {
  userId: string;
  displayName: string;
  email: string;
  pendingEmail: string | null;
  emailVerificationHash: string | null;
  emailVerificationExpiresAt: Date | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  defaultDepartureCity: string | null;
  avatarMediaId: string | null;
  avatarMimeType: string | null;
  avatarDataUri: string | null;
  authMethod: UserAuthMethod;
  hasPassword: boolean;
  passwordHash: string | null;
  passwordResetCodeHash: string | null;
  passwordResetExpiresAt: Date | null;
  isSuspended: boolean;
  suspendedAt: Date | null;
  suspendedReason: string | null;
  suspendedByAdminId: string | null;
  usageLimitOverrides: UserUsageLimitOverrideDTO;
  isDeleted: boolean;
  deletedAt: Date | null;
  schemaVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const UserProfileSchema = new Schema<UserProfileDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    displayName: { type: String, required: true },
    email: { type: String, required: true },
    pendingEmail: { type: String, default: null },
    emailVerificationHash: { type: String, default: null },
    emailVerificationExpiresAt: { type: Date, default: null },
    emailVerified: { type: Boolean, default: false },
    phoneNumber: { type: String, default: null },
    defaultDepartureCity: { type: String, default: null },
    avatarMediaId: { type: String, default: null },
    avatarMimeType: { type: String, default: null },
    avatarDataUri: { type: String, default: null },
    authMethod: {
      type: String,
      enum: ["email_token", "password", "guest"],
      default: "email_token",
    },
    hasPassword: { type: Boolean, default: false },
    passwordHash: { type: String, default: null },
    passwordResetCodeHash: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    isSuspended: { type: Boolean, default: false, index: true },
    suspendedAt: { type: Date, default: null },
    suspendedReason: { type: String, default: null },
    suspendedByAdminId: { type: String, default: null },
    usageLimitOverrides: {
      type: Schema.Types.Mixed,
      default: { dailyGenerationLimit: null, dailyAssistantLimit: null },
    },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    schemaVersion: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export const UserProfileModel =
  (mongoose.models.UserProfile as mongoose.Model<UserProfileDocument>) ||
  mongoose.model<UserProfileDocument>("UserProfile", UserProfileSchema);

export function createDefaultUserProfile(
  userId: string,
  opts?: {
    email?: string;
    displayName?: string;
    authMethod?: UserAuthMethod;
    now?: Date;
  }
): UserProfileDTO & {
  pendingEmail: string | null;
  avatarMimeType?: string | null;
} {
  const nowIso = (opts?.now ?? new Date()).toISOString();
  const isGuest = userId === "guest" || opts?.authMethod === "guest";
  const inferredEmail =
    opts?.email ||
    (isGuest
      ? "guest@roamai.local"
      : userId.includes("@")
        ? userId
        : userId.replace(/_roamai_local$/, "@roamai.local"));
  const fallbackName =
    opts?.displayName?.trim() ||
    (isGuest ? "Guest Traveler" : inferredEmail.split("@")[0] || "Traveler");

  return {
    userId,
    displayName: fallbackName,
    email: inferredEmail,
    pendingEmail: null,
    emailVerified: false,
    phoneNumber: null,
    defaultDepartureCity: null,
    avatarMediaId: null,
    avatarUrl: null,
    authMethod: opts?.authMethod ?? (isGuest ? "guest" : "email_token"),
    hasPassword: false,
    schemaVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function toUserProfileDTO(doc: UserProfileDocument): UserProfileDTO {
  return {
    userId: doc.userId,
    displayName: doc.displayName,
    email: doc.email,
    pendingEmail: doc.pendingEmail ?? null,
    emailVerified: Boolean(doc.emailVerified),
    phoneNumber: doc.phoneNumber ?? null,
    defaultDepartureCity: doc.defaultDepartureCity ?? null,
    avatarMediaId: doc.avatarMediaId ?? null,
    avatarUrl: doc.avatarDataUri ?? null,
    authMethod: doc.authMethod ?? "email_token",
    hasPassword: Boolean(doc.hasPassword),
    schemaVersion: doc.schemaVersion ?? 1,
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

/**
 * 2. UserTravelPreferences — Saved permanent planning defaults.
 */
export interface UserTravelPreferencesDocument extends Document {
  userId: string;
  schemaVersion: number;
  data: Omit<UserTravelPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">;
  updatedAt: Date;
}

const UserTravelPreferencesSchema = new Schema<UserTravelPreferencesDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    schemaVersion: { type: Number, default: 1 },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

export const UserTravelPreferencesModel =
  (mongoose.models
    .UserTravelPreferences as mongoose.Model<UserTravelPreferencesDocument>) ||
  mongoose.model<UserTravelPreferencesDocument>(
    "UserTravelPreferences",
    UserTravelPreferencesSchema
  );

export function createDefaultTravelPreferences(
  userId: string,
  now: Date = new Date()
): UserTravelPreferencesDTO {
  return {
    userId,
    schemaVersion: 1,
    defaultDepartureLocation: null,
    preferredTravelStyle: null,
    preferredTransportMode: null,
    vehicleType: null,
    fuelType: null,
    vehicleEfficiencyKmPerUnit: null,
    maxDailyDrivingHours: null,
    accommodationCategory: null,
    preferredDailyBudgetPerPersonMinor: null,
    preferredBudgetCurrency: "INR",
    travelInterests: [],
    travelPace: null,
    dietaryPreferences: "",
    accessibilityRequirements: "",
    walkingPreference: null,
    additionalTravelInstructions: "",
    updatedAt: now.toISOString(),
  };
}

/**
 * 3. ApplicationPreferences — Language, currency, measurement units, and theme settings.
 */
export interface ApplicationPreferencesDocument extends Document {
  userId: string;
  schemaVersion: number;
  language: ApplicationPreferencesDTO["language"];
  preferredCurrency: ApplicationPreferencesDTO["preferredCurrency"];
  distanceUnit: ApplicationPreferencesDTO["distanceUnit"];
  temperatureUnit: ApplicationPreferencesDTO["temperatureUnit"];
  timeFormat: ApplicationPreferencesDTO["timeFormat"];
  dateFormat: ApplicationPreferencesDTO["dateFormat"];
  fuelEfficiencyUnit: ApplicationPreferencesDTO["fuelEfficiencyUnit"];
  appearanceMode: ApplicationPreferencesDTO["appearanceMode"];
  updatedAt: Date;
}

const ApplicationPreferencesSchema = new Schema<ApplicationPreferencesDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    schemaVersion: { type: Number, default: 1 },
    language: { type: String, enum: ["en", "hi"], default: "en" },
    preferredCurrency: {
      type: String,
      enum: ["INR", "USD", "EUR", "GBP", "AED"],
      default: "INR",
    },
    distanceUnit: { type: String, enum: ["km", "mi"], default: "km" },
    temperatureUnit: { type: String, enum: ["C", "F"], default: "C" },
    timeFormat: { type: String, enum: ["24h", "12h"], default: "24h" },
    dateFormat: {
      type: String,
      enum: ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"],
      default: "DD/MM/YYYY",
    },
    fuelEfficiencyUnit: {
      type: String,
      enum: ["km/L", "L/100km", "mpg"],
      default: "km/L",
    },
    appearanceMode: {
      type: String,
      enum: ["light", "dark", "system"],
      default: "light",
    },
  },
  { timestamps: true }
);

export const ApplicationPreferencesModel =
  (mongoose.models
    .ApplicationPreferences as mongoose.Model<ApplicationPreferencesDocument>) ||
  mongoose.model<ApplicationPreferencesDocument>(
    "ApplicationPreferences",
    ApplicationPreferencesSchema
  );

export function createDefaultApplicationPreferences(
  userId: string,
  now: Date = new Date()
): ApplicationPreferencesDTO {
  return {
    userId,
    schemaVersion: 1,
    language: "en",
    preferredCurrency: "INR",
    distanceUnit: "km",
    temperatureUnit: "C",
    timeFormat: "24h",
    dateFormat: "DD/MM/YYYY",
    fuelEfficiencyUnit: "km/L",
    appearanceMode: "light",
    updatedAt: now.toISOString(),
  };
}

export function toApplicationPreferencesDTO(
  doc: ApplicationPreferencesDocument
): ApplicationPreferencesDTO {
  return {
    userId: doc.userId,
    schemaVersion: doc.schemaVersion ?? 1,
    language: doc.language ?? "en",
    preferredCurrency: doc.preferredCurrency ?? "INR",
    distanceUnit: doc.distanceUnit ?? "km",
    temperatureUnit: doc.temperatureUnit ?? "C",
    timeFormat: doc.timeFormat ?? "24h",
    dateFormat: doc.dateFormat ?? "DD/MM/YYYY",
    fuelEfficiencyUnit: doc.fuelEfficiencyUnit ?? "km/L",
    appearanceMode: doc.appearanceMode ?? "light",
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

/**
 * 4. PrivacyPreferences — AI personalization and opt-in analytics consent.
 */
export interface PrivacyPreferencesDocument extends Document {
  userId: string;
  schemaVersion: number;
  aiPersonalizationEnabled: boolean;
  analyticsOptIn: boolean;
  analyticsConsentUpdatedAt: Date | null;
  updatedAt: Date;
}

const PrivacyPreferencesSchema = new Schema<PrivacyPreferencesDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    schemaVersion: { type: Number, default: 1 },
    aiPersonalizationEnabled: { type: Boolean, default: true },
    analyticsOptIn: { type: Boolean, default: false },
    analyticsConsentUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const PrivacyPreferencesModel =
  (mongoose.models
    .PrivacyPreferences as mongoose.Model<PrivacyPreferencesDocument>) ||
  mongoose.model<PrivacyPreferencesDocument>(
    "PrivacyPreferences",
    PrivacyPreferencesSchema
  );

export function createDefaultPrivacyPreferences(
  userId: string,
  now: Date = new Date()
): PrivacyPreferencesDTO {
  return {
    userId,
    schemaVersion: 1,
    aiPersonalizationEnabled: true,
    analyticsOptIn: false,
    analyticsConsentUpdatedAt: null,
    updatedAt: now.toISOString(),
  };
}

export function toPrivacyPreferencesDTO(
  doc: PrivacyPreferencesDocument
): PrivacyPreferencesDTO {
  return {
    userId: doc.userId,
    schemaVersion: doc.schemaVersion ?? 1,
    aiPersonalizationEnabled: doc.aiPersonalizationEnabled ?? true,
    analyticsOptIn: Boolean(doc.analyticsOptIn),
    analyticsConsentUpdatedAt:
      doc.analyticsConsentUpdatedAt instanceof Date
        ? doc.analyticsConsentUpdatedAt.toISOString()
        : doc.analyticsConsentUpdatedAt
          ? String(doc.analyticsConsentUpdatedAt)
          : null,
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

/**
 * 5. UserSession — Real server-tracked authentication sessions keyed by JWT jti.
 */
export interface UserSessionDocument extends Document {
  sessionId: string;
  userId: string;
  deviceLabel: string;
  platform: string;
  authMethod: UserAuthMethod;
  lastActiveAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

const UserSessionSchema = new Schema<UserSessionDocument>(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    deviceLabel: { type: String, default: "Mobile Device" },
    platform: { type: String, default: "mobile" },
    authMethod: {
      type: String,
      enum: ["email_token", "password", "guest"],
      default: "email_token",
    },
    lastActiveAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const UserSessionModel =
  (mongoose.models.UserSession as mongoose.Model<UserSessionDocument>) ||
  mongoose.model<UserSessionDocument>("UserSession", UserSessionSchema);

export function toUserSessionDTO(
  doc: UserSessionDocument,
  currentSessionId?: string
): UserSessionDTO {
  return {
    sessionId: doc.sessionId,
    deviceLabel: doc.deviceLabel,
    platform: doc.platform,
    authMethod: doc.authMethod,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    lastActiveAt:
      doc.lastActiveAt instanceof Date
        ? doc.lastActiveAt.toISOString()
        : String(doc.lastActiveAt),
    expiresAt:
      doc.expiresAt instanceof Date
        ? doc.expiresAt.toISOString()
        : String(doc.expiresAt),
    isCurrent: Boolean(currentSessionId && doc.sessionId === currentSessionId),
    isRevoked: Boolean(doc.revokedAt),
  };
}

/**
 * 6. SupportTicket — User support requests, bug reports & feedback for Admin review.
 */
export interface SupportTicketDocument extends Document {
  ticketId: string;
  userId: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentDataUri: string | null;
  diagnosticsIncluded: boolean;
  diagnosticsSummary: Record<string, string> | null;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedAdminId: string | null;
  replies: SupportTicketReplyDTO[];
  internalNotes: {
    noteId: string;
    adminId: string;
    body: string;
    createdAt: string;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const SupportTicketSchema = new Schema<SupportTicketDocument>(
  {
    ticketId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    category: {
      type: String,
      enum: [
        "bug_report",
        "feature_request",
        "account_help",
        "trip_issue",
        "feedback",
      ],
      required: true,
    },
    subject: { type: String, required: true },
    description: { type: String, required: true },
    attachmentName: { type: String, default: null },
    attachmentMimeType: { type: String, default: null },
    attachmentDataUri: { type: String, default: null },
    diagnosticsIncluded: { type: Boolean, default: false },
    diagnosticsSummary: { type: Schema.Types.Mixed, default: null },
    status: {
      type: String,
      enum: [
        "submitted",
        "open",
        "in_review",
        "in_progress",
        "awaiting_user",
        "resolved",
        "closed",
      ],
      default: "submitted",
      index: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
      index: true,
    },
    assignedAdminId: { type: String, default: null, index: true },
    replies: {
      type: [
        new Schema(
          {
            replyId: { type: String, required: true },
            authorRole: { type: String, enum: ["admin", "user"], required: true },
            authorLabel: { type: String, required: true },
            body: { type: String, required: true },
            createdAt: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    internalNotes: {
      type: [
        new Schema(
          {
            noteId: { type: String, required: true },
            adminId: { type: String, required: true },
            body: { type: String, required: true },
            createdAt: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export const SupportTicketModel =
  (mongoose.models.SupportTicket as mongoose.Model<SupportTicketDocument>) ||
  mongoose.model<SupportTicketDocument>("SupportTicket", SupportTicketSchema);

export function toSupportTicketDTO(
  doc: SupportTicketDocument
): SupportTicketDTO {
  return {
    ticketId: doc.ticketId,
    userId: doc.userId,
    category: doc.category,
    subject: doc.subject,
    description: doc.description,
    attachmentName: doc.attachmentName ?? null,
    attachmentMimeType: doc.attachmentMimeType ?? null,
    diagnosticsIncluded: Boolean(doc.diagnosticsIncluded),
    diagnosticsSummary: doc.diagnosticsSummary ?? null,
    status: doc.status ?? "submitted",
    priority: doc.priority ?? "medium",
    assignedAdminId: doc.assignedAdminId ?? null,
    replies: Array.isArray(doc.replies) ? doc.replies : [],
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

/**
 * 7. DataExportRequest — Short-lived authenticated personal data export records.
 */
export interface DataExportRequestDocument extends Document {
  exportId: string;
  userId: string;
  tokenHash: string;
  status: "ready" | "expired";
  payloadJson: string;
  payloadSizeBytes: number;
  expiresAt: Date;
  createdAt: Date;
}

const DataExportRequestSchema = new Schema<DataExportRequestDocument>(
  {
    exportId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true },
    status: { type: String, enum: ["ready", "expired"], default: "ready" },
    payloadJson: { type: String, required: true },
    payloadSizeBytes: { type: Number, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const DataExportRequestModel =
  (mongoose.models
    .DataExportRequest as mongoose.Model<DataExportRequestDocument>) ||
  mongoose.model<DataExportRequestDocument>(
    "DataExportRequest",
    DataExportRequestSchema
  );

export function toDataExportRequestDTO(
  doc: DataExportRequestDocument,
  downloadToken?: string
): DataExportRequestDTO {
  const isExpired =
    doc.status === "expired" || doc.expiresAt.getTime() <= Date.now();
  return {
    exportId: doc.exportId,
    status: isExpired ? "expired" : "ready",
    format: "json",
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    expiresAt:
      doc.expiresAt instanceof Date
        ? doc.expiresAt.toISOString()
        : String(doc.expiresAt),
    ...(downloadToken && !isExpired ? { downloadToken } : {}),
    payloadSizeBytes: doc.payloadSizeBytes,
  };
}

/**
 * 8. AccountDeletionRequest — Audited deletion ledger (without PII retention after completion).
 */
export interface AccountDeletionRequestDocument extends Document {
  deletionId: string;
  userIdHash: string;
  status: "processing" | "completed" | "failed";
  deletedCounts: AccountDeletionResultDTO["deletedCounts"];
  retentionNotice: string;
  requestedAt: Date;
  completedAt: Date | null;
}

const AccountDeletionRequestSchema = new Schema<AccountDeletionRequestDocument>(
  {
    deletionId: { type: String, required: true, unique: true, index: true },
    userIdHash: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing",
    },
    deletedCounts: { type: Schema.Types.Mixed, required: true },
    retentionNotice: { type: String, required: true },
    requestedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AccountDeletionRequestModel =
  (mongoose.models
    .AccountDeletionRequest as mongoose.Model<AccountDeletionRequestDocument>) ||
  mongoose.model<AccountDeletionRequestDocument>(
    "AccountDeletionRequest",
    AccountDeletionRequestSchema
  );

