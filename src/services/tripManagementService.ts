import type {
  GenerationJobDTO,
  ManagedTripSummaryDTO,
  StoredItineraryDTO,
  TravelStatisticsDTO,
  TripFilterCategory,
  TripHubResponseDTO,
  TripSortOption,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest } from "./backendClient";

export const TripManagementService = {
  async getTripsHub(
    options: {
      filter?: TripFilterCategory;
      sort?: TripSortOption;
      search?: string;
      page?: number;
      limit?: number;
      timezone?: string;
      user?: AuthUser | null;
    } = {}
  ): Promise<TripHubResponseDTO> {
    const params = new URLSearchParams();
    if (options.filter) params.set("filter", options.filter);
    if (options.sort) params.set("sort", options.sort);
    if (options.search?.trim()) params.set("search", options.search.trim());
    if (options.page) params.set("page", String(options.page));
    if (options.limit) params.set("limit", String(options.limit));
    if (options.timezone) params.set("timezone", options.timezone);

    return backendRequest<TripHubResponseDTO>(
      `/api/itineraries/trips/hub?${params.toString()}`,
      { method: "GET", user: options.user }
    );
  },

  async getTravelStats(
    timezone?: string,
    user?: AuthUser | null
  ): Promise<TravelStatisticsDTO> {
    const qs = timezone ? `?timezone=${encodeURIComponent(timezone)}` : "";
    return backendRequest<TravelStatisticsDTO>(
      `/api/itineraries/trips/stats${qs}`,
      { method: "GET", user }
    );
  },

  async listGenerationJobs(
    user?: AuthUser | null
  ): Promise<GenerationJobDTO[]> {
    return backendRequest<GenerationJobDTO[]>("/api/itineraries/jobs", {
      method: "GET",
      user,
    });
  },

  async cancelOrRemoveJob(
    jobId: string,
    user?: AuthUser | null
  ): Promise<{ cancelled: boolean; job: GenerationJobDTO | null }> {
    return backendRequest(
      `/api/itineraries/jobs/${encodeURIComponent(jobId)}`,
      { method: "DELETE", user }
    );
  },

  async getTripSummary(
    itineraryId: string,
    timezone?: string,
    user?: AuthUser | null
  ): Promise<ManagedTripSummaryDTO> {
    const qs = timezone ? `?timezone=${encodeURIComponent(timezone)}` : "";
    return backendRequest<ManagedTripSummaryDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/summary${qs}`,
      { method: "GET", user }
    );
  },

  async transitionLifecycle(
    itineraryId: string,
    payload: {
      action: "start" | "complete" | "cancel" | "reopen_planned" | "select_day";
      timezone?: string;
      selectedDay?: number;
      visitedDestinations?: string[];
      expectedMetadataVersion?: number;
    },
    user?: AuthUser | null
  ): Promise<{
    itineraryRecord: StoredItineraryDTO;
    summary: ManagedTripSummaryDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/lifecycle`,
      { method: "PATCH", user, body: payload }
    );
  },

  async setArchived(
    itineraryId: string,
    archived: boolean,
    user?: AuthUser | null
  ): Promise<StoredItineraryDTO> {
    return backendRequest<StoredItineraryDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/archive`,
      { method: "PATCH", user, body: { archived } }
    );
  },

  async editDates(
    itineraryId: string,
    payload: {
      dateMode: "fixed" | "flexible";
      startDate?: string | null;
      endDate?: string | null;
      preferredMonth?: string | null;
      flexibleDays?: number;
      timezone?: string;
      expectedVersion?: number;
    },
    user?: AuthUser | null
  ): Promise<{
    itineraryRecord: StoredItineraryDTO;
    summary: ManagedTripSummaryDTO;
    warnings: string[];
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/dates`,
      { method: "PATCH", user, body: payload }
    );
  },

  async duplicateTrip(
    itineraryId: string,
    payload: { title?: string; copyPersonalNotes?: boolean },
    user?: AuthUser | null
  ): Promise<{
    itineraryRecord: StoredItineraryDTO;
    summary: ManagedTripSummaryDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/duplicate`,
      { method: "POST", user, body: payload }
    );
  },
};
