import crypto from "node:crypto";
import mongoose from "mongoose";
import { getDatabaseStatus } from "../config/db.js";
import { AIUsageModel } from "../models/AIUsage.js";
import {
  AccountDeletionRequestModel,
  SupportTicketModel,
  UserProfileModel,
  UserSessionModel,
  toSupportTicketDTO,
  toUserProfileDTO,
} from "../models/AccountModels.js";
import {
  ALL_ADMIN_PERMISSIONS,
  AdminAccountModel,
  AdminAuditLogModel,
  AdminRoleModel,
  AdminSessionModel,
  AnalyticsEventModel,
  AnnouncementModel,
  ApplicationConfigVersionModel,
  ApplicationConfigurationModel,
  DEFAULT_ADMIN_ROLES,
  DestinationContentModel,
  PromptVersionModel,
  ProviderInvoiceReconciliationModel,
  ProviderPricingVersionModel,
  ProviderUsageRecordModel,
  ServiceHealthRecordModel,
  createDefaultApplicationConfiguration,
  createDefaultCuratedDestinations,
  createDefaultPricingCatalog,
  createDefaultPromptVersions,
  resolveAdminEffectivePermissions,
  toAdminAccountDTO,
  toAdminAuditLogDTO,
  toAdminSessionDTO,
  toAnnouncementDTO,
  toPromptVersionDTO,
} from "../models/AdminModels.js";
import { GenerationJobModel } from "../models/GenerationJob.js";
import { ItineraryModel } from "../models/Itinerary.js";
import { ItineraryUserStateModel } from "../models/ItineraryUserState.js";
import {
  DevicePushTokenModel,
  NotificationPreferenceModel,
} from "../models/WeatherModels.js";
import {
  buildManagedTripSummary,
  computeTravelStatistics,
} from "../services/tripLifecycleService.js";
import {
  METRIC_DEFINITIONS,
  buildBaselineHealthRecords,
  calculateEstimatedProviderCostUsd,
  computePercentile,
  hashAnalyticsUserId,
  selectApplicablePricing,
} from "../services/adminService.js";
import type {
  AdminAccountDTO,
  AdminAuditLogDTO,
  AdminBackgroundJobDTO,
  AdminDashboardMetricsDTO,
  AdminPermission,
  AdminRoleDefinitionDTO,
  AdminRoleSlug,
  AdminSessionDTO,
  AdminSupportTicketDetailDTO,
  AdminTripOperationRowDTO,
  AdminUserDetailDTO,
  AdminUserSummaryDTO,
  AnalyticsEventDTO,
  AnalyticsEventName,
  AnnouncementAudience,
  AnnouncementDTO,
  AppConfigVersionHistoryItemDTO,
  ApplicationConfigurationDTO,
  DestinationContentDTO,
  DestinationContentStatus,
  ItineraryUserState,
  PromptFeatureKey,
  PromptVersionDTO,
  ProviderInvoiceReconciliationDTO,
  ProviderPricingVersionDTO,
  ProviderUsageRecordDTO,
  ServiceHealthRecordDTO,
  SupportTicketPriority,
  SupportTicketStatus,
  TrackedProviderName,
  TrackedServiceCategory,
  UserUsageLimitOverrideDTO,
} from "../types/shared.js";
import { getUtcDateKey } from "../services/usageLimitService.js";
import {
  InMemoryPlannerRepository,
  type StoredItineraryRecord,
} from "./plannerRepository.js";

function makeDefaultUserState(): ItineraryUserState {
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
    updatedAt: new Date().toISOString(),
  };
}

export type EmailOtpVerifyResult =
  | "verified"
  | "not_found"
  | "expired"
  | "locked"
  | "mismatch";

export interface AdminAuthRecord {
  admin: AdminAccountDTO;
  passwordHash: string;
  mfaSecretEncrypted: string | null;
  passwordResetCodeHash: string | null;
  passwordResetExpiresAt: Date | null;
}

