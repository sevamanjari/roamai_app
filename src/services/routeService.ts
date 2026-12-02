import type {
  ItineraryRouteDTO,
  NearbyAttraction,
  RouteOptimizationProposal,
  StoredItineraryDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest } from "./backendClient";

export const RouteService = {
  async getItineraryRoute(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<ItineraryRouteDTO> {
    return backendRequest<ItineraryRouteDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/route`,
      { method: "GET", user }
    );
  },

  async optimizeRoute(
    itineraryId: string,
    fixedStopIds: string[] = [],
    user?: AuthUser | null
  ): Promise<RouteOptimizationProposal> {
    return backendRequest<RouteOptimizationProposal>("/api/routes/optimize", {
      method: "POST",
      user,
      body: { itineraryId, fixedStopIds },
    });
  },

  async validateReorder(
    itineraryId: string,
    orderedDestinations: string[],
    user?: AuthUser | null
  ): Promise<{
    validReorder: boolean;
    reorderReason?: string;
    feasibility: ItineraryRouteDTO["feasibility"] | null;
  }> {
    return backendRequest("/api/routes/validate", {
      method: "POST",
      user,
      body: { itineraryId, orderedDestinations },
    });
  },

  async applyRouteChange(
    itineraryId: string,
    payload: {
      proposalId?: string;
      orderedDestinations?: string[];
      expectedVersion?: number;
    },
    user?: AuthUser | null
  ): Promise<{
    itineraryRecord: StoredItineraryDTO;
    route: ItineraryRouteDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/route/apply`,
      {
        method: "POST",
        user,
        body: payload,
      }
    );
  },

  async discoverNearbyAttractions(
    latitude: number,
    longitude: number,
    interests: string[],
    radiusMeters = 15000,
    user?: AuthUser | null
  ): Promise<{
    attractions: NearbyAttraction[];
    providerAvailable: boolean;
    note: string;
  }> {
    const params = new URLSearchParams({
      lat: String(latitude),
      lng: String(longitude),
      radiusMeters: String(radiusMeters),
      limit: "8",
    });
    if (interests.length > 0) {
      params.set("interests", interests.join(","));
    }
    return backendRequest(`/api/places/nearby?${params.toString()}`, {
      method: "GET",
      user,
    });
  },
};
