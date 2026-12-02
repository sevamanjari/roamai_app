import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  ActivityCompletionStatus,
  DiscoveryResponse,
  GenerationJobDTO,
  ItineraryUserStateDTO,
  PackingUpdateOperation,
  StoredItineraryDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import type { TripPlanningState } from "../types/tripPlanning";
import { backendRequest } from "./backendClient";
import { getPlannerAccountId } from "./tripDraftService";
import {
  buildTripPlanningRequest,
  getComputedTripDays,
  getTotalTravellers,
} from "./tripPlannerValidation";

const PENDING_JOB_KEY_PREFIX = "@roamai_pending_job_v1_";

function getPendingJobKey(user?: AuthUser | null): string {
  return `${PENDING_JOB_KEY_PREFIX}${getPlannerAccountId(user)}`;
}

/**
 * Mobile client service communicating with RoamAI's backend AI engine.
 * Holds zero AI credentials on the client device.
 */
export const AIGenerationService = {
  async loadPendingJob(
    user?: AuthUser | null
  ): Promise<GenerationJobDTO | null> {
    try {
      const raw = await AsyncStorage.getItem(getPendingJobKey(user));
      return raw ? (JSON.parse(raw) as GenerationJobDTO) : null;
    } catch {
      return null;
    }
  },

  async savePendingJob(
    user: AuthUser | null | undefined,
    job: GenerationJobDTO
  ): Promise<void> {
    await AsyncStorage.setItem(getPendingJobKey(user), JSON.stringify(job));
  },

  async clearPendingJob(user?: AuthUser | null): Promise<void> {
    await AsyncStorage.removeItem(getPendingJobKey(user));
  },

  async discoverDestinations(
    state: TripPlanningState,
    user?: AuthUser | null
  ): Promise<DiscoveryResponse> {
    if (!state.origin) {
      throw new Error("Starting location is required for destination discovery.");
    }

    const durationDays = getComputedTripDays(state);
    const totalTravellers = Math.max(1, getTotalTravellers(state));
    const totalGroupBudget =
      state.budget.scope === "per-person"
        ? Math.round(state.budget.amount * totalTravellers)
        : Math.round(state.budget.amount);

    return backendRequest<DiscoveryResponse>("/api/ai/discover", {
      method: "POST",
      user,
      body: {
        origin: state.origin,
        durationDays,
        preferredMonth: state.dates.preferredMonth,
        budget: {
          currency: state.budget.currency,
          totalGroupBudget,
          perPersonBudget: Math.round(totalGroupBudget / totalTravellers),
          isFlexible: state.budget.isFlexible,
        },
        interests: state.preferences.interests,
        transportMode: state.transport.mode,
        travellers: {
          type: state.travellers.type,
          adults: state.travellers.adults,
          children: state.travellers.children,
          seniors: state.travellers.seniors,
        },
        additionalInstructions: state.preferences.additionalInstructions || undefined,
      },
    });
  },

  async startItineraryGeneration(
    state: TripPlanningState,
    user?: AuthUser | null,
    idempotencyKey?: string
  ): Promise<GenerationJobDTO> {
    const accountId = getPlannerAccountId(user);
    const request = buildTripPlanningRequest(state, accountId);

    const job = await backendRequest<GenerationJobDTO>(
      "/api/itineraries/generate",
      {
        method: "POST",
        user,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
        body: request,
      }
    );

    await this.savePendingJob(user, job);
    return job;
  },

  async getJobStatus(
    jobId: string,
    user?: AuthUser | null
  ): Promise<GenerationJobDTO> {
    const job = await backendRequest<GenerationJobDTO>(
      `/api/itineraries/jobs/${encodeURIComponent(jobId)}`,
      { method: "GET", user }
    );
    if (
      job.status === "completed" ||
      job.status === "cancelled"
    ) {
      await this.clearPendingJob(user);
    } else {
      await this.savePendingJob(user, job);
    }
    return job;
  },

  async retryJob(
    jobId: string,
    user?: AuthUser | null
  ): Promise<GenerationJobDTO> {
    const job = await backendRequest<GenerationJobDTO>(
      `/api/itineraries/jobs/${encodeURIComponent(jobId)}/retry`,
      { method: "POST", user }
    );
    await this.savePendingJob(user, job);
    return job;
  },

  async getItineraryById(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<StoredItineraryDTO> {
    return backendRequest<StoredItineraryDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}`,
      { method: "GET", user }
    );
  },

  async listItineraries(user?: AuthUser | null): Promise<StoredItineraryDTO[]> {
    return backendRequest<StoredItineraryDTO[]>("/api/itineraries", {
      method: "GET",
      user,
    });
  },

  async deleteItinerary(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<{ deleted: boolean; id: string }> {
    return backendRequest<{ deleted: boolean; id: string }>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}`,
      { method: "DELETE", user }
    );
  },

  async updateItineraryMetadata(
    itineraryId: string,
    patch: { isSaved?: boolean; customTitle?: string | null },
    user?: AuthUser | null
  ): Promise<ItineraryUserStateDTO> {
    return backendRequest<ItineraryUserStateDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/metadata`,
      {
        method: "PATCH",
        user,
        body: patch,
      }
    );
  },

  async updateActivityState(
    itineraryId: string,
    activityId: string,
    patch: { status?: ActivityCompletionStatus; note?: string | null },
    user?: AuthUser | null
  ): Promise<ItineraryUserStateDTO> {
    return backendRequest<ItineraryUserStateDTO>(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/activities/${encodeURIComponent(activityId)}`,
      {
        method: "PATCH",
        user,
        body: patch,
      }
    );
  },

  async updatePackingState(
    itineraryId: string,
    operation: PackingUpdateOperation,
    user?: AuthUser | null
  ): Promise<ItineraryUserStateDTO> {
    return backendRequest<ItineraryUserStateDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/packing`,
      {
        method: "PATCH",
        user,
        body: operation,
      }
    );
  },
};