export interface AdminRepository {
  ensureDefaultSeedData(): Promise<void>;
  countAdmins(): Promise<number>;
  countActiveSuperAdmins(): Promise<number>;
  listRoles(): Promise<AdminRoleDefinitionDTO[]>;
  updateRolePermissions(
    roleSlug: AdminRoleSlug,
    permissions: AdminPermission[]
  ): Promise<AdminRoleDefinitionDTO | null>;
  findAdminByEmail(email: string): Promise<AdminAuthRecord | null>;
  findAdminById(adminId: string): Promise<AdminAuthRecord | null>;
  listAdmins(): Promise<AdminAccountDTO[]>;
  createAdminAccount(input: {
    adminId: string;
    email: string;
    name: string;
    passwordHash: string;
    roleSlug: AdminRoleSlug;
    extraPermissions: AdminPermission[];
    mfaSecretEncrypted?: string | null;
    mfaEnabled?: boolean;
  }): Promise<AdminAccountDTO>;
  updateAdminAccountRoleAndStatus(
    adminId: string,
    patch: {
      roleSlug?: AdminRoleSlug;
      extraPermissions?: AdminPermission[];
      isActive?: boolean;
    }
  ): Promise<AdminAccountDTO | null>;
  updateAdminMfaSecret(
    adminId: string,
    mfaSecretEncrypted: string | null,
    mfaEnabled: boolean
  ): Promise<AdminAccountDTO | null>;
  updateAdminEmail(
    currentEmail: string,
    nextEmail: string
  ): Promise<AdminAccountDTO | null>;
  recordAdminLastLogin(adminId: string): Promise<void>;
  initiateAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ adminId: string; email: string } | null>;
  confirmAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ adminId: string } | null>;

  createAdminSession(input: {
    sessionId: string;
    adminId: string;
    mfaVerified: boolean;
    deviceLabel: string;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<AdminSessionDTO>;
  getAdminSession(
    adminId: string,
    sessionId: string
  ): Promise<AdminSessionDTO | null>;
  verifyAdminSessionMfa(adminId: string, sessionId: string): Promise<boolean>;
  setAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    expiresAt: Date
  ): Promise<boolean>;
  verifyAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    maxAttempts: number
  ): Promise<EmailOtpVerifyResult>;
  revokeAdminSession(adminId: string, sessionId: string): Promise<boolean>;
  revokeAllAdminSessions(adminId: string): Promise<number>;
  listAdminSessions(
    adminId: string,
    currentSessionId?: string
  ): Promise<AdminSessionDTO[]>;

  appendAuditLog(input: {
    adminId: string;
    adminEmail: string;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    reason?: string | null;
    requestId?: string | null;
    outcome: "success" | "failure";
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
  }): Promise<AdminAuditLogDTO>;
  listAuditLogs(query: {
    action?: string;
    adminId?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminAuditLogDTO[]; total: number }>;

  isUserSuspended(userId: string): Promise<boolean>;
  getUserUsageLimitOverrides(
    userId: string
  ): Promise<UserUsageLimitOverrideDTO>;
  listUsers(query: {
    search?: string;
    verificationStatus?: "verified" | "unverified" | "all";
    accountStatus?: "active" | "suspended" | "deleted" | "all";
    registeredFrom?: string;
    registeredTo?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminUserSummaryDTO[]; total: number }>;
  getUserDetail(userId: string): Promise<AdminUserDetailDTO | null>;
  suspendUser(
    userId: string,
    adminId: string,
    reason: string
  ): Promise<AdminUserSummaryDTO | null>;
  restoreUser(userId: string): Promise<AdminUserSummaryDTO | null>;
  setUserUsageLimits(
    userId: string,
    limits: UserUsageLimitOverrideDTO
  ): Promise<AdminUserSummaryDTO | null>;

  listTripOperations(query: {
    search?: string;
    generationStatus?: string;
    lifecycleStatus?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminTripOperationRowDTO[]; total: number }>;
  listBackgroundJobs(query: {
    jobType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminBackgroundJobDTO[]; total: number }>;

  listDestinations(query?: {
    status?: DestinationContentStatus | "all";
    category?: string;
    featuredOnly?: boolean;
    search?: string;
  }): Promise<DestinationContentDTO[]>;
  getDestinationById(id: string): Promise<DestinationContentDTO | null>;
  upsertDestination(input: DestinationContentDTO): Promise<DestinationContentDTO>;
  updateDestinationStatus(
    id: string,
    status: DestinationContentStatus,
    adminId: string
  ): Promise<DestinationContentDTO | null>;

  listPrompts(feature?: PromptFeatureKey): Promise<PromptVersionDTO[]>;
  getPublishedPrompt(feature: PromptFeatureKey): Promise<PromptVersionDTO | null>;
  createPromptDraft(input: {
    feature: PromptFeatureKey;
    version: string;
    title: string;
    editableGuidance: string;
    immutableSecurityNotice: string;
    changeNote: string;
    createdByAdminId: string;
  }): Promise<PromptVersionDTO>;
  publishPrompt(
    promptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null>;
  rollbackPrompt(
    feature: PromptFeatureKey,
    targetPromptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null>;

  getApplicationConfig(): Promise<ApplicationConfigurationDTO>;
  updateApplicationConfig(
    patch: Partial<ApplicationConfigurationDTO>,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO>;
  listConfigHistory(): Promise<AppConfigVersionHistoryItemDTO[]>;
  rollbackApplicationConfig(
    targetVersion: number,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO | null>;

  listPricingCatalog(): Promise<ProviderPricingVersionDTO[]>;
  createPricingVersion(
    input: Omit<ProviderPricingVersionDTO, "pricingId" | "createdAt">
  ): Promise<ProviderPricingVersionDTO>;
  recordProviderUsage(input: {
    provider: TrackedProviderName;
    service: TrackedServiceCategory;
    feature: string;
    userId?: string | null;
    requestQuantity?: number;
    inputTokens?: number;
    outputTokens?: number;
    status: "success" | "failure";
    latencyMs: number;
  }): Promise<ProviderUsageRecordDTO>;
  listProviderUsage(query: {
    provider?: TrackedProviderName;
    service?: TrackedServiceCategory;
    feature?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
  }): Promise<ProviderUsageRecordDTO[]>;
  getSpendTotals(
    utcDateKey: string,
    utcMonthKey: string
  ): Promise<{ dailySpendUsd: number; monthlySpendUsd: number }>;
  createInvoiceReconciliation(input: {
    provider: TrackedProviderName;
    billingPeriod: string;
    actualBilledUsd: number;
    invoiceReference: string;
    notes: string;
    recordedByAdminId: string;
  }): Promise<ProviderInvoiceReconciliationDTO>;
  listInvoiceReconciliations(): Promise<ProviderInvoiceReconciliationDTO[]>;

  listAdminSupportTickets(query: {
    status?: SupportTicketStatus | "all";
    priority?: SupportTicketPriority | "all";
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminSupportTicketDetailDTO[]; total: number }>;
  getAdminSupportTicket(
    ticketId: string
  ): Promise<AdminSupportTicketDetailDTO | null>;
  updateAdminSupportTicket(
    ticketId: string,
    patch: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      assignedAdminId?: string | null;
      reply?: { authorLabel: string; body: string };
      internalNote?: { adminId: string; body: string };
    }
  ): Promise<AdminSupportTicketDetailDTO | null>;

  listAnnouncements(): Promise<AnnouncementDTO[]>;
  createAnnouncement(input: {
    title: string;
    body: string;
    audience: AnnouncementAudience;
    scheduledFor: string | null;
    testModeOnly: boolean;
    createdByAdminId: string;
  }): Promise<AnnouncementDTO>;
  getAnnouncementEligibleRecipients(
    audience: AnnouncementAudience
  ): Promise<{ userIds: string[]; pushTokens: string[] }>;
  markAnnouncementSent(
    announcementId: string,
    eligibleRecipientCount: number,
    deliveredCount: number
  ): Promise<AnnouncementDTO | null>;
  cancelAnnouncement(announcementId: string): Promise<AnnouncementDTO | null>;

  recordAnalyticsEvent(input: {
    eventName: AnalyticsEventName;
    userId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<AnalyticsEventDTO>;
  getAnalyticsSummary(rangeDays: number): Promise<{
    rangeDays: number;
    totalEvents: number;
    countsByEvent: Record<string, number>;
    uniqueTrackedUsers: number;
    popularDestinations: { name: string; count: number }[];
    transportBreakdown: Record<string, number>;
  }>;

  getDashboardMetrics(
    rangeDays: number,
    runtimeInputs: {
      aiConfigured: boolean;
      geoProviderName: string;
      weatherProviderName: string;
    }
  ): Promise<AdminDashboardMetricsDTO>;
  getSystemHealth(runtimeInputs: {
    aiConfigured: boolean;
    geoProviderName: string;
    weatherProviderName: string;
  }): Promise<ServiceHealthRecordDTO[]>;
}

export class InMemoryAdminRepository implements AdminRepository {
  private readonly planner?: InMemoryPlannerRepository;
  private seeded = false;
  readonly roles = new Map<AdminRoleSlug, AdminRoleDefinitionDTO>();
  readonly admins = new Map<
    string,
    {
      admin: AdminAccountDTO;
      passwordHash: string;
      mfaSecretEncrypted: string | null;
      passwordResetCodeHash: string | null;
      passwordResetExpiresAt: Date | null;
    }
  >();
  readonly adminSessions = new Map<
    string,
    AdminSessionDTO & {
      revokedAt: Date | null;
      emailOtpHash: string | null;
      emailOtpExpiresAt: Date | null;
      emailOtpAttempts: number;
    }
  >();
  readonly auditLogs: AdminAuditLogDTO[] = [];
  appConfig: ApplicationConfigurationDTO =
    createDefaultApplicationConfiguration();
  readonly configHistory: AppConfigVersionHistoryItemDTO[] = [];
  readonly destinations = new Map<string, DestinationContentDTO>();
  readonly prompts = new Map<string, PromptVersionDTO>();
  readonly pricingCatalog: ProviderPricingVersionDTO[] = [];
  readonly providerUsage: (ProviderUsageRecordDTO & {
    dateKey: string;
    monthKey: string;
  })[] = [];
  readonly invoiceReconciliations: ProviderInvoiceReconciliationDTO[] = [];
  readonly announcements = new Map<string, AnnouncementDTO>();
  readonly analyticsEvents: (AnalyticsEventDTO & { dateKey: string })[] = [];
  readonly ticketAdminExtras = new Map<
    string,
    {
      priority: SupportTicketPriority;
      assignedAdminId: string | null;
      replies: NonNullable<AdminSupportTicketDetailDTO["replies"]>;
      internalNotes: AdminSupportTicketDetailDTO["internalNotes"];
    }
  >();

  constructor(planner?: InMemoryPlannerRepository) {
    this.planner = planner;
  }

  async ensureDefaultSeedData(): Promise<void> {
    if (this.seeded) return;
    this.seeded = true;
    const now = new Date().toISOString();
    for (const r of DEFAULT_ADMIN_ROLES) {
      this.roles.set(r.roleSlug, {
        ...r,
        permissions: [...r.permissions],
        updatedAt: now,
      });
    }
    for (const dest of createDefaultCuratedDestinations()) {
      this.destinations.set(dest.id, dest);
    }
    for (const p of createDefaultPromptVersions()) {
      this.prompts.set(p.promptId, p);
    }
    if (this.pricingCatalog.length === 0) {
      this.pricingCatalog.push(...createDefaultPricingCatalog());
    }
    if (this.configHistory.length === 0) {
      this.configHistory.push({
        versionId: "cfgv-1",
        configVersion: 1,
        snapshot: structuredClone(this.appConfig),
        changeNote: "Initial baseline configuration.",
        changedByAdminId: null,
        createdAt: now,
      });
    }
  }

  private refreshAdminPermissions(entry: {
    admin: AdminAccountDTO;
  }): AdminAccountDTO {
    const rolesList = Array.from(this.roles.values());
    const updated = {
      ...entry.admin,
      effectivePermissions: resolveAdminEffectivePermissions(
        entry.admin.roleSlug,
        entry.admin.extraPermissions,
        rolesList
      ),
    };
    return structuredClone(updated);
  }

  async countAdmins(): Promise<number> {
    return this.admins.size;
  }

  async countActiveSuperAdmins(): Promise<number> {
    let count = 0;
    for (const entry of this.admins.values()) {
      if (entry.admin.isActive && entry.admin.roleSlug === "super_admin") {
        count += 1;
      }
    }
    return count;
  }

  async listRoles(): Promise<AdminRoleDefinitionDTO[]> {
    await this.ensureDefaultSeedData();
    return Array.from(this.roles.values()).map((r) => structuredClone(r));
  }

  async updateRolePermissions(
    roleSlug: AdminRoleSlug,
    permissions: AdminPermission[]
  ): Promise<AdminRoleDefinitionDTO | null> {
    await this.ensureDefaultSeedData();
    const existing = this.roles.get(roleSlug);
    if (!existing) return null;
    existing.permissions = Array.from(new Set(permissions));
    existing.updatedAt = new Date().toISOString();
    return structuredClone(existing);
  }

  async findAdminByEmail(email: string): Promise<AdminAuthRecord | null> {
    await this.ensureDefaultSeedData();
    const norm = email.trim().toLowerCase();
    for (const entry of this.admins.values()) {
      if (entry.admin.email.toLowerCase() === norm) {
        return {
          admin: this.refreshAdminPermissions(entry),
          passwordHash: entry.passwordHash,
          mfaSecretEncrypted: entry.mfaSecretEncrypted,
          passwordResetCodeHash: entry.passwordResetCodeHash,
          passwordResetExpiresAt: entry.passwordResetExpiresAt,
        };
      }
    }
    return null;
  }

  async findAdminById(adminId: string): Promise<AdminAuthRecord | null> {
    await this.ensureDefaultSeedData();
    const entry = this.admins.get(adminId);
    if (!entry) return null;
    return {
      admin: this.refreshAdminPermissions(entry),
      passwordHash: entry.passwordHash,
      mfaSecretEncrypted: entry.mfaSecretEncrypted,
      passwordResetCodeHash: entry.passwordResetCodeHash,
      passwordResetExpiresAt: entry.passwordResetExpiresAt,
    };
  }

  async listAdmins(): Promise<AdminAccountDTO[]> {
    await this.ensureDefaultSeedData();
    return Array.from(this.admins.values()).map((e) =>
      this.refreshAdminPermissions(e)
    );
  }

  async createAdminAccount(input: {
    adminId: string;
    email: string;
    name: string;
    passwordHash: string;
    roleSlug: AdminRoleSlug;
    extraPermissions: AdminPermission[];
    mfaSecretEncrypted?: string | null;
    mfaEnabled?: boolean;
  }): Promise<AdminAccountDTO> {
    await this.ensureDefaultSeedData();
    const now = new Date().toISOString();
    const rolesList = Array.from(this.roles.values());
    const admin: AdminAccountDTO = {
      adminId: input.adminId,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      roleSlug: input.roleSlug,
      extraPermissions: [...input.extraPermissions],
      effectivePermissions: resolveAdminEffectivePermissions(
        input.roleSlug,
        input.extraPermissions,
        rolesList
      ),
      mfaEnabled: Boolean(input.mfaEnabled),
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.admins.set(admin.adminId, {
      admin,
      passwordHash: input.passwordHash,
      mfaSecretEncrypted: input.mfaSecretEncrypted ?? null,
      passwordResetCodeHash: null,
      passwordResetExpiresAt: null,
    });
    return structuredClone(admin);
  }

  async updateAdminAccountRoleAndStatus(
    adminId: string,
    patch: {
      roleSlug?: AdminRoleSlug;
      extraPermissions?: AdminPermission[];
      isActive?: boolean;
    }
  ): Promise<AdminAccountDTO | null> {
    await this.ensureDefaultSeedData();
    const entry = this.admins.get(adminId);
    if (!entry) return null;
    if (patch.roleSlug !== undefined) entry.admin.roleSlug = patch.roleSlug;
    if (patch.extraPermissions !== undefined) {
      entry.admin.extraPermissions = [...patch.extraPermissions];
    }
    if (patch.isActive !== undefined) entry.admin.isActive = patch.isActive;
    entry.admin.updatedAt = new Date().toISOString();
    if (!entry.admin.isActive) {
      await this.revokeAllAdminSessions(adminId);
    }
    return this.refreshAdminPermissions(entry);
  }

  async updateAdminMfaSecret(
    adminId: string,
    mfaSecretEncrypted: string | null,
    mfaEnabled: boolean
  ): Promise<AdminAccountDTO | null> {
    const entry = this.admins.get(adminId);
    if (!entry) return null;
    entry.mfaSecretEncrypted = mfaSecretEncrypted;
    entry.admin.mfaEnabled = mfaEnabled;
    entry.admin.updatedAt = new Date().toISOString();
    return this.refreshAdminPermissions(entry);
  }

  async updateAdminEmail(
    currentEmail: string,
    nextEmail: string
  ): Promise<AdminAccountDTO | null> {
    const cur = currentEmail.trim().toLowerCase();
    const next = nextEmail.trim().toLowerCase();
    let targetId: string | null = null;
    for (const [id, entry] of this.admins.entries()) {
      const e = entry.admin.email.toLowerCase();
      if (e === next && e !== cur) {
        throw new Error(`Administrator email '${next}' is already in use.`);
      }
      if (e === cur) targetId = id;
    }
    if (!targetId) return null;
    const target = this.admins.get(targetId)!;
    target.admin.email = next;
    target.admin.updatedAt = new Date().toISOString();
    await this.revokeAllAdminSessions(target.admin.adminId);
    return this.refreshAdminPermissions(target);
  }

  async recordAdminLastLogin(adminId: string): Promise<void> {
    const entry = this.admins.get(adminId);
    if (entry) {
      entry.admin.lastLoginAt = new Date().toISOString();
    }
  }

  async initiateAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ adminId: string; email: string } | null> {
    const norm = email.trim().toLowerCase();
    for (const entry of this.admins.values()) {
      if (entry.admin.email.toLowerCase() === norm && entry.admin.isActive) {
        entry.passwordResetCodeHash = resetCodeHash;
        entry.passwordResetExpiresAt = expiresAt;
        return { adminId: entry.admin.adminId, email: entry.admin.email };
      }
    }
    return null;
  }

  async confirmAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ adminId: string } | null> {
    const norm = email.trim().toLowerCase();
    for (const entry of this.admins.values()) {
      if (entry.admin.email.toLowerCase() === norm && entry.admin.isActive) {
        if (
          !entry.passwordResetCodeHash ||
          !entry.passwordResetExpiresAt ||
          entry.passwordResetExpiresAt.getTime() <= Date.now()
        ) {
          return null;
        }
        const a = Buffer.from(entry.passwordResetCodeHash);
        const b = Buffer.from(resetCodeHash);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return null;
        }
        entry.passwordHash = nextPasswordHash;
        entry.passwordResetCodeHash = null;
        entry.passwordResetExpiresAt = null;
        entry.admin.updatedAt = new Date().toISOString();
        await this.revokeAllAdminSessions(entry.admin.adminId);
        return { adminId: entry.admin.adminId };
      }
    }
    return null;
  }

  async createAdminSession(input: {
    sessionId: string;
    adminId: string;
    mfaVerified: boolean;
    deviceLabel: string;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<AdminSessionDTO> {
    const sess = {
      sessionId: input.sessionId,
      adminId: input.adminId,
      mfaVerified: input.mfaVerified,
      deviceLabel: input.deviceLabel,
      ipAddress: input.ipAddress,
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresAt.toISOString(),
      isCurrent: true,
      isRevoked: false,
      revokedAt: null as Date | null,
      emailOtpHash: null as string | null,
      emailOtpExpiresAt: null as Date | null,
      emailOtpAttempts: 0,
    };
    this.adminSessions.set(input.sessionId, sess);
    const {
      revokedAt: _r,
      emailOtpHash: _h,
      emailOtpExpiresAt: _e,
      emailOtpAttempts: _a,
      ...dto
    } = sess;
    return structuredClone(dto);
  }

  async getAdminSession(
    adminId: string,
    sessionId: string
  ): Promise<AdminSessionDTO | null> {
    const s = this.adminSessions.get(sessionId);
    if (!s || s.adminId !== adminId || s.revokedAt) return null;
    if (Date.parse(s.expiresAt) <= Date.now()) return null;
    const {
      revokedAt: _r,
      emailOtpHash: _h,
      emailOtpExpiresAt: _e,
      emailOtpAttempts: _a,
      ...dto
    } = s;
    return structuredClone(dto);
  }

  async verifyAdminSessionMfa(
    adminId: string,
    sessionId: string
  ): Promise<boolean> {
    const s = this.adminSessions.get(sessionId);
    if (!s || s.adminId !== adminId || s.revokedAt) return false;
    s.mfaVerified = true;
    return true;
  }

  async setAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    expiresAt: Date
  ): Promise<boolean> {
    const s = this.adminSessions.get(sessionId);
    if (!s || s.adminId !== adminId || s.revokedAt) return false;
    s.emailOtpHash = otpHash;
    s.emailOtpExpiresAt = expiresAt;
    s.emailOtpAttempts = 0;
    return true;
  }

  async verifyAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    maxAttempts: number
  ): Promise<EmailOtpVerifyResult> {
    const s = this.adminSessions.get(sessionId);
    if (!s || s.adminId !== adminId || s.revokedAt || Date.parse(s.expiresAt) <= Date.now()) {
      return "not_found";
    }
    if (s.emailOtpAttempts >= maxAttempts) {
      return "locked";
    }
    if (!s.emailOtpHash || !s.emailOtpExpiresAt || s.emailOtpExpiresAt.getTime() <= Date.now()) {
      return "expired";
    }
    const a = Buffer.from(s.emailOtpHash);
    const b = Buffer.from(otpHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      s.emailOtpAttempts += 1;
      return s.emailOtpAttempts >= maxAttempts ? "locked" : "mismatch";
    }
    s.mfaVerified = true;
    s.emailOtpHash = null;
    s.emailOtpExpiresAt = null;
    s.emailOtpAttempts = 0;
    return "verified";
  }

  async revokeAdminSession(
    adminId: string,
    sessionId: string
  ): Promise<boolean> {
    const s = this.adminSessions.get(sessionId);
    if (!s || s.adminId !== adminId || s.revokedAt) return false;
    s.revokedAt = new Date();
    s.isRevoked = true;
    return true;
  }

  async revokeAllAdminSessions(adminId: string): Promise<number> {
    let count = 0;
    const now = new Date();
    for (const s of this.adminSessions.values()) {
      if (s.adminId === adminId && !s.revokedAt) {
        s.revokedAt = now;
        s.isRevoked = true;
        count += 1;
      }
    }
    return count;
  }

  async listAdminSessions(
    adminId: string,
    currentSessionId?: string
  ): Promise<AdminSessionDTO[]> {
    const now = Date.now();
    return Array.from(this.adminSessions.values())
      .filter(
        (s) =>
          s.adminId === adminId && !s.revokedAt && Date.parse(s.expiresAt) > now
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(({
        revokedAt: _r,
        emailOtpHash: _h,
        emailOtpExpiresAt: _e,
        emailOtpAttempts: _a,
        ...dto
      }) => ({
        ...structuredClone(dto),
        isCurrent: Boolean(currentSessionId && dto.sessionId === currentSessionId),
      }));
  }

  async appendAuditLog(input: {
    adminId: string;
    adminEmail: string;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    reason?: string | null;
    requestId?: string | null;
    outcome: "success" | "failure";
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
  }): Promise<AdminAuditLogDTO> {
    const log: AdminAuditLogDTO = {
      auditId: `aud-${crypto.randomUUID().slice(0, 12)}`,
      adminId: input.adminId,
      adminEmail: input.adminEmail,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      reason: input.reason ?? null,
      requestId: input.requestId ?? null,
      outcome: input.outcome,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.unshift(log);
    return structuredClone(log);
  }

  async listAuditLogs(query: {
    action?: string;
    adminId?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminAuditLogDTO[]; total: number }> {
    const filtered = this.auditLogs.filter((l) => {
      if (query.action && !l.action.includes(query.action)) return false;
      if (query.adminId && l.adminId !== query.adminId) return false;
      if (query.resourceType && l.resourceType !== query.resourceType)
        return false;
      return true;
    });
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return {
      items: filtered.slice(offset, offset + limit).map((x) => structuredClone(x)),
      total: filtered.length,
    };
  }

  async isUserSuspended(userId: string): Promise<boolean> {
    const p = this.planner?.userProfiles.get(userId) as
      | (Record<string, unknown> & { isSuspended?: boolean })
      | undefined;
    return Boolean(p?.isSuspended);
  }

  async getUserUsageLimitOverrides(
    userId: string
  ): Promise<UserUsageLimitOverrideDTO> {
    const p = this.planner?.userProfiles.get(userId) as
      | (Record<string, unknown> & {
          usageLimitOverrides?: UserUsageLimitOverrideDTO;
        })
      | undefined;
    return (
      p?.usageLimitOverrides ?? {
        dailyGenerationLimit: null,
        dailyAssistantLimit: null,
      }
    );
  }

  private buildUserSummary(userId: string): AdminUserSummaryDTO | null {
    const p = this.planner?.userProfiles.get(userId) as
      | (Record<string, unknown> & {
          userId: string;
          displayName: string;
          email: string;
          emailVerified: boolean;
          authMethod: AdminUserSummaryDTO["authMethod"];
          isSuspended?: boolean;
          suspendedAt?: string | null;
          suspendedReason?: string | null;
          usageLimitOverrides?: UserUsageLimitOverrideDTO;
          createdAt: string;
          updatedAt: string;
        })
      | undefined;
    if (!p) return null;
    const tripCount = Array.from(this.planner!.itineraries.values()).filter(
      (i) => i.userId === userId
    ).length;
    const aiRequestCount = this.planner!.usage.filter(
      (u) => u.userId === userId
    ).length;
    const supportTicketCount = (this.planner!.supportTickets.get(userId) ?? [])
      .length;
    return {
      userId: p.userId,
      displayName: p.displayName,
      email: p.email,
      emailVerified: Boolean(p.emailVerified),
      authMethod: p.authMethod,
      isSuspended: Boolean(p.isSuspended),
      suspendedAt: p.suspendedAt ?? null,
      suspendedReason: p.suspendedReason ?? null,
      deletionStatus: "none",
      usageLimitOverrides: p.usageLimitOverrides ?? {
        dailyGenerationLimit: null,
        dailyAssistantLimit: null,
      },
      tripCount,
      aiRequestCount,
      supportTicketCount,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  async listUsers(query: {
    search?: string;
    verificationStatus?: "verified" | "unverified" | "all";
    accountStatus?: "active" | "suspended" | "deleted" | "all";
    registeredFrom?: string;
    registeredTo?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminUserSummaryDTO[]; total: number }> {
    if (!this.planner) return { items: [], total: 0 };
    const q = query.search?.trim().toLowerCase() || "";
    const all = Array.from(this.planner.userProfiles.keys())
      .map((uid) => this.buildUserSummary(uid)!)
      .filter((u) => {
        if (
          q &&
          !u.email.toLowerCase().includes(q) &&
          !u.displayName.toLowerCase().includes(q) &&
          !u.userId.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (query.verificationStatus === "verified" && !u.emailVerified)
          return false;
        if (query.verificationStatus === "unverified" && u.emailVerified)
          return false;
        if (query.accountStatus === "active" && u.isSuspended) return false;
        if (query.accountStatus === "suspended" && !u.isSuspended)
          return false;
        if (query.accountStatus === "deleted") return false;
        if (
          query.registeredFrom &&
          Date.parse(u.createdAt) < Date.parse(query.registeredFrom)
        ) {
          return false;
        }
        if (
          query.registeredTo &&
          Date.parse(u.createdAt) > Date.parse(query.registeredTo)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const offset = (page - 1) * limit;
    return {
      items: all.slice(offset, offset + limit),
      total: all.length,
    };
  }

  async getUserDetail(userId: string): Promise<AdminUserDetailDTO | null> {
    if (!this.planner) return null;
    const summary = this.buildUserSummary(userId);
    if (!summary) return null;
    const p = this.planner.userProfiles.get(userId)!;
    const recs = await this.planner.listItinerariesByUser(userId);
    const stateMap = await this.planner.getUserStatesByItineraryIds(
      userId,
      recs.map((r) => r.id)
    );
    const financeMap = await this.planner.getTripFinanceStatesByItineraryIds(
      userId,
      recs
    );
    const summaries = recs.map((r) =>
      buildManagedTripSummary({
        record: r,
        userState: stateMap.get(r.id) ?? makeDefaultUserState(),
        financeState: financeMap.get(r.id),
      })
    );
    const tripStats = computeTravelStatistics(summaries, {
      records: recs,
      stateMap,
      financeMap,
    });
    const usage = this.planner.usage.filter((u) => u.userId === userId);
    let estUsd = 0;
    let hasCost = false;
    for (const u of usage) {
      if (u.estimatedCostUsd !== null) {
        estUsd += u.estimatedCostUsd;
        hasCost = true;
      }
    }
    const tickets = await this.planner.listSupportTickets(userId);
    const sessions = await this.planner.listUserSessions(userId);
    return {
      ...summary,
      defaultDepartureCity: p.defaultDepartureCity ?? null,
      tripStats,
      aiUsage: {
        totalRequests: usage.length,
        totalInputTokens: usage.reduce((s, u) => s + u.inputTokens, 0),
        totalOutputTokens: usage.reduce((s, u) => s + u.outputTokens, 0),
        estimatedCostUsd: hasCost ? Number(estUsd.toFixed(6)) : null,
      },
      supportTickets: tickets,
      activeSessionCount: sessions.length,
    };
  }

  async suspendUser(
    userId: string,
    adminId: string,
    reason: string
  ): Promise<AdminUserSummaryDTO | null> {
    if (!this.planner) return null;
    const p = this.planner.userProfiles.get(userId) as
      | (Record<string, unknown> & {
          isSuspended?: boolean;
          suspendedAt?: string | null;
          suspendedReason?: string | null;
          suspendedByAdminId?: string | null;
          updatedAt: string;
        })
      | undefined;
    if (!p) return null;
    p.isSuspended = true;
    p.suspendedAt = new Date().toISOString();
    p.suspendedReason = reason;
    p.suspendedByAdminId = adminId;
    p.updatedAt = new Date().toISOString();
    await this.planner.revokeAllUserSessions(userId);
    return this.buildUserSummary(userId);
  }

  async restoreUser(userId: string): Promise<AdminUserSummaryDTO | null> {
    if (!this.planner) return null;
    const p = this.planner.userProfiles.get(userId) as
      | (Record<string, unknown> & {
          isSuspended?: boolean;
          suspendedAt?: string | null;
          suspendedReason?: string | null;
          suspendedByAdminId?: string | null;
          updatedAt: string;
        })
      | undefined;
    if (!p) return null;
    p.isSuspended = false;
    p.suspendedAt = null;
    p.suspendedReason = null;
    p.suspendedByAdminId = null;
    p.updatedAt = new Date().toISOString();
    return this.buildUserSummary(userId);
  }

  async setUserUsageLimits(
    userId: string,
    limits: UserUsageLimitOverrideDTO
  ): Promise<AdminUserSummaryDTO | null> {
    if (!this.planner) return null;
    const p = this.planner.userProfiles.get(userId) as
      | (Record<string, unknown> & {
          usageLimitOverrides?: UserUsageLimitOverrideDTO;
          updatedAt: string;
        })
      | undefined;
    if (!p) return null;
    p.usageLimitOverrides = { ...limits };
    p.updatedAt = new Date().toISOString();
    return this.buildUserSummary(userId);
  }

  async listTripOperations(query: {
    search?: string;
    generationStatus?: string;
    lifecycleStatus?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminTripOperationRowDTO[]; total: number }> {
    if (!this.planner) return { items: [], total: 0 };
    const rows: AdminTripOperationRowDTO[] = [];
    const seenItinIds = new Set<string>();
    const usageByJob = new Map(
      this.planner.usage
        .filter((u) => u.jobId)
        .map((u) => [u.jobId!, u])
    );

    for (const job of this.planner.jobs.values()) {
      const rec = job.itineraryId
        ? this.planner.itineraries.get(job.itineraryId)
        : undefined;
      if (rec) seenItinIds.add(rec.id);
      const userState = rec
        ? await this.planner.getItineraryUserState(rec.userId, rec.id)
        : null;
      const usage = usageByJob.get(job.jobId);
      rows.push({
        tripId: rec?.id ?? null,
        jobId: job.jobId,
        userId: job.userId,
        title:
          rec?.itinerary.title ??
          `Trip to ${job.tripRequest.destinations.map((d) => d.name).join(", ") || "Discovery"}`,
        lifecycleStatus: userState?.lifecycleStatus ?? null,
        generationStatus: job.status,
        durationDays:
          rec?.itinerary.totalDurationDays ?? job.tripRequest.dates.computedDays,
        providerModel: rec?.providerModel ?? usage?.providerModel ?? "gemini-2.5-flash",
        latencyMs: usage?.latencyMs ?? null,
        inputTokens: usage?.inputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        estimatedCostUsd: usage?.estimatedCostUsd ?? null,
        sanitizedError: job.error?.message ?? null,
        retryable: job.status === "failed" && Boolean(job.error?.retryable ?? true),
        createdAt: job.createdAt.toISOString(),
      });
    }

    for (const rec of this.planner.itineraries.values()) {
      if (seenItinIds.has(rec.id)) continue;
      const userState = await this.planner.getItineraryUserState(
        rec.userId,
        rec.id
      );
      rows.push({
        tripId: rec.id,
        jobId: null,
        userId: rec.userId,
        title: rec.itinerary.title,
        lifecycleStatus: userState.lifecycleStatus ?? "planned",
        generationStatus: "completed_no_job",
        durationDays: rec.itinerary.totalDurationDays,
        providerModel: rec.providerModel,
        latencyMs: null,
        inputTokens: null,
        outputTokens: null,
        estimatedCostUsd: null,
        sanitizedError: null,
        retryable: false,
        createdAt: rec.createdAt.toISOString(),
      });
    }

    const q = query.search?.trim().toLowerCase() || "";
    const filtered = rows
      .filter((r) => {
        if (
          q &&
          !r.title.toLowerCase().includes(q) &&
          !r.userId.toLowerCase().includes(q) &&
          !(r.tripId ?? "").toLowerCase().includes(q) &&
          !(r.jobId ?? "").toLowerCase().includes(q)
        ) {
          return false;
        }
        if (
          query.generationStatus &&
          query.generationStatus !== "all" &&
          r.generationStatus !== query.generationStatus
        ) {
          return false;
        }
        if (
          query.lifecycleStatus &&
          query.lifecycleStatus !== "all" &&
          r.lifecycleStatus !== query.lifecycleStatus
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
    };
  }

  async listBackgroundJobs(query: {
    jobType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminBackgroundJobDTO[]; total: number }> {
    const items: AdminBackgroundJobDTO[] = [];
    if (this.planner) {
      for (const job of this.planner.jobs.values()) {
        const mappedStatus =
          job.status === "preparing_context" ||
          job.status === "generating" ||
          job.status === "validating"
            ? "running"
            : job.status;
        items.push({
          jobId: job.jobId,
          jobType: "itinerary_generation",
          userId: job.userId,
          status: mappedStatus,
          stageLabel: job.stageLabel,
          attempt: job.attempt,
          maxAttempts: job.maxAttempts,
          sanitizedError: job.error?.message ?? null,
          retryable: mappedStatus === "failed",
          createdAt: job.createdAt.toISOString(),
          updatedAt: job.updatedAt.toISOString(),
        });
      }
      for (const exp of this.planner.dataExports.values()) {
        items.push({
          jobId: exp.exportMeta.exportId,
          jobType: "data_export",
          userId: exp.userId,
          status: "completed",
          stageLabel: "JSON personal export ready",
          attempt: 1,
          maxAttempts: 1,
          sanitizedError: null,
          retryable: false,
          createdAt: exp.exportMeta.createdAt,
          updatedAt: exp.exportMeta.createdAt,
        });
      }
    }
    const filtered = items
      .filter((j) => {
        if (query.jobType && query.jobType !== "all" && j.jobType !== query.jobType)
          return false;
        if (query.status && query.status !== "all" && j.status !== query.status)
          return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
    };
  }

  async listDestinations(query?: {
    status?: DestinationContentStatus | "all";
    category?: string;
    featuredOnly?: boolean;
    search?: string;
  }): Promise<DestinationContentDTO[]> {
    await this.ensureDefaultSeedData();
    const q = query?.search?.trim().toLowerCase() || "";
    return Array.from(this.destinations.values())
      .filter((d) => {
        if (query?.status && query.status !== "all" && d.status !== query.status)
          return false;
        if (
          query?.category &&
          query.category !== "All" &&
          !d.categories.includes(query.category)
        ) {
          return false;
        }
        if (query?.featuredOnly && !d.isFeatured) return false;
        if (
          q &&
          !d.name.toLowerCase().includes(q) &&
          !d.stateOrRegion.toLowerCase().includes(q) &&
          !d.region.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.displayPriority - b.displayPriority)
      .map((d) => structuredClone(d));
  }

  async getDestinationById(id: string): Promise<DestinationContentDTO | null> {
    await this.ensureDefaultSeedData();
    const d = this.destinations.get(id);
    return d ? structuredClone(d) : null;
  }

  async upsertDestination(
    input: DestinationContentDTO
  ): Promise<DestinationContentDTO> {
    await this.ensureDefaultSeedData();
    this.destinations.set(input.id, structuredClone(input));
    return structuredClone(input);
  }

  async updateDestinationStatus(
    id: string,
    status: DestinationContentStatus,
    adminId: string
  ): Promise<DestinationContentDTO | null> {
    await this.ensureDefaultSeedData();
    const d = this.destinations.get(id);
    if (!d) return null;
    d.status = status;
    d.updatedByAdminId = adminId;
    d.updatedAt = new Date().toISOString();
    if (status === "published") {
      d.verifiedAt = new Date().toISOString();
    }
    return structuredClone(d);
  }

  async listPrompts(feature?: PromptFeatureKey): Promise<PromptVersionDTO[]> {
    await this.ensureDefaultSeedData();
    return Array.from(this.prompts.values())
      .filter((p) => !feature || p.feature === feature)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => structuredClone(p));
  }

  async getPublishedPrompt(
    feature: PromptFeatureKey
  ): Promise<PromptVersionDTO | null> {
    await this.ensureDefaultSeedData();
    for (const p of this.prompts.values()) {
      if (p.feature === feature && p.status === "published") {
        return structuredClone(p);
      }
    }
    return null;
  }

  async createPromptDraft(input: {
    feature: PromptFeatureKey;
    version: string;
    title: string;
    editableGuidance: string;
    immutableSecurityNotice: string;
    changeNote: string;
    createdByAdminId: string;
  }): Promise<PromptVersionDTO> {
    await this.ensureDefaultSeedData();
    const now = new Date().toISOString();
    const dto: PromptVersionDTO = {
      promptId: `prompt-${input.feature}-${crypto.randomUUID().slice(0, 8)}`,
      feature: input.feature,
      version: input.version,
      title: input.title,
      editableGuidance: input.editableGuidance,
      immutableSecurityNotice: input.immutableSecurityNotice,
      status: "draft",
      changeNote: input.changeNote,
      createdByAdminId: input.createdByAdminId,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.prompts.set(dto.promptId, dto);
    return structuredClone(dto);
  }

  async publishPrompt(
    promptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null> {
    await this.ensureDefaultSeedData();
    const target = this.prompts.get(promptId);
    if (!target) return null;
    const now = new Date().toISOString();
    for (const p of this.prompts.values()) {
      if (p.feature === target.feature && p.status === "published") {
        p.status = "archived";
        p.updatedAt = now;
      }
    }
    target.status = "published";
    target.publishedAt = now;
    target.createdByAdminId = adminId;
    target.updatedAt = now;
    return structuredClone(target);
  }

  async rollbackPrompt(
    feature: PromptFeatureKey,
    targetPromptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null> {
    const target = this.prompts.get(targetPromptId);
    if (!target || target.feature !== feature) return null;
    return this.publishPrompt(targetPromptId, adminId);
  }

  async getApplicationConfig(): Promise<ApplicationConfigurationDTO> {
    await this.ensureDefaultSeedData();
    return structuredClone(this.appConfig);
  }

  async updateApplicationConfig(
    patch: Partial<ApplicationConfigurationDTO>,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO> {
    await this.ensureDefaultSeedData();
    const now = new Date().toISOString();
    const nextConfig: ApplicationConfigurationDTO = {
      ...this.appConfig,
      ...patch,
      featureFlags: {
        ...this.appConfig.featureFlags,
        ...(patch.featureFlags ?? {}),
      },
      costControls: {
        ...this.appConfig.costControls,
        ...(patch.costControls ?? {}),
      },
      configVersion: this.appConfig.configVersion + 1,
      updatedByAdminId: adminId,
      updatedAt: now,
    };
    this.appConfig = nextConfig;
    this.configHistory.unshift({
      versionId: `cfgv-${nextConfig.configVersion}`,
      configVersion: nextConfig.configVersion,
      snapshot: structuredClone(nextConfig),
      changeNote,
      changedByAdminId: adminId,
      createdAt: now,
    });
    return structuredClone(nextConfig);
  }

  async listConfigHistory(): Promise<AppConfigVersionHistoryItemDTO[]> {
    await this.ensureDefaultSeedData();
    return this.configHistory.map((h) => structuredClone(h));
  }

  async rollbackApplicationConfig(
    targetVersion: number,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO | null> {
    await this.ensureDefaultSeedData();
    const found = this.configHistory.find(
      (h) => h.configVersion === targetVersion
    );
    if (!found) return null;
    return this.updateApplicationConfig(
      {
        ...found.snapshot,
      },
      adminId,
      changeNote || `Rollback to version ${targetVersion}`
    );
  }

  async listPricingCatalog(): Promise<ProviderPricingVersionDTO[]> {
    await this.ensureDefaultSeedData();
    return [...this.pricingCatalog]
      .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))
      .map((p) => structuredClone(p));
  }

  async createPricingVersion(
    input: Omit<ProviderPricingVersionDTO, "pricingId" | "createdAt">
  ): Promise<ProviderPricingVersionDTO> {
    await this.ensureDefaultSeedData();
    const created: ProviderPricingVersionDTO = {
      ...input,
      pricingId: `price-${crypto.randomUUID().slice(0, 10)}`,
      createdAt: new Date().toISOString(),
    };
    this.pricingCatalog.push(created);
    return structuredClone(created);
  }

  async recordProviderUsage(input: {
    provider: TrackedProviderName;
    service: TrackedServiceCategory;
    feature: string;
    userId?: string | null;
    requestQuantity?: number;
    inputTokens?: number;
    outputTokens?: number;
    status: "success" | "failure";
    latencyMs: number;
  }): Promise<ProviderUsageRecordDTO> {
    await this.ensureDefaultSeedData();
    const now = new Date();
    const dateKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);
    const pricing = selectApplicablePricing(
      this.pricingCatalog,
      input.provider,
      input.service,
      now
    );
    const estimatedCostUsd = calculateEstimatedProviderCostUsd({
      pricing,
      requestQuantity: input.requestQuantity ?? 1,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
    });
    const rec: ProviderUsageRecordDTO & { dateKey: string; monthKey: string } = {
      recordId: `usg-${crypto.randomUUID().slice(0, 12)}`,
      provider: input.provider,
      service: input.service,
      feature: input.feature,
      userIdHash: input.userId ? hashAnalyticsUserId(input.userId) : null,
      requestQuantity: input.requestQuantity ?? 1,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
      status: input.status,
      latencyMs: input.latencyMs,
      pricingVersionId: pricing?.pricingId ?? null,
      currency: "USD",
      estimatedCostUsd,
      timestamp: now.toISOString(),
      dateKey,
      monthKey,
    };
    this.providerUsage.push(rec);
    const { dateKey: _d, monthKey: _m, ...dto } = rec;
    return structuredClone(dto);
  }

  async listProviderUsage(query: {
    provider?: TrackedProviderName;
    service?: TrackedServiceCategory;
    feature?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
  }): Promise<ProviderUsageRecordDTO[]> {
    const filtered = this.providerUsage
      .filter((r) => {
        if (query.provider && r.provider !== query.provider) return false;
        if (query.service && r.service !== query.service) return false;
        if (query.feature && r.feature !== query.feature) return false;
        if (
          query.fromDate &&
          Date.parse(r.timestamp) < Date.parse(query.fromDate)
        ) {
          return false;
        }
        if (query.toDate && Date.parse(r.timestamp) > Date.parse(query.toDate)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const limit = Math.min(500, Math.max(1, query.limit ?? 200));
    return filtered.slice(0, limit).map(({ dateKey: _d, monthKey: _m, ...dto }) =>
      structuredClone(dto)
    );
  }

  async getSpendTotals(
    utcDateKey: string,
    utcMonthKey: string
  ): Promise<{ dailySpendUsd: number; monthlySpendUsd: number }> {
    let dailySpendUsd = 0;
    let monthlySpendUsd = 0;
    for (const r of this.providerUsage) {
      if (r.estimatedCostUsd === null) continue;
      if (r.dateKey === utcDateKey) dailySpendUsd += r.estimatedCostUsd;
      if (r.monthKey === utcMonthKey) monthlySpendUsd += r.estimatedCostUsd;
    }
    if (this.planner) {
      for (const u of this.planner.usage) {
        if (u.estimatedCostUsd === null) continue;
        if (u.dateKey === utcDateKey) dailySpendUsd += u.estimatedCostUsd;
        if (u.dateKey.slice(0, 7) === utcMonthKey)
          monthlySpendUsd += u.estimatedCostUsd;
      }
    }
    return {
      dailySpendUsd: Number(dailySpendUsd.toFixed(6)),
      monthlySpendUsd: Number(monthlySpendUsd.toFixed(6)),
    };
  }

  async createInvoiceReconciliation(input: {
    provider: TrackedProviderName;
    billingPeriod: string;
    actualBilledUsd: number;
    invoiceReference: string;
    notes: string;
    recordedByAdminId: string;
  }): Promise<ProviderInvoiceReconciliationDTO> {
    const estRows = this.providerUsage.filter(
      (r) => r.provider === input.provider && r.monthKey === input.billingPeriod
    );
    const hasEst = estRows.some((r) => r.estimatedCostUsd !== null);
    const estSum = hasEst
      ? Number(
          estRows
            .reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0)
            .toFixed(4)
        )
      : null;
    const item: ProviderInvoiceReconciliationDTO = {
      reconciliationId: `inv-${crypto.randomUUID().slice(0, 10)}`,
      provider: input.provider,
      billingPeriod: input.billingPeriod,
      actualBilledUsd: input.actualBilledUsd,
      estimatedUsageUsd: estSum,
      varianceUsd:
        estSum !== null
          ? Number((input.actualBilledUsd - estSum).toFixed(4))
          : null,
      invoiceReference: input.invoiceReference,
      notes: input.notes,
      recordedByAdminId: input.recordedByAdminId,
      createdAt: new Date().toISOString(),
    };
    this.invoiceReconciliations.unshift(item);
    return structuredClone(item);
  }

  async listInvoiceReconciliations(): Promise<
    ProviderInvoiceReconciliationDTO[]
  > {
    return this.invoiceReconciliations.map((i) => structuredClone(i));
  }

  async listAdminSupportTickets(query: {
    status?: SupportTicketStatus | "all";
    priority?: SupportTicketPriority | "all";
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminSupportTicketDetailDTO[]; total: number }> {
    if (!this.planner) return { items: [], total: 0 };
    const rows: AdminSupportTicketDetailDTO[] = [];
    for (const [uid, list] of this.planner.supportTickets.entries()) {
      const profile = this.planner.userProfiles.get(uid);
      for (const t of list) {
        const extra = this.ticketAdminExtras.get(t.ticketId);
        rows.push({
          ...structuredClone(t),
          priority: extra?.priority ?? t.priority ?? "medium",
          assignedAdminId: extra?.assignedAdminId ?? t.assignedAdminId ?? null,
          replies: extra?.replies ?? t.replies ?? [],
          internalNotes: extra?.internalNotes ?? [],
          userEmail: profile?.email ?? null,
          hasAttachment: Boolean(t.attachmentName),
        });
      }
    }
    const q = query.search?.trim().toLowerCase() || "";
    const filtered = rows
      .filter((t) => {
        if (query.status && query.status !== "all" && t.status !== query.status)
          return false;
        if (
          query.priority &&
          query.priority !== "all" &&
          t.priority !== query.priority
        ) {
          return false;
        }
        if (
          query.category &&
          query.category !== "all" &&
          t.category !== query.category
        ) {
          return false;
        }
        if (
          q &&
          !t.subject.toLowerCase().includes(q) &&
          !t.description.toLowerCase().includes(q) &&
          !t.ticketId.toLowerCase().includes(q) &&
          !(t.userEmail ?? "").toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return { items: filtered.slice(offset, offset + limit), total: filtered.length };
  }

  async getAdminSupportTicket(
    ticketId: string
  ): Promise<AdminSupportTicketDetailDTO | null> {
    const all = await this.listAdminSupportTickets({ page: 1, limit: 100 });
    return all.items.find((t) => t.ticketId === ticketId) ?? null;
  }

  async updateAdminSupportTicket(
    ticketId: string,
    patch: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      assignedAdminId?: string | null;
      reply?: { authorLabel: string; body: string };
      internalNote?: { adminId: string; body: string };
    }
  ): Promise<AdminSupportTicketDetailDTO | null> {
    if (!this.planner) return null;
    for (const [uid, list] of this.planner.supportTickets.entries()) {
      const target = list.find((t) => t.ticketId === ticketId);
      if (!target) continue;
      const now = new Date().toISOString();
      const extra = this.ticketAdminExtras.get(ticketId) ?? {
        priority: target.priority ?? "medium",
        assignedAdminId: target.assignedAdminId ?? null,
        replies: target.replies ?? [],
        internalNotes: [],
      };
      if (patch.status) target.status = patch.status;
      if (patch.priority) {
        target.priority = patch.priority;
        extra.priority = patch.priority;
      }
      if (patch.assignedAdminId !== undefined) {
        target.assignedAdminId = patch.assignedAdminId;
        extra.assignedAdminId = patch.assignedAdminId;
      }
      if (patch.reply) {
        const rep = {
          replyId: `rep-${crypto.randomUUID().slice(0, 8)}`,
          authorType: "admin" as const,
          authorLabel: patch.reply.authorLabel,
          body: patch.reply.body,
          createdAt: now,
        };
        extra.replies.push(rep);
        target.replies = [...extra.replies];
      }
      if (patch.internalNote) {
        extra.internalNotes.push({
          noteId: `note-${crypto.randomUUID().slice(0, 8)}`,
          adminId: patch.internalNote.adminId,
          body: patch.internalNote.body,
          createdAt: now,
        });
      }
      target.updatedAt = now;
      this.ticketAdminExtras.set(ticketId, extra);
      const profile = this.planner.userProfiles.get(uid);
      return {
        ...structuredClone(target),
        priority: extra.priority,
        assignedAdminId: extra.assignedAdminId,
        replies: [...extra.replies],
        internalNotes: [...extra.internalNotes],
        userEmail: profile?.email ?? null,
        hasAttachment: Boolean(target.attachmentName),
      };
    }
    return null;
  }

  async listAnnouncements(): Promise<AnnouncementDTO[]> {
    return Array.from(this.announcements.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((a) => structuredClone(a));
  }

  async createAnnouncement(input: {
    title: string;
    body: string;
    audience: AnnouncementAudience;
    scheduledFor: string | null;
    testModeOnly: boolean;
    createdByAdminId: string;
  }): Promise<AnnouncementDTO> {
    const now = new Date().toISOString();
    const rec: AnnouncementDTO = {
      announcementId: `ann-${crypto.randomUUID().slice(0, 10)}`,
      title: input.title,
      body: input.body,
      audience: input.audience,
      status: input.scheduledFor ? "scheduled" : "draft",
      scheduledFor: input.scheduledFor,
      sentAt: null,
      eligibleRecipientCount: 0,
      deliveredCount: 0,
      testModeOnly: input.testModeOnly,
      createdByAdminId: input.createdByAdminId,
      createdAt: now,
      updatedAt: now,
    };
    this.announcements.set(rec.announcementId, rec);
    return structuredClone(rec);
  }

  async getAnnouncementEligibleRecipients(
    audience: AnnouncementAudience
  ): Promise<{ userIds: string[]; pushTokens: string[] }> {
    if (!this.planner) return { userIds: [], pushTokens: [] };
    const candidateUserIds: string[] = [];
    for (const userId of this.planner.userProfiles.keys()) {
      const notifPref = await this.planner.getNotificationPreferences(userId);
      if (!notifPref.appAnnouncements || !notifPref.pushEnabled) continue;
      if (audience === "upcoming_trip_owners") {
        const trips = await this.planner.listItinerariesByUser(userId);
        if (trips.length === 0) continue;
      }
      candidateUserIds.push(userId);
    }
    const pushTokens: string[] = [];
    for (const uid of candidateUserIds) {
      const tokens = await this.planner.listValidDevicePushTokens(uid);
      for (const tk of tokens) pushTokens.push(tk.token);
    }
    return { userIds: candidateUserIds, pushTokens };
  }

  async markAnnouncementSent(
    announcementId: string,
    eligibleRecipientCount: number,
    deliveredCount: number
  ): Promise<AnnouncementDTO | null> {
    const a = this.announcements.get(announcementId);
    if (!a) return null;
    const now = new Date().toISOString();
    a.status = "sent";
    a.sentAt = now;
    a.eligibleRecipientCount = eligibleRecipientCount;
    a.deliveredCount = deliveredCount;
    a.updatedAt = now;
    return structuredClone(a);
  }

  async cancelAnnouncement(
    announcementId: string
  ): Promise<AnnouncementDTO | null> {
    const a = this.announcements.get(announcementId);
    if (!a || a.status === "sent") return null;
    a.status = "cancelled";
    a.updatedAt = new Date().toISOString();
    return structuredClone(a);
  }

  async recordAnalyticsEvent(input: {
    eventName: AnalyticsEventName;
    userId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<AnalyticsEventDTO> {
    const now = new Date();
    const rec: AnalyticsEventDTO & { dateKey: string } = {
      eventId: `evt-${crypto.randomUUID().slice(0, 12)}`,
      eventName: input.eventName,
      userIdHash: input.userId ? hashAnalyticsUserId(input.userId) : null,
      metadata: input.metadata ?? {},
      createdAt: now.toISOString(),
      dateKey: now.toISOString().slice(0, 10),
    };
    this.analyticsEvents.push(rec);
    const { dateKey: _d, ...dto } = rec;
    return structuredClone(dto);
  }

  async getAnalyticsSummary(rangeDays: number) {
    const cutoff = Date.now() - rangeDays * 86_400_000;
    const windowEvents = this.analyticsEvents.filter(
      (e) => Date.parse(e.createdAt) >= cutoff
    );
    const countsByEvent: Record<string, number> = {};
    const hashes = new Set<string>();
    for (const e of windowEvents) {
      countsByEvent[e.eventName] = (countsByEvent[e.eventName] ?? 0) + 1;
      if (e.userIdHash) hashes.add(e.userIdHash);
    }

    const destCounts = new Map<string, number>();
    const transportBreakdown: Record<string, number> = {};
    if (this.planner) {
      for (const it of this.planner.itineraries.values()) {
        for (const d of it.tripRequest.destinations) {
          destCounts.set(d.name, (destCounts.get(d.name) ?? 0) + 1);
        }
        const mode = it.tripRequest.transport.mode;
        transportBreakdown[mode] = (transportBreakdown[mode] ?? 0) + 1;
      }
    }
    const popularDestinations = Array.from(destCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      rangeDays,
      totalEvents: windowEvents.length,
      countsByEvent,
      uniqueTrackedUsers: hashes.size,
      popularDestinations,
      transportBreakdown,
    };
  }

  async getSystemHealth(runtimeInputs: {
    aiConfigured: boolean;
    geoProviderName: string;
    weatherProviderName: string;
  }): Promise<ServiceHealthRecordDTO[]> {
    await this.ensureDefaultSeedData();
    const jobs = Array.from(this.planner?.jobs.values() ?? []);
    const failedJobCount = jobs.filter((j) => j.status === "failed").length;
    const queuedJobCount = jobs.filter((j) => j.status === "queued").length;
    return buildBaselineHealthRecords({
      databaseConnected: getDatabaseStatus() === "connected",
      aiConfigured: runtimeInputs.aiConfigured,
      geoProviderName: runtimeInputs.geoProviderName,
      weatherProviderName: runtimeInputs.weatherProviderName,
      failedJobCount,
      queuedJobCount,
      maintenanceMode: this.appConfig.maintenanceMode,
      emergencyAiDisabled: this.appConfig.costControls.emergencyAiDisabled,
    });
  }

  async getDashboardMetrics(
    rangeDays: number,
    runtimeInputs: {
      aiConfigured: boolean;
      geoProviderName: string;
      weatherProviderName: string;
    }
  ): Promise<AdminDashboardMetricsDTO> {
    await this.ensureDefaultSeedData();
    const nowMs = Date.now();
    const cutoffMs = nowMs - rangeDays * 86_400_000;
    const dauCutoffMs = nowMs - 86_400_000;
    const profiles = Array.from(this.planner?.userProfiles.values() ?? []);
    const newRegs = profiles.filter(
      (p) => Date.parse(p.createdAt) >= cutoffMs
    ).length;

    const dauHashes = new Set<string>();
    const mauHashes = new Set<string>();
    for (const e of this.analyticsEvents) {
      if (!e.userIdHash) continue;
      const ms = Date.parse(e.createdAt);
      if (ms >= dauCutoffMs) dauHashes.add(e.userIdHash);
      if (ms >= cutoffMs) mauHashes.add(e.userIdHash);
    }

    const itineraries = Array.from(this.planner?.itineraries.values() ?? []);
    const jobs = Array.from(this.planner?.jobs.values() ?? []);
    let upcomingTrips = 0;
    let ongoingTrips = 0;
    let completedTrips = 0;
    for (const it of itineraries) {
      const st = await this.planner!.getItineraryUserState(it.userId, it.id);
      if (st.lifecycleStatus === "ongoing") ongoingTrips += 1;
      else if (st.lifecycleStatus === "completed") completedTrips += 1;
      else if (st.lifecycleStatus === "planned") upcomingTrips += 1;
    }

    const jobsByStatus: Record<string, number> = {};
    for (const j of jobs) {
      jobsByStatus[j.status] = (jobsByStatus[j.status] ?? 0) + 1;
    }

    let pendingTickets = 0;
    for (const list of this.planner?.supportTickets.values() ?? []) {
      for (const t of list) {
        if (t.status !== "resolved" && t.status !== "closed") pendingTickets += 1;
      }
    }

    const aiUsages = this.planner?.usage ?? [];
    const provAiUsages = this.providerUsage.filter(
      (u) => Date.parse(u.timestamp) >= cutoffMs
    );
    let spend = 0;
    let hasCost = false;
    for (const u of aiUsages) {
      if (u.estimatedCostUsd !== null) {
        spend += u.estimatedCostUsd;
        hasCost = true;
      }
    }
    for (const u of provAiUsages) {
      if (u.estimatedCostUsd !== null) {
        spend += u.estimatedCostUsd;
        hasCost = true;
      }
    }

    const seriesMap = new Map<
      string,
      {
        date: string;
        registrations: number;
        generations: number;
        aiRequests: number;
        estimatedCostUsd: number;
      }
    >();
    const daysToBuild = Math.min(30, Math.max(1, rangeDays));
    for (let i = daysToBuild - 1; i >= 0; i -= 1) {
      const key = new Date(nowMs - i * 86_400_000).toISOString().slice(0, 10);
      seriesMap.set(key, {
        date: key,
        registrations: 0,
        generations: 0,
        aiRequests: 0,
        estimatedCostUsd: 0,
      });
    }
    for (const p of profiles) {
      const bucket = seriesMap.get(p.createdAt.slice(0, 10));
      if (bucket) bucket.registrations += 1;
    }
    for (const it of itineraries) {
      const bucket = seriesMap.get(it.createdAt.toISOString().slice(0, 10));
      if (bucket) bucket.generations += 1;
    }
    for (const u of aiUsages) {
      const bucket = seriesMap.get(u.dateKey);
      if (bucket) {
        bucket.aiRequests += 1;
        bucket.estimatedCostUsd = Number(
          (bucket.estimatedCostUsd + (u.estimatedCostUsd ?? 0)).toFixed(6)
        );
      }
    }

    return {
      rangeDays,
      metricDefinitions: METRIC_DEFINITIONS,
      users: {
        totalRegistered: profiles.length,
        newRegistrations: newRegs,
        dailyActiveUsers: this.analyticsEvents.length > 0 ? dauHashes.size : null,
        monthlyActiveUsers: this.analyticsEvents.length > 0 ? mauHashes.size : null,
        activeUsersSourceNote:
          this.analyticsEvents.length > 0
            ? "Computed from privacy-consented AnalyticsEvent records."
            : "Unavailable until consented analytics events are recorded.",
      },
      trips: {
        totalGenerated: itineraries.length,
        successfulGenerations: jobs.filter((j) => j.status === "completed").length,
        failedGenerations: jobs.filter((j) => j.status === "failed").length,
        upcomingTrips,
        ongoingTrips,
        completedTrips,
      },
      operations: {
        aiRequestVolume: aiUsages.length + provAiUsages.length,
        estimatedApiSpendUsd: hasCost ? Number(spend.toFixed(6)) : null,
        pendingSupportTickets: pendingTickets,
        jobsByStatus,
      },
      series: Array.from(seriesMap.values()),
      serviceHealth: await this.getSystemHealth(runtimeInputs),
    };
  }
}

export class MongoAdminRepository implements AdminRepository {
  private seeded = false;

  async ensureDefaultSeedData(): Promise<void> {
    if (this.seeded) return;
    for (const role of DEFAULT_ADMIN_ROLES) {
      await AdminRoleModel.updateOne(
        { roleSlug: role.roleSlug },
        { $setOnInsert: role },
        { upsert: true }
      );
    }
    const existingCfg = await ApplicationConfigurationModel.findOne({
      key: "singleton",
    });
    if (!existingCfg) {
      const def = createDefaultApplicationConfiguration();
      await ApplicationConfigurationModel.create({
        key: "singleton",
        config: def,
      });
      await ApplicationConfigVersionModel.create({
        versionId: "cfgv-1",
        configVersion: 1,
        snapshot: def,
        changeNote: "Initial baseline configuration.",
        changedByAdminId: null,
      });
    }
    const destCount = await DestinationContentModel.countDocuments();
    if (destCount === 0) {
      for (const dest of createDefaultCuratedDestinations()) {
        await DestinationContentModel.updateOne(
          { destinationId: dest.id },
          {
            $setOnInsert: {
              destinationId: dest.id,
              data: dest,
              status: dest.status,
              displayPriority: dest.displayPriority,
              isFeatured: dest.isFeatured,
            },
          },
          { upsert: true }
        );
      }
    }
    const promptCount = await PromptVersionModel.countDocuments();
    if (promptCount === 0) {
      for (const p of createDefaultPromptVersions()) {
        const { createdAt: _c, updatedAt: _u, publishedAt, ...promptFields } = p;
        await PromptVersionModel.updateOne(
          { promptId: p.promptId },
          {
            $setOnInsert: {
              ...promptFields,
              publishedAt: publishedAt ? new Date(publishedAt) : null,
            },
          },
          { upsert: true }
        );
      }
    }
    const pricingCount = await ProviderPricingVersionModel.countDocuments();
    if (pricingCount === 0) {
      for (const pr of createDefaultPricingCatalog()) {
        const { createdAt: _c, effectiveFrom, ...pricingFields } = pr;
        await ProviderPricingVersionModel.updateOne(
          { pricingId: pr.pricingId },
          {
            $setOnInsert: {
              ...pricingFields,
              effectiveFrom: new Date(effectiveFrom),
            },
          },
          { upsert: true }
        );
      }
    }
    this.seeded = true;
  }

  async countAdmins(): Promise<number> {
    return AdminAccountModel.countDocuments();
  }

  async countActiveSuperAdmins(): Promise<number> {
    return AdminAccountModel.countDocuments({
      roleSlug: "super_admin",
      isActive: true,
    });
  }

  async listRoles(): Promise<AdminRoleDefinitionDTO[]> {
    await this.ensureDefaultSeedData();
    const docs = await AdminRoleModel.find({}).lean();
    return docs.map((d) => ({
      roleSlug: d.roleSlug,
      displayName: d.displayName,
      description: d.description,
      permissions: d.permissions as AdminPermission[],
      isSystemRole: Boolean(d.isSystemRole),
      updatedAt:
        d.updatedAt instanceof Date
          ? d.updatedAt.toISOString()
          : new Date().toISOString(),
    }));
  }

  async updateRolePermissions(
    roleSlug: AdminRoleSlug,
    permissions: AdminPermission[]
  ): Promise<AdminRoleDefinitionDTO | null> {
    await this.ensureDefaultSeedData();
    const doc = await AdminRoleModel.findOneAndUpdate(
      { roleSlug },
      { $set: { permissions: Array.from(new Set(permissions)) } },
      { new: true }
    );
    if (!doc) return null;
    return {
      roleSlug: doc.roleSlug,
      displayName: doc.displayName,
      description: doc.description,
      permissions: doc.permissions as AdminPermission[],
      isSystemRole: Boolean(doc.isSystemRole),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async findAdminByEmail(email: string): Promise<AdminAuthRecord | null> {
    await this.ensureDefaultSeedData();
    const doc = await AdminAccountModel.findOne({
      email: email.trim().toLowerCase(),
    });
    if (!doc) return null;
    const roles = await this.listRoles();
    return {
      admin: toAdminAccountDTO(doc, roles),
      passwordHash: doc.passwordHash,
      mfaSecretEncrypted: doc.mfaSecretEncrypted ?? null,
      passwordResetCodeHash: doc.passwordResetCodeHash ?? null,
      passwordResetExpiresAt: doc.passwordResetExpiresAt ?? null,
    };
  }

  async findAdminById(adminId: string): Promise<AdminAuthRecord | null> {
    await this.ensureDefaultSeedData();
    const doc = await AdminAccountModel.findOne({ adminId });
    if (!doc) return null;
    const roles = await this.listRoles();
    return {
      admin: toAdminAccountDTO(doc, roles),
      passwordHash: doc.passwordHash,
      mfaSecretEncrypted: doc.mfaSecretEncrypted ?? null,
      passwordResetCodeHash: doc.passwordResetCodeHash ?? null,
      passwordResetExpiresAt: doc.passwordResetExpiresAt ?? null,
    };
  }

  async listAdmins(): Promise<AdminAccountDTO[]> {
    await this.ensureDefaultSeedData();
    const [docs, roles] = await Promise.all([
      AdminAccountModel.find({}).sort({ createdAt: -1 }),
      this.listRoles(),
    ]);
    return docs.map((d) => toAdminAccountDTO(d, roles));
  }

  async createAdminAccount(input: {
    adminId: string;
    email: string;
    name: string;
    passwordHash: string;
    roleSlug: AdminRoleSlug;
    extraPermissions: AdminPermission[];
    mfaSecretEncrypted?: string | null;
    mfaEnabled?: boolean;
  }): Promise<AdminAccountDTO> {
    await this.ensureDefaultSeedData();
    const doc = await AdminAccountModel.create({
      adminId: input.adminId,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      roleSlug: input.roleSlug,
      extraPermissions: input.extraPermissions,
      mfaEnabled: Boolean(input.mfaEnabled),
      mfaSecretEncrypted: input.mfaSecretEncrypted ?? null,
      isActive: true,
    });
    const roles = await this.listRoles();
    return toAdminAccountDTO(doc, roles);
  }

  async updateAdminAccountRoleAndStatus(
    adminId: string,
    patch: {
      roleSlug?: AdminRoleSlug;
      extraPermissions?: AdminPermission[];
      isActive?: boolean;
    }
  ): Promise<AdminAccountDTO | null> {
    const $set: Record<string, unknown> = {};
    if (patch.roleSlug !== undefined) $set.roleSlug = patch.roleSlug;
    if (patch.extraPermissions !== undefined)
      $set.extraPermissions = patch.extraPermissions;
    if (patch.isActive !== undefined) $set.isActive = patch.isActive;
    const doc = await AdminAccountModel.findOneAndUpdate(
      { adminId },
      { $set },
      { new: true }
    );
    if (!doc) return null;
    if (!doc.isActive) {
      await this.revokeAllAdminSessions(adminId);
    }
    const roles = await this.listRoles();
    return toAdminAccountDTO(doc, roles);
  }

  async updateAdminMfaSecret(
    adminId: string,
    mfaSecretEncrypted: string | null,
    mfaEnabled: boolean
  ): Promise<AdminAccountDTO | null> {
    const doc = await AdminAccountModel.findOneAndUpdate(
      { adminId },
      { $set: { mfaSecretEncrypted, mfaEnabled } },
      { new: true }
    );
    if (!doc) return null;
    const roles = await this.listRoles();
    return toAdminAccountDTO(doc, roles);
  }

  async updateAdminEmail(
    currentEmail: string,
    nextEmail: string
  ): Promise<AdminAccountDTO | null> {
    const cur = currentEmail.trim().toLowerCase();
    const next = nextEmail.trim().toLowerCase();
    const conflict = await AdminAccountModel.findOne({ email: next });
    if (conflict && conflict.email !== cur) {
      throw new Error(`Administrator email '${next}' is already in use.`);
    }
    const doc = await AdminAccountModel.findOneAndUpdate(
      { email: cur },
      { $set: { email: next } },
      { new: true }
    );
    if (!doc) return null;
    await this.revokeAllAdminSessions(doc.adminId);
    const roles = await this.listRoles();
    return toAdminAccountDTO(doc, roles);
  }

  async recordAdminLastLogin(adminId: string): Promise<void> {
    await AdminAccountModel.updateOne(
      { adminId },
      { $set: { lastLoginAt: new Date() } }
    );
  }

  async initiateAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    expiresAt: Date
  ): Promise<{ adminId: string; email: string } | null> {
    const doc = await AdminAccountModel.findOneAndUpdate(
      { email: email.trim().toLowerCase(), isActive: true },
      {
        $set: {
          passwordResetCodeHash: resetCodeHash,
          passwordResetExpiresAt: expiresAt,
        },
      },
      { new: true }
    );
    if (!doc) return null;
    return { adminId: doc.adminId, email: doc.email };
  }

  async confirmAdminPasswordReset(
    email: string,
    resetCodeHash: string,
    nextPasswordHash: string
  ): Promise<{ adminId: string } | null> {
    const doc = await AdminAccountModel.findOne({
      email: email.trim().toLowerCase(),
      isActive: true,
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
    await this.revokeAllAdminSessions(doc.adminId);
    return { adminId: doc.adminId };
  }

  async createAdminSession(input: {
    sessionId: string;
    adminId: string;
    mfaVerified: boolean;
    deviceLabel: string;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<AdminSessionDTO> {
    const doc = await AdminSessionModel.create(input);
    return toAdminSessionDTO(doc, input.sessionId);
  }

  async getAdminSession(
    adminId: string,
    sessionId: string
  ): Promise<AdminSessionDTO | null> {
    const doc = await AdminSessionModel.findOne({
      sessionId,
      adminId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    return doc ? toAdminSessionDTO(doc, sessionId) : null;
  }

  async verifyAdminSessionMfa(
    adminId: string,
    sessionId: string
  ): Promise<boolean> {
    const res = await AdminSessionModel.updateOne(
      { sessionId, adminId, revokedAt: null },
      { $set: { mfaVerified: true } }
    );
    return res.modifiedCount > 0 || res.matchedCount > 0;
  }

  async setAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    expiresAt: Date
  ): Promise<boolean> {
    const res = await AdminSessionModel.updateOne(
      { sessionId, adminId, revokedAt: null },
      {
        $set: {
          emailOtpHash: otpHash,
          emailOtpExpiresAt: expiresAt,
          emailOtpAttempts: 0,
        },
      }
    );
    return res.modifiedCount > 0 || res.matchedCount > 0;
  }

  async verifyAdminSessionEmailOtp(
    adminId: string,
    sessionId: string,
    otpHash: string,
    maxAttempts: number
  ): Promise<EmailOtpVerifyResult> {
    const doc = await AdminSessionModel.findOne({
      sessionId,
      adminId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!doc) return "not_found";
    if ((doc.emailOtpAttempts ?? 0) >= maxAttempts) return "locked";
    if (!doc.emailOtpHash || !doc.emailOtpExpiresAt || doc.emailOtpExpiresAt.getTime() <= Date.now()) {
      return "expired";
    }
    const a = Buffer.from(doc.emailOtpHash);
    const b = Buffer.from(otpHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      const nextAttempts = (doc.emailOtpAttempts ?? 0) + 1;
      await AdminSessionModel.updateOne(
        { sessionId, adminId, revokedAt: null },
        { $set: { emailOtpAttempts: nextAttempts } }
      );
      return nextAttempts >= maxAttempts ? "locked" : "mismatch";
    }
    await AdminSessionModel.updateOne(
      { sessionId, adminId, revokedAt: null },
      {
        $set: {
          mfaVerified: true,
          emailOtpHash: null,
          emailOtpExpiresAt: null,
          emailOtpAttempts: 0,
        },
      }
    );
    return "verified";
  }

  async revokeAdminSession(
    adminId: string,
    sessionId: string
  ): Promise<boolean> {
    const res = await AdminSessionModel.updateOne(
      { sessionId, adminId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return res.modifiedCount > 0;
  }

  async revokeAllAdminSessions(adminId: string): Promise<number> {
    const res = await AdminSessionModel.updateMany(
      { adminId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return res.modifiedCount ?? 0;
  }

  async listAdminSessions(
    adminId: string,
    currentSessionId?: string
  ): Promise<AdminSessionDTO[]> {
    const docs = await AdminSessionModel.find({
      adminId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
    return docs.map((d) => toAdminSessionDTO(d, currentSessionId));
  }

  async appendAuditLog(input: {
    adminId: string;
    adminEmail: string;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    reason?: string | null;
    requestId?: string | null;
    outcome: "success" | "failure";
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
  }): Promise<AdminAuditLogDTO> {
    const doc = await AdminAuditLogModel.create({
      auditId: `aud-${crypto.randomUUID().slice(0, 12)}`,
      adminId: input.adminId,
      adminEmail: input.adminEmail,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      reason: input.reason ?? null,
      requestId: input.requestId ?? null,
      outcome: input.outcome,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
    });
    return toAdminAuditLogDTO(doc);
  }

  async listAuditLogs(query: {
    action?: string;
    adminId?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminAuditLogDTO[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (query.action) filter.action = new RegExp(query.action, "i");
    if (query.adminId) filter.adminId = query.adminId;
    if (query.resourceType) filter.resourceType = query.resourceType;
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const [docs, total] = await Promise.all([
      AdminAuditLogModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      AdminAuditLogModel.countDocuments(filter),
    ]);
    return { items: docs.map(toAdminAuditLogDTO), total };
  }

  async isUserSuspended(userId: string): Promise<boolean> {
    const doc = await UserProfileModel.findOne({ userId })
      .select({ isSuspended: 1 })
      .lean();
    return Boolean(doc?.isSuspended);
  }

  async getUserUsageLimitOverrides(
    userId: string
  ): Promise<UserUsageLimitOverrideDTO> {
    const doc = await UserProfileModel.findOne({ userId })
      .select({ usageLimitOverrides: 1 })
      .lean();
    return (
      doc?.usageLimitOverrides ?? {
        dailyGenerationLimit: null,
        dailyAssistantLimit: null,
      }
    );
  }

  async listUsers(query: {
    search?: string;
    verificationStatus?: "verified" | "unverified" | "all";
    accountStatus?: "active" | "suspended" | "deleted" | "all";
    registeredFrom?: string;
    registeredTo?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminUserSummaryDTO[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (query.search?.trim()) {
      const rx = new RegExp(
        query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [{ email: rx }, { displayName: rx }, { userId: rx }];
    }
    if (query.verificationStatus === "verified") filter.emailVerified = true;
    if (query.verificationStatus === "unverified") filter.emailVerified = false;
    if (query.accountStatus === "active") {
      filter.isSuspended = { $ne: true };
      filter.isDeleted = { $ne: true };
    } else if (query.accountStatus === "suspended") {
      filter.isSuspended = true;
    } else if (query.accountStatus === "deleted") {
      filter.isDeleted = true;
    }
    if (query.registeredFrom || query.registeredTo) {
      const range: Record<string, Date> = {};
      if (query.registeredFrom) range.$gte = new Date(query.registeredFrom);
      if (query.registeredTo) range.$lte = new Date(query.registeredTo);
      filter.createdAt = range;
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const [docs, total] = await Promise.all([
      UserProfileModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      UserProfileModel.countDocuments(filter),
    ]);

    const items: AdminUserSummaryDTO[] = await Promise.all(
      docs.map(async (d) => {
        const [tripCount, aiRequestCount, supportTicketCount] =
          await Promise.all([
            ItineraryModel.countDocuments({ userId: d.userId }),
            AIUsageModel.countDocuments({ userId: d.userId }),
            SupportTicketModel.countDocuments({ userId: d.userId }),
          ]);
        const dto = toUserProfileDTO(d);
        return {
          userId: dto.userId,
          displayName: dto.displayName,
          email: dto.email,
          emailVerified: dto.emailVerified,
          authMethod: dto.authMethod,
          isSuspended: Boolean(d.isSuspended),
          suspendedAt: d.suspendedAt ? d.suspendedAt.toISOString() : null,
          suspendedReason: d.suspendedReason ?? null,
          deletionStatus: d.isDeleted ? "completed" : "none",
          usageLimitOverrides: d.usageLimitOverrides ?? {
            dailyGenerationLimit: null,
            dailyAssistantLimit: null,
          },
          tripCount,
          aiRequestCount,
          supportTicketCount,
          createdAt: dto.createdAt,
          updatedAt: dto.updatedAt,
        };
      })
    );

    return { items, total };
  }

  async getUserDetail(userId: string): Promise<AdminUserDetailDTO | null> {
    const doc = await UserProfileModel.findOne({ userId });
    if (!doc) return null;
    const { items } = await this.listUsers({ search: userId, page: 1, limit: 5 });
    const summary = items.find((i) => i.userId === userId);
    if (!summary) return null;

    const [itineraries, userStates, usages, tickets, activeSessionCount] =
      await Promise.all([
        ItineraryModel.find({ userId }),
        ItineraryUserStateModel.find({ userId }),
        AIUsageModel.find({ userId }).lean(),
        SupportTicketModel.find({ userId }).sort({ createdAt: -1 }),
        UserSessionModel.countDocuments({
          userId,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        }),
      ]);

    const stateMap = new Map(
      userStates.map((s) => [s.itineraryId, s.toObject()])
    );
    const records: StoredItineraryRecord[] = itineraries.map((it) => ({
      id: it.id,
      userId: it.userId,
      requestHash: it.requestHash,
      itineraryVersion: it.itineraryVersion ?? 1,
      schemaVersion: it.schemaVersion,
      promptVersion: it.promptVersion,
      tripRequest: it.tripRequest,
      itinerary: it.itinerary,
      originalItinerary: it.originalItinerary,
      providerModel: it.providerModel,
      assumptions: it.assumptions ?? [],
      factualVerification: it.factualVerification,
      createdAt: it.createdAt,
      updatedAt: it.updatedAt,
    }));
    const summaries = records.map((r) =>
      buildManagedTripSummary({
        record: r,
        userState:
          (stateMap.get(r.id) as unknown as ItineraryUserState) ??
          makeDefaultUserState(),
      })
    );
    const tripStats = computeTravelStatistics(summaries, {
      records,
      stateMap: stateMap as never,
    });
    let totalCost = 0;
    let hasCost = false;
    for (const u of usages) {
      if (typeof u.estimatedCostUsd === "number") {
        totalCost += u.estimatedCostUsd;
        hasCost = true;
      }
    }

    return {
      ...summary,
      defaultDepartureCity: doc.defaultDepartureCity ?? null,
      tripStats,
      aiUsage: {
        totalRequests: usages.length,
        totalInputTokens: usages.reduce((s, u) => s + (u.inputTokens ?? 0), 0),
        totalOutputTokens: usages.reduce((s, u) => s + (u.outputTokens ?? 0), 0),
        estimatedCostUsd: hasCost ? Number(totalCost.toFixed(6)) : null,
      },
      supportTickets: tickets.map(toSupportTicketDTO),
      activeSessionCount,
    };
  }

  async suspendUser(
    userId: string,
    adminId: string,
    reason: string
  ): Promise<AdminUserSummaryDTO | null> {
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          isSuspended: true,
          suspendedAt: new Date(),
          suspendedReason: reason,
          suspendedByAdminId: adminId,
        },
      },
      { new: true }
    );
    if (!doc) return null;
    await UserSessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    const res = await this.listUsers({ search: userId, page: 1, limit: 5 });
    return res.items.find((i) => i.userId === userId) ?? null;
  }

  async restoreUser(userId: string): Promise<AdminUserSummaryDTO | null> {
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          isSuspended: false,
          suspendedAt: null,
          suspendedReason: null,
          suspendedByAdminId: null,
        },
      },
      { new: true }
    );
    if (!doc) return null;
    const res = await this.listUsers({ search: userId, page: 1, limit: 5 });
    return res.items.find((i) => i.userId === userId) ?? null;
  }

  async setUserUsageLimits(
    userId: string,
    limits: UserUsageLimitOverrideDTO
  ): Promise<AdminUserSummaryDTO | null> {
    const doc = await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set: { usageLimitOverrides: limits } },
      { new: true }
    );
    if (!doc) return null;
    const res = await this.listUsers({ search: userId, page: 1, limit: 5 });
    return res.items.find((i) => i.userId === userId) ?? null;
  }

  async listTripOperations(query: {
    search?: string;
    generationStatus?: string;
    lifecycleStatus?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminTripOperationRowDTO[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (query.generationStatus && query.generationStatus !== "all") {
      filter.status = query.generationStatus;
    }
    const jobs = await GenerationJobModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const itineraryIds = jobs
      .map((j) => j.itineraryId)
      .filter((id): id is string => Boolean(id));
    const [itineraries, states, usages] = await Promise.all([
      ItineraryModel.find({ _id: { $in: itineraryIds } }).lean(),
      ItineraryUserStateModel.find({ itineraryId: { $in: itineraryIds } }).lean(),
      AIUsageModel.find({
        jobId: { $in: jobs.map((j) => j.jobId) },
      }).lean(),
    ]);
    const itinMap = new Map(itineraries.map((i) => [String(i._id), i]));
    const stateMap = new Map(states.map((s) => [s.itineraryId, s]));
    const usageMap = new Map(
      usages.filter((u) => u.jobId).map((u) => [u.jobId!, u])
    );

    let rows: AdminTripOperationRowDTO[] = jobs.map((j) => {
      const it = j.itineraryId ? itinMap.get(j.itineraryId) : undefined;
      const st = j.itineraryId ? stateMap.get(j.itineraryId) : undefined;
      const u = usageMap.get(j.jobId);
      return {
        tripId: j.itineraryId ?? null,
        jobId: j.jobId,
        userId: j.userId,
        title:
          it?.itinerary?.title ??
          `Trip to ${j.tripRequest?.destinations?.map((d) => d.name).join(", ") || "Discovery"}`,
        lifecycleStatus: st?.lifecycleStatus ?? null,
        generationStatus: j.status,
        durationDays:
          it?.itinerary?.totalDurationDays ?? j.tripRequest?.dates?.computedDays ?? 1,
        providerModel: it?.providerModel ?? u?.providerModel ?? "gemini-2.5-flash",
        latencyMs: u?.latencyMs ?? null,
        inputTokens: u?.inputTokens ?? null,
        outputTokens: u?.outputTokens ?? null,
        estimatedCostUsd: u?.estimatedCostUsd ?? null,
        sanitizedError: j.error?.message ?? null,
        retryable: j.status === "failed" && Boolean(j.error?.retryable ?? true),
        createdAt:
          j.createdAt instanceof Date
            ? j.createdAt.toISOString()
            : String(j.createdAt),
      };
    });

    if (query.lifecycleStatus && query.lifecycleStatus !== "all") {
      rows = rows.filter((r) => r.lifecycleStatus === query.lifecycleStatus);
    }
    if (query.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.userId.toLowerCase().includes(q) ||
          (r.jobId ?? "").toLowerCase().includes(q)
      );
    }
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return { items: rows.slice(offset, offset + limit), total: rows.length };
  }

  async listBackgroundJobs(query: {
    jobType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminBackgroundJobDTO[]; total: number }> {
    const jobs = await GenerationJobModel.find({})
      .sort({ createdAt: -1 })
      .limit(150)
      .lean();
    const mapped: AdminBackgroundJobDTO[] = jobs.map((j) => {
      const status =
        j.status === "preparing_context" ||
        j.status === "generating" ||
        j.status === "validating"
          ? "running"
          : j.status;
      return {
        jobId: j.jobId,
        jobType: "itinerary_generation",
        userId: j.userId,
        status,
        stageLabel: j.stageLabel,
        attempt: j.attempt,
        maxAttempts: j.maxAttempts,
        sanitizedError: j.error?.message ?? null,
        retryable: status === "failed",
        createdAt:
          j.createdAt instanceof Date
            ? j.createdAt.toISOString()
            : String(j.createdAt),
        updatedAt:
          j.updatedAt instanceof Date
            ? j.updatedAt.toISOString()
            : String(j.updatedAt),
      };
    });
    const filtered = mapped.filter((m) => {
      if (query.jobType && query.jobType !== "all" && m.jobType !== query.jobType)
        return false;
      if (query.status && query.status !== "all" && m.status !== query.status)
        return false;
      return true;
    });
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const offset = (page - 1) * limit;
    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
    };
  }

  async listDestinations(query?: {
    status?: DestinationContentStatus | "all";
    category?: string;
    featuredOnly?: boolean;
    search?: string;
  }): Promise<DestinationContentDTO[]> {
    await this.ensureDefaultSeedData();
    const filter: Record<string, unknown> = {};
    if (query?.status && query.status !== "all") filter.status = query.status;
    if (query?.featuredOnly) filter.isFeatured = true;
    const docs = await DestinationContentModel.find(filter)
      .sort({ displayPriority: 1 })
      .lean();
    const q = query?.search?.trim().toLowerCase() || "";
    return docs
      .map((d) => d.data)
      .filter((d) => {
        if (
          query?.category &&
          query.category !== "All" &&
          !d.categories.includes(query.category)
        ) {
          return false;
        }
        if (
          q &&
          !d.name.toLowerCase().includes(q) &&
          !d.stateOrRegion.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }

  async getDestinationById(id: string): Promise<DestinationContentDTO | null> {
    await this.ensureDefaultSeedData();
    const doc = await DestinationContentModel.findOne({ destinationId: id }).lean();
    return doc ? doc.data : null;
  }

  async upsertDestination(
    input: DestinationContentDTO
  ): Promise<DestinationContentDTO> {
    await this.ensureDefaultSeedData();
    await DestinationContentModel.findOneAndUpdate(
      { destinationId: input.id },
      {
        $set: {
          destinationId: input.id,
          data: input,
          status: input.status,
          displayPriority: input.displayPriority,
          isFeatured: input.isFeatured,
        },
      },
      { upsert: true, new: true }
    );
    return input;
  }

  async updateDestinationStatus(
    id: string,
    status: DestinationContentStatus,
    adminId: string
  ): Promise<DestinationContentDTO | null> {
    const existing = await this.getDestinationById(id);
    if (!existing) return null;
    const next: DestinationContentDTO = {
      ...existing,
      status,
      updatedByAdminId: adminId,
      updatedAt: new Date().toISOString(),
      ...(status === "published"
        ? { verifiedAt: new Date().toISOString() }
        : {}),
    };
    return this.upsertDestination(next);
  }

  async listPrompts(feature?: PromptFeatureKey): Promise<PromptVersionDTO[]> {
    await this.ensureDefaultSeedData();
    const docs = await PromptVersionModel.find(
      feature ? { feature } : {}
    ).sort({ updatedAt: -1 });
    return docs.map(toPromptVersionDTO);
  }

  async getPublishedPrompt(
    feature: PromptFeatureKey
  ): Promise<PromptVersionDTO | null> {
    await this.ensureDefaultSeedData();
    const doc = await PromptVersionModel.findOne({
      feature,
      status: "published",
    });
    return doc ? toPromptVersionDTO(doc) : null;
  }

  async createPromptDraft(input: {
    feature: PromptFeatureKey;
    version: string;
    title: string;
    editableGuidance: string;
    immutableSecurityNotice: string;
    changeNote: string;
    createdByAdminId: string;
  }): Promise<PromptVersionDTO> {
    await this.ensureDefaultSeedData();
    const doc = await PromptVersionModel.create({
      promptId: `prompt-${input.feature}-${crypto.randomUUID().slice(0, 8)}`,
      feature: input.feature,
      version: input.version,
      title: input.title,
      editableGuidance: input.editableGuidance,
      immutableSecurityNotice: input.immutableSecurityNotice,
      status: "draft",
      changeNote: input.changeNote,
      createdByAdminId: input.createdByAdminId,
      publishedAt: null,
    });
    return toPromptVersionDTO(doc);
  }

  async publishPrompt(
    promptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null> {
    await this.ensureDefaultSeedData();
    const target = await PromptVersionModel.findOne({ promptId });
    if (!target) return null;
    await PromptVersionModel.updateMany(
      { feature: target.feature, status: "published" },
      { $set: { status: "archived" } }
    );
    target.status = "published";
    target.publishedAt = new Date();
    target.createdByAdminId = adminId;
    await target.save();
    return toPromptVersionDTO(target);
  }

  async rollbackPrompt(
    feature: PromptFeatureKey,
    targetPromptId: string,
    adminId: string
  ): Promise<PromptVersionDTO | null> {
    const target = await PromptVersionModel.findOne({
      promptId: targetPromptId,
      feature,
    });
    if (!target) return null;
    return this.publishPrompt(targetPromptId, adminId);
  }

  async getApplicationConfig(): Promise<ApplicationConfigurationDTO> {
    await this.ensureDefaultSeedData();
    const doc = await ApplicationConfigurationModel.findOne({
      key: "singleton",
    }).lean();
    return doc?.config ?? createDefaultApplicationConfiguration();
  }

  async updateApplicationConfig(
    patch: Partial<ApplicationConfigurationDTO>,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO> {
    const current = await this.getApplicationConfig();
    const nextConfig: ApplicationConfigurationDTO = {
      ...current,
      ...patch,
      featureFlags: {
        ...current.featureFlags,
        ...(patch.featureFlags ?? {}),
      },
      costControls: {
        ...current.costControls,
        ...(patch.costControls ?? {}),
      },
      configVersion: current.configVersion + 1,
      updatedByAdminId: adminId,
      updatedAt: new Date().toISOString(),
    };
    await ApplicationConfigurationModel.updateOne(
      { key: "singleton" },
      { $set: { config: nextConfig } },
      { upsert: true }
    );
    await ApplicationConfigVersionModel.create({
      versionId: `cfgv-${nextConfig.configVersion}`,
      configVersion: nextConfig.configVersion,
      snapshot: nextConfig,
      changeNote,
      changedByAdminId: adminId,
    });
    return nextConfig;
  }

  async listConfigHistory(): Promise<AppConfigVersionHistoryItemDTO[]> {
    await this.ensureDefaultSeedData();
    const docs = await ApplicationConfigVersionModel.find({})
      .sort({ configVersion: -1 })
      .limit(50)
      .lean();
    return docs.map((d) => ({
      versionId: d.versionId,
      configVersion: d.configVersion,
      snapshot: d.snapshot,
      changeNote: d.changeNote,
      changedByAdminId: d.changedByAdminId ?? null,
      createdAt:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt),
    }));
  }

  async rollbackApplicationConfig(
    targetVersion: number,
    adminId: string,
    changeNote: string
  ): Promise<ApplicationConfigurationDTO | null> {
    const found = await ApplicationConfigVersionModel.findOne({
      configVersion: targetVersion,
    }).lean();
    if (!found) return null;
    return this.updateApplicationConfig(
      found.snapshot,
      adminId,
      changeNote || `Rollback to version ${targetVersion}`
    );
  }

  async listPricingCatalog(): Promise<ProviderPricingVersionDTO[]> {
    await this.ensureDefaultSeedData();
    const docs = await ProviderPricingVersionModel.find({})
      .sort({ effectiveFrom: -1 })
      .lean();
    return docs.map((d) => ({
      pricingId: d.pricingId,
      provider: d.provider as TrackedProviderName,
      service: d.service as TrackedServiceCategory,
      modelOrTier: d.modelOrTier,
      currency: "USD",
      unitType: d.unitType,
      inputRate: d.inputRate ?? null,
      outputRate: d.outputRate ?? null,
      flatRequestRate: d.flatRequestRate ?? null,
      pricingAvailable: Boolean(d.pricingAvailable),
      effectiveFrom:
        d.effectiveFrom instanceof Date
          ? d.effectiveFrom.toISOString()
          : String(d.effectiveFrom),
      notes: d.notes ?? "",
      updatedByAdminId: d.updatedByAdminId ?? null,
      createdAt:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt),
    }));
  }

  async createPricingVersion(
    input: Omit<ProviderPricingVersionDTO, "pricingId" | "createdAt">
  ): Promise<ProviderPricingVersionDTO> {
    await this.ensureDefaultSeedData();
    const doc = await ProviderPricingVersionModel.create({
      ...input,
      pricingId: `price-${crypto.randomUUID().slice(0, 10)}`,
      effectiveFrom: new Date(input.effectiveFrom),
    });
    return {
      ...input,
      pricingId: doc.pricingId,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async recordProviderUsage(input: {
    provider: TrackedProviderName;
    service: TrackedServiceCategory;
    feature: string;
    userId?: string | null;
    requestQuantity?: number;
    inputTokens?: number;
    outputTokens?: number;
    status: "success" | "failure";
    latencyMs: number;
  }): Promise<ProviderUsageRecordDTO> {
    const catalog = await this.listPricingCatalog();
    const now = new Date();
    const pricing = selectApplicablePricing(
      catalog,
      input.provider,
      input.service,
      now
    );
    const estimatedCostUsd = calculateEstimatedProviderCostUsd({
      pricing,
      requestQuantity: input.requestQuantity ?? 1,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
    });
    const doc = await ProviderUsageRecordModel.create({
      recordId: `usg-${crypto.randomUUID().slice(0, 12)}`,
      provider: input.provider,
      service: input.service,
      feature: input.feature,
      userIdHash: input.userId ? hashAnalyticsUserId(input.userId) : null,
      dateKey: now.toISOString().slice(0, 10),
      monthKey: now.toISOString().slice(0, 7),
      requestQuantity: input.requestQuantity ?? 1,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
      status: input.status,
      latencyMs: input.latencyMs,
      pricingVersionId: pricing?.pricingId ?? null,
      currency: "USD",
      estimatedCostUsd,
    });
    return {
      recordId: doc.recordId,
      provider: doc.provider as TrackedProviderName,
      service: doc.service as TrackedServiceCategory,
      feature: doc.feature,
      userIdHash: doc.userIdHash ?? null,
      requestQuantity: doc.requestQuantity,
      inputTokens: doc.inputTokens,
      outputTokens: doc.outputTokens,
      status: doc.status,
      latencyMs: doc.latencyMs,
      pricingVersionId: doc.pricingVersionId ?? null,
      currency: "USD",
      estimatedCostUsd: doc.estimatedCostUsd ?? null,
      timestamp: doc.createdAt.toISOString(),
    };
  }

  async listProviderUsage(query: {
    provider?: TrackedProviderName;
    service?: TrackedServiceCategory;
    feature?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
  }): Promise<ProviderUsageRecordDTO[]> {
    const filter: Record<string, unknown> = {};
    if (query.provider) filter.provider = query.provider;
    if (query.service) filter.service = query.service;
    if (query.feature) filter.feature = query.feature;
    if (query.fromDate || query.toDate) {
      const range: Record<string, Date> = {};
      if (query.fromDate) range.$gte = new Date(query.fromDate);
      if (query.toDate) range.$lte = new Date(query.toDate);
      filter.createdAt = range;
    }
    const docs = await ProviderUsageRecordModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Math.max(1, query.limit ?? 200)))
      .lean();
    return docs.map((d) => ({
      recordId: d.recordId,
      provider: d.provider as TrackedProviderName,
      service: d.service as TrackedServiceCategory,
      feature: d.feature,
      userIdHash: d.userIdHash ?? null,
      requestQuantity: d.requestQuantity,
      inputTokens: d.inputTokens,
      outputTokens: d.outputTokens,
      status: d.status,
      latencyMs: d.latencyMs,
      pricingVersionId: d.pricingVersionId ?? null,
      currency: "USD",
      estimatedCostUsd: d.estimatedCostUsd ?? null,
      timestamp:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt),
    }));
  }

  async getSpendTotals(
    utcDateKey: string,
    utcMonthKey: string
  ): Promise<{ dailySpendUsd: number; monthlySpendUsd: number }> {
    const [provRows, aiRows] = await Promise.all([
      ProviderUsageRecordModel.find({ monthKey: utcMonthKey })
        .select({ dateKey: 1, estimatedCostUsd: 1 })
        .lean(),
      AIUsageModel.find({ dateKey: { $regex: `^${utcMonthKey}` } })
        .select({ dateKey: 1, estimatedCostUsd: 1 })
        .lean(),
    ]);
    let dailySpendUsd = 0;
    let monthlySpendUsd = 0;
    for (const r of provRows) {
      if (typeof r.estimatedCostUsd !== "number") continue;
      monthlySpendUsd += r.estimatedCostUsd;
      if (r.dateKey === utcDateKey) dailySpendUsd += r.estimatedCostUsd;
    }
    for (const r of aiRows) {
      if (typeof r.estimatedCostUsd !== "number") continue;
      monthlySpendUsd += r.estimatedCostUsd;
      if (r.dateKey === utcDateKey) dailySpendUsd += r.estimatedCostUsd;
    }
    return {
      dailySpendUsd: Number(dailySpendUsd.toFixed(6)),
      monthlySpendUsd: Number(monthlySpendUsd.toFixed(6)),
    };
  }

  async createInvoiceReconciliation(input: {
    provider: TrackedProviderName;
    billingPeriod: string;
    actualBilledUsd: number;
    invoiceReference: string;
    notes: string;
    recordedByAdminId: string;
  }): Promise<ProviderInvoiceReconciliationDTO> {
    const estRows = await ProviderUsageRecordModel.find({
      provider: input.provider,
      monthKey: input.billingPeriod,
    }).lean();
    const hasEst = estRows.some((r) => typeof r.estimatedCostUsd === "number");
    const estSum = hasEst
      ? Number(
          estRows
            .reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0)
            .toFixed(4)
        )
      : null;
    const varianceUsd =
      estSum !== null
        ? Number((input.actualBilledUsd - estSum).toFixed(4))
        : null;
    const doc = await ProviderInvoiceReconciliationModel.create({
      reconciliationId: `inv-${crypto.randomUUID().slice(0, 10)}`,
      provider: input.provider,
      billingPeriod: input.billingPeriod,
      actualBilledUsd: input.actualBilledUsd,
      estimatedUsageUsd: estSum,
      varianceUsd,
      invoiceReference: input.invoiceReference,
      notes: input.notes,
      recordedByAdminId: input.recordedByAdminId,
    });
    return {
      reconciliationId: doc.reconciliationId,
      provider: doc.provider as TrackedProviderName,
      billingPeriod: doc.billingPeriod,
      actualBilledUsd: doc.actualBilledUsd,
      estimatedUsageUsd: doc.estimatedUsageUsd ?? null,
      varianceUsd: doc.varianceUsd ?? null,
      invoiceReference: doc.invoiceReference,
      notes: doc.notes,
      recordedByAdminId: doc.recordedByAdminId,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async listInvoiceReconciliations(): Promise<
    ProviderInvoiceReconciliationDTO[]
  > {
    const docs = await ProviderInvoiceReconciliationModel.find({})
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => ({
      reconciliationId: d.reconciliationId,
      provider: d.provider as TrackedProviderName,
      billingPeriod: d.billingPeriod,
      actualBilledUsd: d.actualBilledUsd,
      estimatedUsageUsd: d.estimatedUsageUsd ?? null,
      varianceUsd: d.varianceUsd ?? null,
      invoiceReference: d.invoiceReference,
      notes: d.notes,
      recordedByAdminId: d.recordedByAdminId,
      createdAt:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt),
    }));
  }

  async listAdminSupportTickets(query: {
    status?: SupportTicketStatus | "all";
    priority?: SupportTicketPriority | "all";
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: AdminSupportTicketDetailDTO[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== "all") filter.status = query.status;
    if (query.priority && query.priority !== "all")
      filter.priority = query.priority;
    if (query.category && query.category !== "all")
      filter.category = query.category;
    if (query.search?.trim()) {
      const rx = new RegExp(
        query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [{ subject: rx }, { description: rx }, { ticketId: rx }];
    }
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const [docs, total] = await Promise.all([
      SupportTicketModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      SupportTicketModel.countDocuments(filter),
    ]);
    const userIds = Array.from(new Set(docs.map((d) => d.userId)));
    const profiles = await UserProfileModel.find({
      userId: { $in: userIds },
    })
      .select({ userId: 1, email: 1 })
      .lean();
    const emailMap = new Map(profiles.map((p) => [p.userId, p.email]));
    return {
      items: docs.map((d) => ({
        ...toSupportTicketDTO(d),
        internalNotes: Array.isArray(d.internalNotes) ? d.internalNotes : [],
        userEmail: emailMap.get(d.userId) ?? null,
        hasAttachment: Boolean(d.attachmentName),
      })),
      total,
    };
  }

  async getAdminSupportTicket(
    ticketId: string
  ): Promise<AdminSupportTicketDetailDTO | null> {
    const doc = await SupportTicketModel.findOne({ ticketId });
    if (!doc) return null;
    const prof = await UserProfileModel.findOne({ userId: doc.userId })
      .select({ email: 1 })
      .lean();
    return {
      ...toSupportTicketDTO(doc),
      internalNotes: Array.isArray(doc.internalNotes) ? doc.internalNotes : [],
      userEmail: prof?.email ?? null,
      hasAttachment: Boolean(doc.attachmentName),
    };
  }

  async updateAdminSupportTicket(
    ticketId: string,
    patch: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      assignedAdminId?: string | null;
      reply?: { authorLabel: string; body: string };
      internalNote?: { adminId: string; body: string };
    }
  ): Promise<AdminSupportTicketDetailDTO | null> {
    const doc = await SupportTicketModel.findOne({ ticketId });
    if (!doc) return null;
    const now = new Date().toISOString();
    if (patch.status) doc.status = patch.status;
    if (patch.priority) doc.priority = patch.priority;
    if (patch.assignedAdminId !== undefined)
      doc.assignedAdminId = patch.assignedAdminId;
    if (patch.reply) {
      doc.replies.push({
        replyId: `rep-${crypto.randomUUID().slice(0, 8)}`,
        authorType: "admin",
        authorLabel: patch.reply.authorLabel,
        body: patch.reply.body,
        createdAt: now,
      });
    }
    if (patch.internalNote) {
      doc.internalNotes.push({
        noteId: `note-${crypto.randomUUID().slice(0, 8)}`,
        adminId: patch.internalNote.adminId,
        body: patch.internalNote.body,
        createdAt: now,
      });
    }
    await doc.save();
    return this.getAdminSupportTicket(ticketId);
  }

  async listAnnouncements(): Promise<AnnouncementDTO[]> {
    const docs = await AnnouncementModel.find({}).sort({ createdAt: -1 });
    return docs.map(toAnnouncementDTO);
  }

  async createAnnouncement(input: {
    title: string;
    body: string;
    audience: AnnouncementAudience;
    scheduledFor: string | null;
    testModeOnly: boolean;
    createdByAdminId: string;
  }): Promise<AnnouncementDTO> {
    const doc = await AnnouncementModel.create({
      announcementId: `ann-${crypto.randomUUID().slice(0, 10)}`,
      title: input.title,
      body: input.body,
      audience: input.audience,
      status: input.scheduledFor ? "scheduled" : "draft",
      scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
      testModeOnly: input.testModeOnly,
      createdByAdminId: input.createdByAdminId,
    });
    return toAnnouncementDTO(doc);
  }

  async getAnnouncementEligibleRecipients(
    audience: AnnouncementAudience
  ): Promise<{ userIds: string[]; pushTokens: string[] }> {
    const optedInPrefs = await NotificationPreferenceModel.find({
      appAnnouncements: true,
      pushEnabled: true,
    })
      .select({ userId: 1 })
      .lean();
    let userIds = optedInPrefs.map((p) => p.userId);
    if (audience === "upcoming_trip_owners" && userIds.length > 0) {
      const withTrips = await ItineraryModel.distinct("userId", {
        userId: { $in: userIds },
      });
      userIds = withTrips as string[];
    }
    const tokenDocs = await DevicePushTokenModel.find({
      userId: { $in: userIds },
      isValid: true,
    })
      .select({ token: 1 })
      .lean();
    return { userIds, pushTokens: tokenDocs.map((t) => t.token) };
  }

  async markAnnouncementSent(
    announcementId: string,
    eligibleRecipientCount: number,
    deliveredCount: number
  ): Promise<AnnouncementDTO | null> {
    const doc = await AnnouncementModel.findOneAndUpdate(
      { announcementId },
      {
        $set: {
          status: "sent",
          sentAt: new Date(),
          eligibleRecipientCount,
          deliveredCount,
        },
      },
      { new: true }
    );
    return doc ? toAnnouncementDTO(doc) : null;
  }

  async cancelAnnouncement(
    announcementId: string
  ): Promise<AnnouncementDTO | null> {
    const doc = await AnnouncementModel.findOneAndUpdate(
      { announcementId, status: { $in: ["draft", "scheduled"] } },
      { $set: { status: "cancelled" } },
      { new: true }
    );
    return doc ? toAnnouncementDTO(doc) : null;
  }

  async recordAnalyticsEvent(input: {
    eventName: AnalyticsEventName;
    userId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<AnalyticsEventDTO> {
    const now = new Date();
    const doc = await AnalyticsEventModel.create({
      eventId: `evt-${crypto.randomUUID().slice(0, 12)}`,
      eventName: input.eventName,
      userIdHash: input.userId ? hashAnalyticsUserId(input.userId) : null,
      dateKey: now.toISOString().slice(0, 10),
      metadata: input.metadata ?? {},
    });
    return {
      eventId: doc.eventId,
      eventName: doc.eventName,
      userIdHash: doc.userIdHash ?? null,
      metadata: doc.metadata ?? {},
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async getAnalyticsSummary(rangeDays: number) {
    const cutoff = new Date(Date.now() - rangeDays * 86_400_000);
    const [events, itineraries] = await Promise.all([
      AnalyticsEventModel.find({ createdAt: { $gte: cutoff } }).lean(),
      ItineraryModel.find({}).select({ tripRequest: 1 }).limit(500).lean(),
    ]);
    const countsByEvent: Record<string, number> = {};
    const hashes = new Set<string>();
    for (const e of events) {
      countsByEvent[e.eventName] = (countsByEvent[e.eventName] ?? 0) + 1;
      if (e.userIdHash) hashes.add(e.userIdHash);
    }
    const destCounts = new Map<string, number>();
    const transportBreakdown: Record<string, number> = {};
    for (const it of itineraries) {
      for (const d of it.tripRequest?.destinations ?? []) {
        destCounts.set(d.name, (destCounts.get(d.name) ?? 0) + 1);
      }
      const mode = it.tripRequest?.transport?.mode;
      if (mode) transportBreakdown[mode] = (transportBreakdown[mode] ?? 0) + 1;
    }
    return {
      rangeDays,
      totalEvents: events.length,
      countsByEvent,
      uniqueTrackedUsers: hashes.size,
      popularDestinations: Array.from(destCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      transportBreakdown,
    };
  }

  async getSystemHealth(runtimeInputs: {
    aiConfigured: boolean;
    geoProviderName: string;
    weatherProviderName: string;
  }): Promise<ServiceHealthRecordDTO[]> {
    const cfg = await this.getApplicationConfig();
    const [failedJobCount, queuedJobCount] = await Promise.all([
      GenerationJobModel.countDocuments({ status: "failed" }),
      GenerationJobModel.countDocuments({ status: "queued" }),
    ]);
    const records = buildBaselineHealthRecords({
      databaseConnected: getDatabaseStatus() === "connected",
      aiConfigured: runtimeInputs.aiConfigured,
      geoProviderName: runtimeInputs.geoProviderName,
      weatherProviderName: runtimeInputs.weatherProviderName,
      failedJobCount,
      queuedJobCount,
      maintenanceMode: cfg.maintenanceMode,
      emergencyAiDisabled: cfg.costControls.emergencyAiDisabled,
    });
    for (const r of records) {
      await ServiceHealthRecordModel.updateOne(
        { serviceKey: r.serviceKey },
        {
          $set: {
            displayName: r.displayName,
            status: r.status,
            lastCheckedAt: new Date(r.lastCheckedAt),
            ...(r.lastSuccessfulCheckAt
              ? { lastSuccessfulCheckAt: new Date(r.lastSuccessfulCheckAt) }
              : {}),
            latencyMs: r.latencyMs,
            sanitizedDetail: r.sanitizedDetail,
          },
        },
        { upsert: true }
      ).catch(() => {});
    }
    return records;
  }

  async getDashboardMetrics(
    rangeDays: number,
    runtimeInputs: {
      aiConfigured: boolean;
      geoProviderName: string;
      weatherProviderName: string;
    }
  ): Promise<AdminDashboardMetricsDTO> {
    await this.ensureDefaultSeedData();
    const nowMs = Date.now();
    const cutoff = new Date(nowMs - rangeDays * 86_400_000);
    const dauCutoff = new Date(nowMs - 86_400_000);

    const [
      totalRegistered,
      newRegistrations,
      totalGenerated,
      successfulGenerations,
      failedGenerations,
      pendingSupportTickets,
      analyticsTotal,
      dauUsers,
      mauUsers,
      aiRows,
      provRows,
      jobDocs,
      userStates,
      serviceHealth,
    ] = await Promise.all([
      UserProfileModel.countDocuments({ isDeleted: { $ne: true } }),
      UserProfileModel.countDocuments({
        isDeleted: { $ne: true },
        createdAt: { $gte: cutoff },
      }),
      ItineraryModel.countDocuments({}),
      GenerationJobModel.countDocuments({ status: "completed" }),
      GenerationJobModel.countDocuments({ status: "failed" }),
      SupportTicketModel.countDocuments({
        status: { $nin: ["resolved", "closed"] },
      }),
      AnalyticsEventModel.countDocuments({}),
      AnalyticsEventModel.distinct("userIdHash", {
        createdAt: { $gte: dauCutoff },
        userIdHash: { $ne: null },
      }),
      AnalyticsEventModel.distinct("userIdHash", {
        createdAt: { $gte: cutoff },
        userIdHash: { $ne: null },
      }),
      AIUsageModel.find({ createdAt: { $gte: cutoff } }).lean(),
      ProviderUsageRecordModel.find({ createdAt: { $gte: cutoff } }).lean(),
      GenerationJobModel.find({}).select({ status: 1 }).lean(),
      ItineraryUserStateModel.find({}).select({ lifecycleStatus: 1 }).lean(),
      this.getSystemHealth(runtimeInputs),
    ]);

    let upcomingTrips = 0;
    let ongoingTrips = 0;
    let completedTrips = 0;
    for (const s of userStates) {
      if (s.lifecycleStatus === "ongoing") ongoingTrips += 1;
      else if (s.lifecycleStatus === "completed") completedTrips += 1;
      else if (s.lifecycleStatus === "planned") upcomingTrips += 1;
    }
    const jobsByStatus: Record<string, number> = {};
    for (const j of jobDocs) {
      jobsByStatus[j.status] = (jobsByStatus[j.status] ?? 0) + 1;
    }

    let spend = 0;
    let hasCost = false;
    for (const a of aiRows) {
      if (typeof a.estimatedCostUsd === "number") {
        spend += a.estimatedCostUsd;
        hasCost = true;
      }
    }
    for (const p of provRows) {
      if (typeof p.estimatedCostUsd === "number") {
        spend += p.estimatedCostUsd;
        hasCost = true;
      }
    }

    const daysToBuild = Math.min(30, Math.max(1, rangeDays));
    const seriesMap = new Map<
      string,
      {
        date: string;
        registrations: number;
        generations: number;
        aiRequests: number;
        estimatedCostUsd: number;
      }
    >();
    for (let i = daysToBuild - 1; i >= 0; i -= 1) {
      const key = new Date(nowMs - i * 86_400_000).toISOString().slice(0, 10);
      seriesMap.set(key, {
        date: key,
        registrations: 0,
        generations: 0,
        aiRequests: 0,
        estimatedCostUsd: 0,
      });
    }
    for (const a of aiRows) {
      const bucket = seriesMap.get(a.dateKey);
      if (bucket) {
        bucket.aiRequests += a.requestCount ?? 1;
        bucket.estimatedCostUsd = Number(
          (bucket.estimatedCostUsd + (a.estimatedCostUsd ?? 0)).toFixed(6)
        );
      }
    }

    return {
      rangeDays,
      metricDefinitions: METRIC_DEFINITIONS,
      users: {
        totalRegistered,
        newRegistrations,
        dailyActiveUsers: analyticsTotal > 0 ? dauUsers.length : null,
        monthlyActiveUsers: analyticsTotal > 0 ? mauUsers.length : null,
        activeUsersSourceNote:
          analyticsTotal > 0
            ? "Computed from privacy-consented AnalyticsEvent records."
            : "Unavailable until consented analytics events are recorded.",
      },
      trips: {
        totalGenerated,
        successfulGenerations,
        failedGenerations,
        upcomingTrips,
        ongoingTrips,
        completedTrips,
      },
      operations: {
        aiRequestVolume: aiRows.length + provRows.length,
        estimatedApiSpendUsd: hasCost ? Number(spend.toFixed(6)) : null,
        pendingSupportTickets,
        jobsByStatus,
      },
      series: Array.from(seriesMap.values()),
      serviceHealth,
    };
  }
}

export function createAdminRepository(
  plannerRepository?: unknown
): AdminRepository {
  if (plannerRepository instanceof InMemoryPlannerRepository) {
    return new InMemoryAdminRepository(plannerRepository);
  }
  return new MongoAdminRepository();
}

export { computePercentile, getUtcDateKey, AccountDeletionRequestModel, mongoose };
