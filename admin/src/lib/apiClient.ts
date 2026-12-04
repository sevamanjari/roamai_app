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
  AnnouncementAudience,
  AnnouncementDTO,
  AppConfigVersionHistoryItemDTO,
  ApplicationConfigurationDTO,
  CostControlConfigDTO,
  DestinationContentDTO,
  DestinationContentStatus,
  PromptFeatureKey,
  PromptVersionDTO,
  ProviderInvoiceReconciliationDTO,
  ProviderPricingVersionDTO,
  ProviderUsageRecordDTO,
  ServiceHealthRecordDTO,
  TrackedProviderName,
  TrackedServiceCategory,
} from "./types";

const TOKEN_STORAGE_KEY = "roamai_admin_access_token";
const MFA_TOKEN_STORAGE_KEY = "roamai_admin_mfa_token";

export function getAdminApiBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_ADMIN_API_BASE_URL?.trim() ||
    "http://localhost:4000";
  return raw.replace(/\/+$/, "");
}

export function getStoredAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAdminToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  else window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function getStoredMfaToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(MFA_TOKEN_STORAGE_KEY);
}

export function setStoredMfaToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.sessionStorage.setItem(MFA_TOKEN_STORAGE_KEY, token);
  else window.sessionStorage.removeItem(MFA_TOKEN_STORAGE_KEY);
}

