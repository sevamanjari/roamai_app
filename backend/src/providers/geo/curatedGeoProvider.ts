import { CURATED_INDIAN_DESTINATIONS } from "../../data/curatedDestinations.js";
import type {
  NearbyAttraction,
  ResolvedLocation,
  ResolvedLocationCandidate,
  RouteSegment,
} from "../../types/shared.js";
import {
  normalizeInternalId,
  type AutocompleteParams,
  type AutocompleteResult,
  type GeocodeParams,
  type GeoProvider,
  type GeoProviderPolicy,
  type MatrixRequest,
  type MatrixResponse,
  type NearbyParams,
  type RouteSegmentRequest,
} from "./geoProvider.js";

const ORIGIN_HUBS: ResolvedLocationCandidate[] = [
  {
    externalPlaceId: "curated:hub-delhi",
    displayName: "New Delhi, Delhi NCR, India",
    latitude: 28.6139,
    longitude: 77.209,
    city: "New Delhi",
    state: "Delhi NCR",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-mumbai",
    displayName: "Mumbai, Maharashtra, India",
    latitude: 19.076,
    longitude: 72.8777,
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-bengaluru",
    displayName: "Bengaluru, Karnataka, India",
    latitude: 12.9716,
    longitude: 77.5946,
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-hyderabad",
    displayName: "Hyderabad, Telangana, India",
    latitude: 17.385,
    longitude: 78.4867,
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-chennai",
    displayName: "Chennai, Tamil Nadu, India",
    latitude: 13.0827,
    longitude: 80.2707,
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-kolkata",
    displayName: "Kolkata, West Bengal, India",
    latitude: 22.5726,
    longitude: 88.3639,
    city: "Kolkata",
    state: "West Bengal",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-chandigarh",
    displayName: "Chandigarh, Chandigarh, India",
    latitude: 30.7333,
    longitude: 76.7794,
    city: "Chandigarh",
    state: "Chandigarh",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
  {
    externalPlaceId: "curated:hub-kochi",
    displayName: "Kochi, Kerala, India",
    latitude: 9.9312,
    longitude: 76.2673,
    city: "Kochi",
    state: "Kerala",
    country: "India",
    category: "origin",
    confidence: 0.95,
  },
];

// Two intentionally distinct locations sharing "Aurangabad" or "Kullu" patterns when tested for ambiguity
const CURATED_CANDIDATES: ResolvedLocationCandidate[] = [
  ...ORIGIN_HUBS,
  ...CURATED_INDIAN_DESTINATIONS.map((d) => ({
    externalPlaceId: `curated:${d.id}`,
    displayName: `${d.name}, ${d.stateOrRegion}, ${d.country}`,
    latitude: d.coordinates.latitude,
    longitude: d.coordinates.longitude,
    city: d.name,
    state: d.stateOrRegion,
    country: d.country,
    category: "destination",
    confidence: 0.9,
  })),
];

const CURATED_ATTRACTIONS: {
  destinationName: string;
  destinationId: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  interests: string[];
}[] = CURATED_INDIAN_DESTINATIONS.flatMap((dest) =>
  dest.majorAttractions.map((attrName, idx) => ({
    destinationName: dest.name,
    destinationId: dest.id,
    name: attrName,
    category: dest.categories[0] || "Sightseeing",
    // Slight deterministic offset ONLY on curated catalogue items for demo nearby discovery
    latitude: Number((dest.coordinates.latitude + idx * 0.012).toFixed(5)),
    longitude: Number((dest.coordinates.longitude + idx * 0.012).toFixed(5)),
    interests: dest.categories,
  }))
);

function haversineApproxMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Cost-zero development provider grounded in curated destination & hub data.
 * Never fabricates coordinates for unknown places and never computes fake road distances.
 */
export class CuratedGeoProvider implements GeoProvider {
  readonly policy: GeoProviderPolicy = {
    providerName: "CuratedLocalCatalogue",
    cacheableByPolicy: true,
    attributionText: "Curated destination catalogue (live routing disabled)",
    attributionRequired: false,
    supportsRoadRouting: false,
    supportsMatrix: false,
    supportsNearby: true,
    maxWaypoints: 12,
    supportedModes: ["car", "bike", "walk"],
  };

  async autocomplete(params: AutocompleteParams): Promise<AutocompleteResult> {
    const q = params.query.trim().toLowerCase();
    const limit = Math.min(10, params.limit ?? 8);
    const pool =
      params.scope === "destinations"
        ? CURATED_CANDIDATES.filter((c) =>
            c.externalPlaceId.startsWith("curated:") &&
            !c.externalPlaceId.startsWith("curated:hub-")
          )
        : CURATED_CANDIDATES;

    const filtered = pool
      .filter((c) => {
        if (
          params.countryCode &&
          c.country &&
          c.country.slice(0, 2).toLowerCase() !==
            params.countryCode.toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
        return (
          c.displayName.toLowerCase().includes(q) ||
          (c.city ?? "").toLowerCase().includes(q) ||
          (c.state ?? "").toLowerCase().includes(q) ||
          (c.country ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, limit);

    return {
      candidates: filtered,
      creditsUsed: 0,
      providerName: this.policy.providerName,
      attributionText: this.policy.attributionText,
    };
  }

  async geocodeLocation(
    params: GeocodeParams
  ): Promise<{ location: ResolvedLocation; creditsUsed: number }> {
    const q = params.query.trim().toLowerCase();
    const category = params.category ?? "destination";
    const internalId = normalizeInternalId(params.query, category);

    const exact = CURATED_CANDIDATES.filter(
      (c) =>
        (c.city ?? "").toLowerCase() === q ||
        c.displayName.toLowerCase() === q
    );

    if (exact.length === 1) {
      const hit = exact[0];
      return {
        creditsUsed: 0,
        location: {
          internalId,
          externalPlaceId: hit.externalPlaceId,
          displayName: hit.displayName,
          latitude: hit.latitude,
          longitude: hit.longitude,
          city: hit.city,
          state: hit.state,
          country: hit.country,
          category,
          dataSource: this.policy.providerName,
          verificationStatus: "curated_partial",
          lastVerifiedAt: new Date().toISOString(),
          verificationNote:
            "Curated catalogue coordinate; opening hours and live road conditions are unverified.",
        },
      };
    }

    const partial = CURATED_CANDIDATES.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        q.includes((c.city ?? "").toLowerCase())
    );

    if (partial.length === 1) {
      const hit = partial[0];
      return {
        creditsUsed: 0,
        location: {
          internalId,
          externalPlaceId: hit.externalPlaceId,
          displayName: hit.displayName,
          latitude: hit.latitude,
          longitude: hit.longitude,
          city: hit.city,
          state: hit.state,
          country: hit.country,
          category,
          dataSource: this.policy.providerName,
          verificationStatus: "curated_partial",
          lastVerifiedAt: new Date().toISOString(),
          verificationNote:
            "Matched against curated destination catalogue; verify exact stop location locally.",
        },
      };
    }

    if (partial.length > 1) {
      return {
        creditsUsed: 0,
        location: {
          internalId,
          externalPlaceId: null,
          displayName: params.query.trim(),
          latitude: null,
          longitude: null,
          category,
          dataSource: this.policy.providerName,
          verificationStatus: "ambiguous",
          lastVerifiedAt: null,
          isAmbiguous: true,
          candidates: partial.slice(0, 5),
          verificationNote:
            "Multiple curated places matched; user confirmation is required.",
        },
      };
    }

    return {
      creditsUsed: 0,
      location: {
        internalId,
        externalPlaceId: null,
        displayName: params.query.trim(),
        latitude: null,
        longitude: null,
        category,
        dataSource: this.policy.providerName,
        verificationStatus: "unresolved",
        lastVerifiedAt: null,
        verificationNote:
          "External geocoding provider not configured; coordinates unavailable without inventing data.",
      },
    };
  }

  async getPlaceDetails(externalPlaceId: string) {
    const match = CURATED_CANDIDATES.find(
      (c) => c.externalPlaceId === externalPlaceId
    );
    if (!match) {
      return { location: null, creditsUsed: 0 };
    }
    return {
      creditsUsed: 0,
      location: {
        internalId: normalizeInternalId(
          match.city || match.displayName,
          match.category || "destination"
        ),
        externalPlaceId: match.externalPlaceId,
        displayName: match.displayName,
        latitude: match.latitude,
        longitude: match.longitude,
        city: match.city,
        state: match.state,
        country: match.country,
        category: (match.category as ResolvedLocation["category"]) || "destination",
        dataSource: this.policy.providerName,
        verificationStatus: "curated_partial" as const,
        lastVerifiedAt: new Date().toISOString(),
        verificationNote:
          "Coordinates verified in curated catalogue; hours and live access not verified.",
      },
    };
  }

  async findNearbyAttractions(params: NearbyParams): Promise<{
    attractions: NearbyAttraction[];
    creditsUsed: number;
    providerAvailable: boolean;
    note: string;
  }> {
    const interestSet = new Set(
      (params.interests ?? []).map((i) => i.trim().toLowerCase())
    );
    const matches = CURATED_ATTRACTIONS.map((item) => {
      const distanceMeters = haversineApproxMeters(
        params.latitude,
        params.longitude,
        item.latitude,
        item.longitude
      );
      const matchedInterests = item.interests.filter((cat) =>
        interestSet.has(cat.toLowerCase())
      );
      return {
        item,
        distanceMeters,
        matchedInterests,
      };
    })
      .filter((entry) => entry.distanceMeters <= Math.max(params.radiusMeters, 50000))
      .sort((a, b) => {
        if (b.matchedInterests.length !== a.matchedInterests.length) {
          return b.matchedInterests.length - a.matchedInterests.length;
        }
        return a.distanceMeters - b.distanceMeters;
      })
      .slice(0, params.limit ?? 8)
      .map(
        ({ item, distanceMeters, matchedInterests }): NearbyAttraction => ({
          externalPlaceId: `curated-attr:${item.destinationId}:${item.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")}`,
          name: item.name,
          category: item.category,
          distanceMeters,
          latitude: item.latitude,
          longitude: item.longitude,
          address: item.destinationName,
          dataSource: this.policy.providerName,
          matchedInterests,
          verificationNote:
            "Curated highlight near destination center (not live Places data; verify hours before visiting).",
        })
      );

    return {
      attractions: matches,
      creditsUsed: 0,
      providerAvailable: true,
      note: "Results sourced from curated destination highlights because an external Places API key is not configured.",
    };
  }

  async calculateRouteSegment(
    params: RouteSegmentRequest
  ): Promise<{ segment: RouteSegment; creditsUsed: number }> {
    const isTransit =
      params.mode === "train" ||
      params.mode === "flight" ||
      params.mode === "bus";

    return {
      creditsUsed: 0,
      segment: {
        id: `seg-${params.from.internalId}-to-${params.to.internalId}`,
        dayNumber: params.dayNumber,
        fromInternalId: params.from.internalId,
        toInternalId: params.to.internalId,
        fromLabel: params.from.displayName,
        toLabel: params.to.displayName,
        mode: params.mode,
        distanceMeters: null,
        durationSeconds: null,
        encodedPolyline: null,
        polylinePoints: [],
        tollEstimate: null,
        providerName: this.policy.providerName,
        calculatedAt: new Date().toISOString(),
        verificationStatus: isTransit
          ? "transit_schedule_unavailable"
          : params.from.latitude === null || params.to.latitude === null
            ? "coordinates_incomplete"
            : "provider_unavailable",
        attributionText: this.policy.attributionText,
        note: isTransit
          ? `Live ${params.mode} schedule and route distance unavailable without a transit provider.`
          : "Road distance and travel duration require configuring a routing provider (e.g. Geoapify); straight-line distance is never used as road distance.",
      },
    };
  }

  async calculateDistanceMatrix(params: MatrixRequest): Promise<MatrixResponse> {
    const n = params.locations.length;
    const empty = Array.from({ length: n }, () =>
      Array.from({ length: n }, () => null as number | null)
    );
    return {
      distanceMeters: empty,
      durationSeconds: empty,
      providerName: this.policy.providerName,
      verified: false,
      creditsUsed: 0,
      attributionText: this.policy.attributionText,
    };
  }
}
