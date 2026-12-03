import type { PublicAppConfigDTO } from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { shouldSendAnalytics } from "../utils/platformHelpers";
import { backendRequest, getApiBaseUrl } from "./backendClient";

const PUBLIC_CONFIG_CACHE_KEY = "@roamai_public_config_v1";

interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

function getOptionalAsyncStorage(): AsyncStorageLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-async-storage/async-storage");
    const store = mod?.default ?? mod;
    if (typeof store?.getItem === "function" && typeof store?.setItem === "function") {
      return store as AsyncStorageLike;
    }
    return null;
  } catch {
    return null;
  }
}

export const PlatformService = {
  async loadCachedPublicConfig(): Promise<PublicAppConfigDTO | null> {
    const store = getOptionalAsyncStorage();
    if (!store) return null;
    try {
      const raw = await store.getItem(PUBLIC_CONFIG_CACHE_KEY);
      return raw ? (JSON.parse(raw) as PublicAppConfigDTO) : null;
    } catch {
      return null;
    }
  },

  async fetchPublicConfig(): Promise<PublicAppConfigDTO | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/config/public`, {
        method: "GET",
        signal: controller.signal,
      });
      const json = await response.json().catch(() => null);
      if (response.ok && json?.success && json?.data) {
        const cfg = json.data as PublicAppConfigDTO;
        const store = getOptionalAsyncStorage();
        if (store) {
          await store
            .setItem(PUBLIC_CONFIG_CACHE_KEY, JSON.stringify(cfg))
            .catch(() => {});
        }
        return cfg;
      }
      return await this.loadCachedPublicConfig();
    } catch {
      return await this.loadCachedPublicConfig();
    } finally {
      clearTimeout(timer);
    }
  },

  async trackEvent(params: {
    user: AuthUser;
    eventName:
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
    analyticsOptIn?: boolean;
    config?: PublicAppConfigDTO | null;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    if (!shouldSendAnalytics(params.analyticsOptIn, params.config)) {
      return;
    }
    await backendRequest("/api/analytics/events", {
      method: "POST",
      user: params.user,
      body: {
        eventName: params.eventName,
        metadata: params.metadata ?? {},
      },
    }).catch(() => {});
  },
};
