import { CURATED_DESTINATIONS } from "../data/destinations";
import type { ResolvedLocationCandidate } from "../types/aiItinerary";
import type { Coordinates } from "../types/destination";
import type { AuthUser } from "../types/navigation";
import type { LocationStop } from "../types/tripPlanning";
import { backendRequest } from "./backendClient";

export interface LocationSuggestion {
  id: string;
  externalPlaceId?: string;
  name: string;
  stateOrRegion: string;
  country: string;
  destinationId?: string;
  coordinates?: Coordinates;
  kind: "destination" | "hub" | "provider";
  source?: "curated" | "provider";
}

const ORIGIN_HUBS: LocationSuggestion[] = [
  {
    id: "hub-delhi",
    name: "New Delhi",
    stateOrRegion: "Delhi NCR",
    country: "India",
    coordinates: { latitude: 28.6139, longitude: 77.209 },
    kind: "hub",
  },
  {
    id: "hub-mumbai",
    name: "Mumbai",
    stateOrRegion: "Maharashtra",
    country: "India",
    coordinates: { latitude: 19.076, longitude: 72.8777 },
    kind: "hub",
  },
  {
    id: "hub-bengaluru",
    name: "Bengaluru",
    stateOrRegion: "Karnataka",
    country: "India",
    coordinates: { latitude: 12.9716, longitude: 77.5946 },
    kind: "hub",
  },
  {
    id: "hub-hyderabad",
    name: "Hyderabad",
    stateOrRegion: "Telangana",
    country: "India",
    coordinates: { latitude: 17.385, longitude: 78.4867 },
    kind: "hub",
  },
  {
    id: "hub-chennai",
    name: "Chennai",
    stateOrRegion: "Tamil Nadu",
    country: "India",
    coordinates: { latitude: 13.0827, longitude: 80.2707 },
    kind: "hub",
  },
  {
    id: "hub-kolkata",
    name: "Kolkata",
    stateOrRegion: "West Bengal",
    country: "India",
    coordinates: { latitude: 22.5726, longitude: 88.3639 },
    kind: "hub",
  },
  {
    id: "hub-pune",
    name: "Pune",
    stateOrRegion: "Maharashtra",
    country: "India",
    coordinates: { latitude: 18.5204, longitude: 73.8567 },
    kind: "hub",
  },
  {
    id: "hub-ahmedabad",
    name: "Ahmedabad",
    stateOrRegion: "Gujarat",
    country: "India",
    coordinates: { latitude: 23.0225, longitude: 72.5714 },
    kind: "hub",
  },
  {
    id: "hub-chandigarh",
    name: "Chandigarh",
    stateOrRegion: "Chandigarh",
    country: "India",
    coordinates: { latitude: 30.7333, longitude: 76.7794 },
    kind: "hub",
  },
  {
    id: "hub-kochi",
    name: "Kochi",
    stateOrRegion: "Kerala",
    country: "India",
    coordinates: { latitude: 9.9312, longitude: 76.2673 },
    kind: "hub",
  },
  {
    id: "hub-guwahati",
    name: "Guwahati",
    stateOrRegion: "Assam",
    country: "India",
    coordinates: { latitude: 26.1445, longitude: 91.7362 },
    kind: "hub",
  },
  {
    id: "hub-lucknow",
    name: "Lucknow",
    stateOrRegion: "Uttar Pradesh",
    country: "India",
    coordinates: { latitude: 26.8467, longitude: 80.9462 },
    kind: "hub",
  },
];

const CURATED_DESTINATION_SUGGESTIONS: LocationSuggestion[] =
  CURATED_DESTINATIONS.map((dest) => ({
    id: `dest-${dest.id}`,
    name: dest.name,
    stateOrRegion: dest.stateOrRegion,
    country: dest.country,
    destinationId: dest.id,
    coordinates: dest.coordinates,
    kind: "destination",
    source: "curated",
  }));

interface PlaceAutocompleteBackendResponse {
  candidates: ResolvedLocationCandidate[];
  providerName: string;
  attributionText: string;
  requiresMinQueryLength: boolean;
}

/**
 * Provider-backed location service with curated local fallback and zero fabricated coordinates.
 */