export class AdminApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function adminFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    useMfaToken?: boolean;
  } = {}
): Promise<T> {
  const { method = "GET", body, useMfaToken = false } = options;
  const bearer = useMfaToken ? getStoredMfaToken() : getStoredAdminToken();
  const res = await fetch(`${getAdminApiBaseUrl()}/api/admin${path}`, {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    if (res.status === 401 && !useMfaToken) {
      setStoredAdminToken(null);
    }
    throw new AdminApiError(
      res.status || 500,
      json?.error?.code || "ADMIN_API_ERROR",
      json?.error?.message || "Administrative request failed."
    );
  }
  return json.data as T;
}

export function hasPermission(
  admin: AdminAccountDTO | null | undefined,
  permission: AdminPermission
): boolean {
  if (!admin) return false;
  return admin.effectivePermissions.includes(permission);
}

export const AdminApi = {
  login(input: { email: string; password: string; deviceLabel?: string }) {
    return adminFetch<{
      mfaRequired: boolean;
      mfaMethod: "email";
      maskedEmail: string;
      expiresInSeconds: number;
      token: string;
      sessionId: string;
      admin: AdminAccountDTO;
    }>("/auth/login", { method: "POST", body: input });
  },

  resendMfaCode() {
    return adminFetch<{
      sent: boolean;
      maskedEmail: string;
      expiresInSeconds: number;
    }>("/auth/mfa/resend", { method: "POST", useMfaToken: true });
  },

  verifyMfa(code: string) {
    return adminFetch<{
      token: string;
      sessionId: string;
      admin: AdminAccountDTO;
    }>("/auth/mfa/verify", {
      method: "POST",
      body: { code },
      useMfaToken: true,
    });
  },

  requestPasswordReset(email: string) {
    return adminFetch<{
      resetRequested: boolean;
      previewResetCode?: string;
    }>("/auth/password-reset/request", {
      method: "POST",
      body: { email },
    });
  },

  confirmPasswordReset(input: {
    email: string;
    resetCode: string;
    newPassword: string;
  }) {
    return adminFetch<{ resetCompleted: boolean }>(
      "/auth/password-reset/confirm",
      { method: "POST", body: input }
    );
  },

  async getMe(): Promise<{ admin: AdminAccountDTO; sessionId: string }> {
    const raw = await adminFetch<
      { admin: AdminAccountDTO; sessionId: string } | AdminAccountDTO
    >("/auth/me");
    if (raw && "admin" in raw) {
      return raw;
    }
    return { admin: raw, sessionId: "" };
  },

  logout() {
    return adminFetch<{ loggedOut: boolean }>("/auth/logout", {
      method: "POST",
    });
  },

  logoutAll() {
    return adminFetch<{ revokedAll: boolean }>("/auth/logout-all", {
      method: "POST",
    });
  },

  listSessions() {
    return adminFetch<AdminSessionDTO[]>("/auth/sessions");
  },

  revokeSession(sessionId: string) {
    return adminFetch<{ revoked: boolean }>(`/auth/sessions/${sessionId}`, {
      method: "DELETE",
    });
  },

  getDashboard(rangeDays = 30) {
    return adminFetch<AdminDashboardMetricsDTO>(
      `/dashboard?rangeDays=${rangeDays}`
    );
  },

  getAnalytics(rangeDays = 30) {
    return adminFetch<{
      rangeDays: number;
      totalEvents: number;
      countsByEvent: Record<string, number>;
      uniqueTrackedUsers: number;
      popularDestinations: { name: string; count: number }[];
      transportBreakdown: Record<string, number>;
    }>(`/analytics?rangeDays=${rangeDays}`);
  },

  listUsers(params: {
    search?: string;
    verificationStatus?: string;
    accountStatus?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.verificationStatus && params.verificationStatus !== "all") {
      qs.set("verificationStatus", params.verificationStatus);
    }
    if (params.accountStatus && params.accountStatus !== "all") {
      qs.set("accountStatus", params.accountStatus);
    }
    qs.set("page", String(params.page ?? 1));
    qs.set("limit", String(params.limit ?? 20));
    return adminFetch<{ items: AdminUserSummaryDTO[]; total: number }>(
      `/users?${qs.toString()}`
    );
  },

  getUserDetail(userId: string) {
    return adminFetch<AdminUserDetailDTO>(`/users/${userId}`);
  },

  suspendUser(userId: string, reason: string) {
    return adminFetch<AdminUserSummaryDTO>(`/users/${userId}/suspend`, {
      method: "POST",
      body: { reason },
    });
  },

  restoreUser(userId: string, reason: string) {
    return adminFetch<AdminUserSummaryDTO>(`/users/${userId}/restore`, {
      method: "POST",
      body: { reason },
    });
  },

  updateUserLimits(
    userId: string,
    input: {
      dailyGenerationLimit: number | null;
      dailyAssistantLimit: number | null;
      reason: string;
    }
  ) {
    return adminFetch<AdminUserSummaryDTO>(`/users/${userId}/limits`, {
      method: "PATCH",
      body: input,
    });
  },

  listTrips(params: {
    search?: string;
    generationStatus?: string;
    lifecycleStatus?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.generationStatus) {
      qs.set("generationStatus", params.generationStatus);
    }
    if (params.lifecycleStatus) {
      qs.set("lifecycleStatus", params.lifecycleStatus);
    }
    qs.set("page", String(params.page ?? 1));
    qs.set("limit", String(params.limit ?? 25));
    return adminFetch<{ items: AdminTripOperationRowDTO[]; total: number }>(
      `/trips?${qs.toString()}`
    );
  },

  listJobs(params: {
    jobType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.jobType) qs.set("jobType", params.jobType);
    if (params.status) qs.set("status", params.status);
    qs.set("page", String(params.page ?? 1));
    qs.set("limit", String(params.limit ?? 25));
    return adminFetch<{ items: AdminBackgroundJobDTO[]; total: number }>(
      `/jobs?${qs.toString()}`
    );
  },

  retryJob(jobId: string) {
    return adminFetch<unknown>(`/jobs/${jobId}/retry`, { method: "POST" });
  },

  listDestinations(params?: {
    status?: DestinationContentStatus;
    search?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    return adminFetch<DestinationContentDTO[]>(
      `/destinations${qs.toString() ? `?${qs.toString()}` : ""}`
    );
  },

  createDestination(body: Record<string, unknown>) {
    return adminFetch<DestinationContentDTO>("/destinations", {
      method: "POST",
      body,
    });
  },

  updateDestination(id: string, body: Record<string, unknown>) {
    return adminFetch<DestinationContentDTO>(`/destinations/${id}`, {
      method: "PUT",
      body,
    });
  },

  updateDestinationStatus(
    id: string,
    status: DestinationContentStatus,
    reason?: string
  ) {
    return adminFetch<DestinationContentDTO>(`/destinations/${id}/status`, {
      method: "PATCH",
      body: { status, ...(reason ? { reason } : {}) },
    });
  },

  uploadDestinationImage(
    id: string,
    body: {
      mimeType: "image/jpeg" | "image/png" | "image/webp";
      base64Data: string;
      attribution: string;
      rightsConfirmed: true;
    }
  ) {
    return adminFetch<DestinationContentDTO>(`/destinations/${id}/image`, {
      method: "POST",
      body,
    });
  },

  getAiMetrics() {
    return adminFetch<{
      totalRequests: number;
      requestsByFeature: Record<string, number>;
      requestsByModel: Record<string, number>;
      inputTokens: number;
      outputTokens: number;
      successRatePct: number | null;
      failureRatePct: number | null;
      avgLatencyMs: number | null;
      p95LatencyMs: number | null;
      estimatedCostUsd: number | null;
      config: ApplicationConfigurationDTO;
    }>("/ai/metrics");
  },

  updateAiConfig(body: Record<string, unknown>) {
    return adminFetch<ApplicationConfigurationDTO>("/ai/config", {
      method: "PATCH",
      body,
    });
  },

  listPrompts(feature?: PromptFeatureKey) {
    return adminFetch<PromptVersionDTO[]>(
      `/prompts${feature ? `?feature=${feature}` : ""}`
    );
  },

  createPromptDraft(body: {
    feature: PromptFeatureKey;
    version: string;
    title: string;
    editableGuidance: string;
    changeNote: string;
  }) {
    return adminFetch<PromptVersionDTO>("/prompts", {
      method: "POST",
      body,
    });
  },

  publishPrompt(promptId: string) {
    return adminFetch<PromptVersionDTO>(`/prompts/${promptId}/publish`, {
      method: "POST",
    });
  },

  rollbackPrompt(feature: PromptFeatureKey, targetPromptId: string) {
    return adminFetch<PromptVersionDTO>(`/prompts/${feature}/rollback`, {
      method: "POST",
      body: { targetPromptId },
    });
  },

  testPrompt(promptId: string) {
    return adminFetch<{
      schemaValid: boolean;
      dryRunOnly: boolean;
      renderedSystemPreview: string;
      syntheticCheck: Record<string, unknown>;
    }>(`/prompts/${promptId}/test`, { method: "POST" });
  },

  getUsageSummary(params?: {
    provider?: TrackedProviderName;
    service?: TrackedServiceCategory;
    fromDate?: string;
    toDate?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.provider) qs.set("provider", params.provider);
    if (params?.service) qs.set("service", params.service);
    if (params?.fromDate) qs.set("fromDate", params.fromDate);
    if (params?.toDate) qs.set("toDate", params.toDate);
    return adminFetch<{
      records: ProviderUsageRecordDTO[];
      byProvider: Record<
        string,
        { requests: number; estimatedCostUsd: number | null }
      >;
      byFeature: Record<
        string,
        { requests: number; estimatedCostUsd: number | null }
      >;
      spendTotals: { dailySpendUsd: number; monthlySpendUsd: number };
      thresholdEvaluation: {
        allowed: boolean;
        warningTriggered: boolean;
        reason: string | null;
      };
      costControls: CostControlConfigDTO;
      disclaimer: string;
    }>(`/usage${qs.toString() ? `?${qs.toString()}` : ""}`);
  },

  listPricing() {
    return adminFetch<ProviderPricingVersionDTO[]>("/pricing");
  },

  createPricing(body: Record<string, unknown>) {
    return adminFetch<ProviderPricingVersionDTO>("/pricing", {
      method: "POST",
      body,
    });
  },

  updateCostControls(body: Record<string, unknown>) {
    return adminFetch<CostControlConfigDTO>("/cost-controls", {
      method: "PATCH",
      body,
    });
  },

  listInvoices() {
    return adminFetch<ProviderInvoiceReconciliationDTO[]>("/invoices");
  },

  createInvoice(body: {
    provider: TrackedProviderName;
    billingPeriod: string;
    actualBilledUsd: number;
    invoiceReference: string;
    notes: string;
  }) {
    return adminFetch<ProviderInvoiceReconciliationDTO>("/invoices", {
      method: "POST",
      body,
    });
  },

  getHealth() {
    return adminFetch<ServiceHealthRecordDTO[]>("/health");
  },

  listSupportTickets(params?: { status?: string; priority?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.priority) qs.set("priority", params.priority);
    return adminFetch<{
      items: AdminSupportTicketDetailDTO[];
      total: number;
    }>(`/support/tickets${qs.toString() ? `?${qs.toString()}` : ""}`);
  },

  getSupportTicket(ticketId: string) {
    return adminFetch<AdminSupportTicketDetailDTO>(
      `/support/tickets/${ticketId}`
    );
  },

  updateSupportTicket(ticketId: string, body: Record<string, unknown>) {
    return adminFetch<AdminSupportTicketDetailDTO>(
      `/support/tickets/${ticketId}`,
      { method: "PATCH", body }
    );
  },

  listAnnouncements() {
    return adminFetch<AnnouncementDTO[]>("/notifications");
  },

  createAnnouncement(body: {
    title: string;
    body: string;
    audience: AnnouncementAudience;
    testModeOnly: boolean;
  }) {
    return adminFetch<AnnouncementDTO>("/notifications", {
      method: "POST",
      body,
    });
  },

  sendAnnouncement(announcementId: string) {
    return adminFetch<AnnouncementDTO>(
      `/notifications/${announcementId}/send`,
      { method: "POST", body: { confirmMassDelivery: true } }
    );
  },

  cancelAnnouncement(announcementId: string) {
    return adminFetch<AnnouncementDTO>(
      `/notifications/${announcementId}/cancel`,
      { method: "POST" }
    );
  },

  getConfig() {
    return adminFetch<ApplicationConfigurationDTO>("/config");
  },

  getConfigHistory() {
    return adminFetch<AppConfigVersionHistoryItemDTO[]>("/config/history");
  },

  updateConfig(body: Record<string, unknown>) {
    return adminFetch<ApplicationConfigurationDTO>("/config", {
      method: "PATCH",
      body,
    });
  },

  rollbackConfig(targetVersion: number, reason: string) {
    return adminFetch<ApplicationConfigurationDTO>("/config/rollback", {
      method: "POST",
      body: { targetVersion, reason },
    });
  },

  listRoles() {
    return adminFetch<{
      roles: AdminRoleDefinitionDTO[];
      allPermissions: AdminPermission[];
    }>("/roles");
  },

  updateRolePermissions(
    roleSlug: AdminRoleSlug,
    permissions: AdminPermission[],
    reason: string
  ) {
    return adminFetch<AdminRoleDefinitionDTO>(
      `/roles/${roleSlug}/permissions`,
      { method: "PATCH", body: { permissions, reason } }
    );
  },

  listAdminAccounts() {
    return adminFetch<AdminAccountDTO[]>("/accounts");
  },

  createAdminAccount(body: {
    email: string;
    name: string;
    password: string;
    roleSlug: AdminRoleSlug;
    extraPermissions: AdminPermission[];
  }) {
    return adminFetch<AdminAccountDTO>("/accounts", { method: "POST", body });
  },

  updateAdminAccount(
    adminId: string,
    body: {
      roleSlug: AdminRoleSlug;
      isActive?: boolean;
      extraPermissions?: AdminPermission[];
      reason: string;
    }
  ) {
    return adminFetch<AdminAccountDTO>(`/accounts/${adminId}`, {
      method: "PATCH",
      body,
    });
  },

  listAuditLogs(params?: {
    action?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.action) qs.set("action", params.action);
    if (params?.resourceType) qs.set("resourceType", params.resourceType);
    qs.set("page", String(params?.page ?? 1));
    qs.set("limit", String(params?.limit ?? 30));
    return adminFetch<{ items: AdminAuditLogDTO[]; total: number }>(
      `/audit-logs?${qs.toString()}`
    );
  },
};
