import type {
  DayWeatherBundleDTO,
  HistoricalClimatePeriod,
  NormalizedWeatherObservation,
  NotificationPreferenceDTO,
  OfficialWeatherAlert,
  TravelWeatherAlertDTO,
  TripWeatherSnapshotDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest } from "./backendClient";

export const WeatherApiService = {
  async getCurrentWeather(
    params: { lat: number; lon: number; locationName?: string },
    user?: AuthUser | null
  ): Promise<{
    observation: NormalizedWeatherObservation;
    officialAlerts: OfficialWeatherAlert[];
  }> {
    const query = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
      ...(params.locationName ? { locationName: params.locationName } : {}),
    });
    return backendRequest(`/api/weather/current?${query.toString()}`, {
      method: "GET",
      user,
    });
  },

  async getHistoricalClimate(
    params: { lat: number; lon: number; month: number; locationName?: string },
    user?: AuthUser | null
  ): Promise<HistoricalClimatePeriod> {
    const query = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
      month: String(params.month),
      ...(params.locationName ? { locationName: params.locationName } : {}),
    });
    return backendRequest<HistoricalClimatePeriod>(
      `/api/weather/climate?${query.toString()}`,
      { method: "GET", user }
    );
  },

  async getTripWeather(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<TripWeatherSnapshotDTO> {
    return backendRequest<TripWeatherSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/weather`,
      { method: "GET", user }
    );
  },

  async getDayWeather(
    itineraryId: string,
    dayNumber: number,
    user?: AuthUser | null
  ): Promise<DayWeatherBundleDTO> {
    return backendRequest<DayWeatherBundleDTO>(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/weather/days/${dayNumber}`,
      { method: "GET", user }
    );
  },

  async refreshTripWeather(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<TripWeatherSnapshotDTO> {
    return backendRequest<TripWeatherSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/weather/refresh`,
      { method: "POST", user }
    );
  },

  async listAlerts(
    options: { tripId?: string; unreadOnly?: boolean; limit?: number } = {},
    user?: AuthUser | null
  ): Promise<TravelWeatherAlertDTO[]> {
    const query = new URLSearchParams();
    if (options.tripId) query.set("tripId", options.tripId);
    if (options.unreadOnly) query.set("unreadOnly", "true");
    if (options.limit) query.set("limit", String(options.limit));
    const qs = query.toString();
    return backendRequest<TravelWeatherAlertDTO[]>(
      `/api/alerts${qs ? `?${qs}` : ""}`,
      { method: "GET", user }
    );
  },

  async markAlertRead(
    alertId: string,
    user?: AuthUser | null
  ): Promise<TravelWeatherAlertDTO> {
    return backendRequest<TravelWeatherAlertDTO>(
      `/api/alerts/${encodeURIComponent(alertId)}/read`,
      { method: "PATCH", user }
    );
  },

  async markAllAlertsRead(
    tripId?: string,
    user?: AuthUser | null
  ): Promise<{ updatedCount: number }> {
    return backendRequest<{ updatedCount: number }>(`/api/alerts/read-all`, {
      method: "POST",
      user,
      body: tripId ? { tripId } : {},
    });
  },

  async getNotificationPreferences(
    user?: AuthUser | null
  ): Promise<NotificationPreferenceDTO> {
    return backendRequest<NotificationPreferenceDTO>(`/api/alerts/preferences`, {
      method: "GET",
      user,
    });
  },

  async updateNotificationPreferences(
    patch: Partial<NotificationPreferenceDTO>,
    user?: AuthUser | null
  ): Promise<NotificationPreferenceDTO> {
    return backendRequest<NotificationPreferenceDTO>(`/api/alerts/preferences`, {
      method: "PATCH",
      user,
      body: patch,
    });
  },

  async registerPushToken(
    payload: {
      token: string;
      platform: "android" | "ios" | "web";
      deviceLabel?: string;
    },
    user?: AuthUser | null
  ): Promise<{ registered: boolean }> {
    return backendRequest<{ registered: boolean }>(`/api/notifications/tokens`, {
      method: "POST",
      user,
      body: payload,
    });
  },

  async unregisterPushToken(
    token: string,
    user?: AuthUser | null
  ): Promise<{ removed: boolean }> {
    return backendRequest<{ removed: boolean }>(`/api/notifications/tokens`, {
      method: "DELETE",
      user,
      body: { token },
    });
  },
};