export const LocationService = {
  async searchLocations(
    query: string,
    scope: "all" | "destinations" = "all",
    countryCode?: string
  ): Promise<LocationSuggestion[]> {
    const curatedPool = CURATED_DESTINATION_SUGGESTIONS;
    const hubPool: LocationSuggestion[] = ORIGIN_HUBS.map((h) => ({
      ...h,
      source: "curated" as const,
    }));
    const pool =
      scope === "destinations" ? curatedPool : [...hubPool, ...curatedPool];

    const normalized = query.trim().toLowerCase();
    const countryFiltered = countryCode
      ? pool.filter(
          (item) =>
            item.country.slice(0, 2).toLowerCase() === countryCode.toLowerCase()
        )
      : pool;

    if (!normalized) {
      return countryFiltered.slice(0, 12);
    }

    return countryFiltered.filter(
      (item) =>
        item.name.toLowerCase().includes(normalized) ||
        item.stateOrRegion.toLowerCase().includes(normalized) ||
        item.country.toLowerCase().includes(normalized)
    );
  },

  async searchWithProvider(
    query: string,
    options: {
      scope?: "all" | "destinations";
      countryCode?: string;
      user?: AuthUser | null;
      signal?: AbortSignal;
    } = {}
  ): Promise<{
    suggestions: LocationSuggestion[];
    providerName: string;
    attributionText: string;
    usedFallback: boolean;
    errorMessage?: string;
  }> {
    const scope = options.scope ?? "all";
    const trimmed = query.trim();

    if (trimmed.length < 2) {
      const local = await this.searchLocations(trimmed, scope, options.countryCode);
      return {
        suggestions: local,
        providerName: "CuratedLocalCatalogue",
        attributionText: "Curated destinations & hubs",
        usedFallback: true,
      };
    }

    try {
      const params = new URLSearchParams({
        q: trimmed,
        scope,
        limit: "8",
      });
      if (options.countryCode) {
        params.set("country", options.countryCode);
      }

      const data = await backendRequest<PlaceAutocompleteBackendResponse>(
        `/api/places/search?${params.toString()}`,
        {
          method: "GET",
          user: options.user,
          signal: options.signal,
        }
      );

      const mapped: LocationSuggestion[] = data.candidates.map((cand, idx) => ({
        id: cand.externalPlaceId || `prov-${idx}-${cand.displayName}`,
        externalPlaceId: cand.externalPlaceId,
        name: cand.city || cand.displayName.split(",")[0].trim(),
        stateOrRegion:
          cand.state || cand.displayName.split(",").slice(1).join(",").trim(),
        country: cand.country || "India",
        coordinates:
          Number.isFinite(cand.latitude) && Number.isFinite(cand.longitude)
            ? { latitude: cand.latitude, longitude: cand.longitude }
            : undefined,
        kind: "provider",
        source:
          data.providerName === "CuratedLocalCatalogue" ? "curated" : "provider",
      }));

      // Merge curated fallback if provider returned 0 hits
      if (mapped.length === 0) {
        const fallback = await this.searchLocations(
          trimmed,
          scope,
          options.countryCode
        );
        return {
          suggestions: fallback,
          providerName: data.providerName,
          attributionText: data.attributionText,
          usedFallback: true,
        };
      }

      return {
        suggestions: mapped,
        providerName: data.providerName,
        attributionText: data.attributionText,
        usedFallback: data.providerName === "CuratedLocalCatalogue",
      };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      const fallback = await this.searchLocations(
        trimmed,
        scope,
        options.countryCode
      );
      return {
        suggestions: fallback,
        providerName: "CuratedLocalCatalogue",
        attributionText: "Curated fallback (live search offline)",
        usedFallback: true,
        errorMessage:
          "Live location search unavailable; showing curated matches.",
      };
    }
  },

  async resolveCandidateCoordinates(
    suggestion: LocationSuggestion,
    user?: AuthUser | null
  ): Promise<LocationSuggestion> {
    if (suggestion.coordinates || !suggestion.externalPlaceId) {
      return suggestion;
    }
    try {
      const details = await backendRequest<{
        latitude: number | null;
        longitude: number | null;
        city?: string;
        state?: string;
        country?: string;
      }>(`/api/places/${encodeURIComponent(suggestion.externalPlaceId)}`, {
        method: "GET",
        user,
      });
      if (details.latitude !== null && details.longitude !== null) {
        return {
          ...suggestion,
          coordinates: {
            latitude: details.latitude,
            longitude: details.longitude,
          },
          stateOrRegion: details.state || suggestion.stateOrRegion,
          country: details.country || suggestion.country,
        };
      }
    } catch {
      // Return suggestion unchanged without fabricating coordinates
    }
    return suggestion;
  },

  toLocationStop(
    suggestion: LocationSuggestion,
    isMandatory = true
  ): LocationStop {
    return {
      id: suggestion.id,
      name: suggestion.name,
      stateOrRegion: suggestion.stateOrRegion,
      country: suggestion.country,
      destinationId: suggestion.destinationId,
      coordinates: suggestion.coordinates,
      source: suggestion.source === "provider" ? "curated" : "curated",
      isMandatory,
    };
  },

  /**
   * Creates a manual location entry without fabricating coordinates.
   */
  createManualLocation(name: string, isMandatory = true): LocationStop {
    const trimmed = name.trim();
    return {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      source: "manual",
      isMandatory,
    };
  },
};
