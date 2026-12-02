import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  AccountDeletionResultDTO,
  AccountSettingsBundleDTO,
  ApplicationPreferencesDTO,
  DataExportRequestDTO,
  PrivacyPreferencesDTO,
  PublicLinkOverviewItemDTO,
  SupportTicketCategory,
  SupportTicketDTO,
  UserProfileDTO,
  UserSessionDTO,
  UserTravelPreferencesDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import {
  backendRequest,
  clearAuthTokenCache,
  getActiveBearerToken,
  getApiBaseUrl,
} from "./backendClient";
import { getPlannerAccountId } from "./tripDraftService";

const LOCAL_PREFS_PREFIX = "@roamai_account_prefs_v1_";

export const AccountService = {
  async loadCachedSettingsBundle(
    user?: AuthUser | null
  ): Promise<Partial<AccountSettingsBundleDTO> | null> {
    const accountId = getPlannerAccountId(user);
    try {
      const raw = await AsyncStorage.getItem(`${LOCAL_PREFS_PREFIX}${accountId}`);
      return raw ? (JSON.parse(raw) as Partial<AccountSettingsBundleDTO>) : null;
    } catch {
      return null;
    }
  },

  async saveCachedSettingsBundle(
    user: AuthUser | null | undefined,
    bundle: Partial<AccountSettingsBundleDTO>
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    try {
      const existing = (await this.loadCachedSettingsBundle(user)) ?? {};
      await AsyncStorage.setItem(
        `${LOCAL_PREFS_PREFIX}${accountId}`,
        JSON.stringify({ ...existing, ...bundle })
      );
    } catch {
      // Non-fatal local preference cache failure
    }
  },

  async clearCachedAccountSettings(user?: AuthUser | null): Promise<void> {
    const accountId = getPlannerAccountId(user);
    try {
      await AsyncStorage.removeItem(`${LOCAL_PREFS_PREFIX}${accountId}`);
    } catch {
      // Ignore
    }
  },

  async getSettingsBundle(
    user?: AuthUser | null
  ): Promise<AccountSettingsBundleDTO> {
    const data = await backendRequest<AccountSettingsBundleDTO>(
      "/api/account/settings",
      { method: "GET", user }
    );
    await this.saveCachedSettingsBundle(user, data);
    return data;
  },

  async getProfile(user?: AuthUser | null): Promise<UserProfileDTO> {
    return backendRequest<UserProfileDTO>("/api/profile", {
      method: "GET",
      user,
    });
  },

  async updateProfile(
    patch: {
      displayName?: string;
      phoneNumber?: string | null;
      defaultDepartureCity?: string | null;
    },
    user?: AuthUser | null
  ): Promise<UserProfileDTO> {
    return backendRequest<UserProfileDTO>("/api/profile", {
      method: "PATCH",
      user,
      body: patch,
    });
  },

  async uploadAvatar(
    payload: {
      mimeType: "image/jpeg" | "image/png" | "image/webp";
      base64Data: string;
      fileName?: string;
    },
    user?: AuthUser | null
  ): Promise<UserProfileDTO> {
    return backendRequest<UserProfileDTO>("/api/profile/avatar", {
      method: "POST",
      user,
      body: payload,
    });
  },

  async removeAvatar(user?: AuthUser | null): Promise<UserProfileDTO> {
    return backendRequest<UserProfileDTO>("/api/profile/avatar", {
      method: "DELETE",
      user,
    });
  },

  async requestEmailChange(
    payload: { newEmail: string; confirmCurrentEmail: string },
    user?: AuthUser | null
  ): Promise<{
    profile: UserProfileDTO;
    expiresAt: string;
    verificationDeliveredVia: string;
    previewVerificationCode?: string;
  }> {
    return backendRequest("/api/profile/email/request-change", {
      method: "POST",
      user,
      body: payload,
    });
  },

  async confirmEmailChange(
    verificationCode: string,
    user?: AuthUser | null
  ): Promise<UserProfileDTO> {
    return backendRequest<UserProfileDTO>("/api/profile/email/confirm-change", {
      method: "POST",
      user,
      body: { verificationCode },
    });
  },

  async getTravelPreferences(
    user?: AuthUser | null
  ): Promise<UserTravelPreferencesDTO> {
    const data = await backendRequest<UserTravelPreferencesDTO>(
      "/api/preferences/travel",
      { method: "GET", user }
    );
    await this.saveCachedSettingsBundle(user, { travelPreferences: data });
    return data;
  },

  async updateTravelPreferences(
    patch: Partial<
      Omit<UserTravelPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >,
    user?: AuthUser | null
  ): Promise<UserTravelPreferencesDTO> {
    const updated = await backendRequest<UserTravelPreferencesDTO>(
      "/api/preferences/travel",
      { method: "PATCH", user, body: patch }
    );
    await this.saveCachedSettingsBundle(user, { travelPreferences: updated });
    return updated;
  },

  async resetTravelPreferences(
    user?: AuthUser | null
  ): Promise<UserTravelPreferencesDTO> {
    const reset = await backendRequest<UserTravelPreferencesDTO>(
      "/api/preferences/travel/reset",
      { method: "POST", user }
    );
    await this.saveCachedSettingsBundle(user, { travelPreferences: reset });
    return reset;
  },

  async getApplicationPreferences(
    user?: AuthUser | null
  ): Promise<ApplicationPreferencesDTO> {
    const data = await backendRequest<ApplicationPreferencesDTO>(
      "/api/preferences/app",
      { method: "GET", user }
    );
    await this.saveCachedSettingsBundle(user, { applicationPreferences: data });
    return data;
  },

  async updateApplicationPreferences(
    patch: Partial<
      Omit<ApplicationPreferencesDTO, "userId" | "schemaVersion" | "updatedAt">
    >,
    user?: AuthUser | null
  ): Promise<ApplicationPreferencesDTO> {
    const updated = await backendRequest<ApplicationPreferencesDTO>(
      "/api/preferences/app",
      { method: "PATCH", user, body: patch }
    );
    await this.saveCachedSettingsBundle(user, {
      applicationPreferences: updated,
    });
    return updated;
  },

  async getPrivacyPreferences(
    user?: AuthUser | null
  ): Promise<PrivacyPreferencesDTO> {
    const data = await backendRequest<PrivacyPreferencesDTO>(
      "/api/preferences/privacy",
      { method: "GET", user }
    );
    await this.saveCachedSettingsBundle(user, { privacyPreferences: data });
    return data;
  },

  async updatePrivacyPreferences(
    patch: Partial<
      Omit<
        PrivacyPreferencesDTO,
        "userId" | "schemaVersion" | "analyticsConsentUpdatedAt" | "updatedAt"
      >
    >,
    user?: AuthUser | null
  ): Promise<PrivacyPreferencesDTO> {
    const updated = await backendRequest<PrivacyPreferencesDTO>(
      "/api/preferences/privacy",
      { method: "PATCH", user, body: patch }
    );
    await this.saveCachedSettingsBundle(user, { privacyPreferences: updated });
    return updated;
  },

  async listSessions(user?: AuthUser | null): Promise<UserSessionDTO[]> {
    return backendRequest<UserSessionDTO[]>("/api/security/sessions", {
      method: "GET",
      user,
    });
  },

  async revokeSession(
    sessionId: string,
    user?: AuthUser | null
  ): Promise<{ revoked: boolean }> {
    return backendRequest(`/api/security/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      user,
    });
  },

  async logoutCurrentDevice(user?: AuthUser | null): Promise<void> {
    try {
      await backendRequest("/api/auth/logout", { method: "POST", user });
    } catch {
      // Offline or already revoked
    } finally {
      clearAuthTokenCache(user);
    }
  },

  async logoutAllDevices(user?: AuthUser | null): Promise<{ revokedCount: number }> {
    const res = await backendRequest<{ revokedCount: number }>(
      "/api/auth/logout-all",
      { method: "POST", user }
    );
    clearAuthTokenCache(user);
    return res;
  },

  async listAllSharedLinks(
    user?: AuthUser | null
  ): Promise<PublicLinkOverviewItemDTO[]> {
    return backendRequest<PublicLinkOverviewItemDTO[]>(
      "/api/security/shares",
      { method: "GET", user }
    );
  },

  async requestDataExport(user?: AuthUser | null): Promise<{
    exportRequest: DataExportRequestDTO;
    previewSummary: { tripsCount: number; draftsCount: number };
  }> {
    return backendRequest("/api/privacy/export", {
      method: "POST",
      user,
    });
  },

  async fetchExportJsonText(
    exportId: string,
    downloadToken: string,
    user?: AuthUser | null
  ): Promise<string> {
    const bearer = await getActiveBearerToken(user);
    const url = `${getApiBaseUrl()}/api/privacy/export/${encodeURIComponent(
      exportId
    )}/download?token=${encodeURIComponent(downloadToken)}`;
    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!response.ok) {
      throw new Error("Unable to download personal data export.");
    }
    return response.text();
  },

  async deleteAccount(
    payload: { confirmEmail: string; reason?: string },
    user?: AuthUser | null
  ): Promise<AccountDeletionResultDTO> {
    const res = await backendRequest<AccountDeletionResultDTO>(
      "/api/privacy/delete-account",
      {
        method: "POST",
        user,
        body: {
          confirmEmail: payload.confirmEmail,
          confirmPhrase: "DELETE",
          reason: payload.reason,
        },
      }
    );
    clearAuthTokenCache(user);
    await this.clearCachedAccountSettings(user);
    return res;
  },

  async listSupportTickets(
    user?: AuthUser | null
  ): Promise<SupportTicketDTO[]> {
    return backendRequest<SupportTicketDTO[]>("/api/support/tickets", {
      method: "GET",
      user,
    });
  },

  async submitSupportTicket(
    payload: {
      category: SupportTicketCategory;
      subject: string;
      description: string;
      attachmentMimeType?: "image/jpeg" | "image/png" | "image/webp";
      attachmentBase64?: string;
      attachmentName?: string;
      diagnosticsIncluded?: boolean;
      diagnosticsSummary?: Record<string, string>;
    },
    user?: AuthUser | null
  ): Promise<SupportTicketDTO> {
    return backendRequest<SupportTicketDTO>("/api/support/tickets", {
      method: "POST",
      user,
      body: payload,
    });
  },
};

