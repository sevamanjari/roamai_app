import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from "expo-notifications";
import type { AuthUser } from "../types/navigation";
import { WeatherApiService } from "./weatherService";

export const WEATHER_ALERTS_CHANNEL_ID = "weather-alerts";

export interface WeatherNotificationDeepLink {
  tripId: string;
  dayNumber?: number;
  alertId?: string;
}

export interface PushSetupResult {
  status:
    | "registered"
    | "permission_denied"
    | "unsupported_environment"
    | "error";
  token?: string;
  message: string;
}

let handlerInitialized = false;

export function configureForegroundNotifications(): void {
  if (handlerInitialized || Platform.OS === "web") return;
  handlerInitialized = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Ignore in environments without native notification module (e.g. unit test / Expo Go edge cases)
  }
}

export async function ensureAndroidWeatherChannelAsync(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(WEATHER_ALERTS_CHANNEL_ID, {
    name: "Travel Weather Alerts",
    description:
      "Weather forecast changes, advisories, and itinerary impact alerts.",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 150, 200],
    lightColor: "#0D7C86",
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
  });
}

function resolveEasProjectId(): string | undefined {
  const fromExpoConfig = (
    Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  )?.eas?.projectId;
  const fromEasConfig = (Constants.easConfig as { projectId?: string } | null)
    ?.projectId;
  return fromExpoConfig || fromEasConfig || undefined;
}

export const NotificationService = {
  configureForegroundNotifications,

  async registerForWeatherPushNotifications(
    user?: AuthUser | null
  ): Promise<PushSetupResult> {
    if (Platform.OS === "web") {
      return {
        status: "unsupported_environment",
        message:
          "Browser push tokens are not enabled here. In-app travel weather alerts remain active.",
      };
    }

    try {
      // Android 13+ requires channel creation before requesting permissions or tokens
      await ensureAndroidWeatherChannelAsync();

      if (!Device.isDevice) {
        return {
          status: "unsupported_environment",
          message:
            "Push tokens require a physical Android or iOS device. In-app alerts are still available.",
        };
      }

      const existing = await Notifications.getPermissionsAsync();
      let finalStatus = existing.status;
      if (finalStatus !== "granted") {
        const requested = await Notifications.requestPermissionsAsync();
        finalStatus = requested.status;
      }

      if (finalStatus !== "granted") {
        return {
          status: "permission_denied",
          message:
            "Notification permission was not granted. You can enable it anytime in device settings.",
        };
      }

      const projectId = resolveEasProjectId();
      const tokenResponse = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      const token = tokenResponse.data;
      if (!token) {
        return {
          status: "error",
          message: "Could not acquire an Expo push token on this runtime.",
        };
      }

      const platform: "android" | "ios" | "web" =
        Platform.OS === "ios" ? "ios" : "android";
      const deviceLabel =
        [Device.brand, Device.modelName].filter(Boolean).join(" ") || platform;

      await WeatherApiService.registerPushToken(
        { token, platform, deviceLabel },
        user
      );

      return {
        status: "registered",
        token,
        message: "Smart travel weather push alerts are enabled for this device.",
      };
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Unable to register push notifications right now.";
      const isExpoGoLimitation =
        msg.toLowerCase().includes("expo go") ||
        msg.toLowerCase().includes("projectid");
      return {
        status: isExpoGoLimitation ? "unsupported_environment" : "error",
        message: isExpoGoLimitation
          ? "Remote push notifications require a development or EAS build. In-app alerts work in Expo Go."
          : msg,
      };
    }
  },

  async unregisterTokenIfPresent(
    token: string | null | undefined,
    user?: AuthUser | null
  ): Promise<void> {
    if (!token) return;
    try {
      await WeatherApiService.unregisterPushToken(token, user);
    } catch {
      // Best-effort cleanup during opt-out or sign-out
    }
  },

  extractDeepLinkFromResponse(
    response: Notifications.NotificationResponse | null | undefined
  ): WeatherNotificationDeepLink | null {
    const data = response?.notification?.request?.content?.data as
      | Record<string, unknown>
      | undefined;
    if (!data || typeof data.tripId !== "string" || !data.tripId.trim()) {
      return null;
    }
    const dayNumber =
      typeof data.dayNumber === "number" && Number.isFinite(data.dayNumber)
        ? data.dayNumber
        : typeof data.dayNumber === "string" && /^\d+$/.test(data.dayNumber)
        ? Number(data.dayNumber)
        : undefined;
    const alertId =
      typeof data.alertId === "string" && data.alertId.trim()
        ? data.alertId
        : undefined;
    return {
      tripId: data.tripId,
      dayNumber,
      alertId,
    };
  },
};
