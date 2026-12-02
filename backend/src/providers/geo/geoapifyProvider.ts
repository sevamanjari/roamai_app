import type {
  GeoPoint,
  NearbyAttraction,
  ResolvedLocation,
  ResolvedLocationCandidate,
  RouteSegment,
} from "../../types/shared.js";
import {
  GeoProviderError,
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

const ATTRIBUTION = "© OpenStreetMap contributors · Powered by Geoapify";

/**
 * Geoapify provider implementation using Places, Geocoding, Routing, and Route Matrix APIs.
 * Permissive caching on backend under OSM/Geoapify terms with explicit attribution.
 */
export class GeoapifyGeoProvider implements GeoProvider {
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  readonly policy: GeoProviderPolicy;

  constructor(options: {
    apiKey: string;
    timeoutMs: number;
    maxRetries: number;
    maxWaypoints: number;
  }) {
    if (!options.apiKey) {
      throw new Error("GeoapifyGeoProvider requires GEOAPIFY_API_KEY.");
    }
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.maxRetries = options.maxRetries;
    this.policy = {
      providerName: "Geoapify",
      cacheableByPolicy: true,
      attributionText: ATTRIBUTION,
      attributionRequired: true,
      supportsRoadRouting: true,
      supportsMatrix: true,
      supportsNearby: true,
      maxWaypoints: options.maxWaypoints,
      supportedModes: ["car", "bike", "walk"],
    };
  }

  private async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const res = await fetch(url, {
          ...init,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) {
          const retryable = res.status >= 500 || res.status === 429;
          throw new GeoProviderError(
            `GEOAPIFY_HTTP_${res.status}`,
            `Geoapify responded with status ${res.status}`,
            retryable
          );
        }
        return (await res.json()) as T;
      } catch (err) {
        lastError = err;
        const retryable = err instanceof GeoProviderError ? err.retryable : true;
        if (!retryable || attempt >= this.maxRetries) break;
      }
    }
    throw lastError instanceof GeoProviderError
      ? lastError
      : new GeoProviderError("GEOAPIFY_NETWORK_ERROR", "Geoapify request failed.", true);
  }

  private mapFeatureToCandidate(feat: {
    properties?: Record<string, unknown>;
    geometry?: { coordinates?: [number, number] };
  }): ResolvedLocationCandidate | null {
    const p = feat.properties ?? {};
    const lat = Number(p.lat ?? feat.geometry?.coordinates?.[1]);
    const lng = Number(p.lon ?? feat.geometry?.coordinates?.[0]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return {
      externalPlaceId: String(p.place_id || `${lat},${lng}`),
      displayName: String(
        p.formatted || p.name || p.city || p.state || "Unknown Place"
      ),
      latitude: lat,
      longitude: lng,
      city: typeof p.city === "string" ? p.city : undefined,
      state: typeof p.state === "string" ? p.state : undefined,
      country: typeof p.country === "string" ? p.country : undefined,
      category: typeof p.result_type === "string" ? p.result_type : undefined,
      confidence:
        typeof (p.rank as { confidence?: number } | undefined)?.confidence ===
        "number"
          ? (p.rank as { confidence: number }).confidence
          : undefined,
    };
  }

  async autocomplete(params: AutocompleteParams): Promise<AutocompleteResult> {
    const search = new URLSearchParams({
      text: params.query.trim(),
      limit: String(Math.min(10, params.limit ?? 8)),
      apiKey: this.apiKey,
    });
    if (params.countryCode) {
      search.set("filter", `countrycode:${params.countryCode.toLowerCase()}`);
    }

    const data = await this.fetchJson<{
      features?: {
        properties?: Record<string, unknown>;
        geometry?: { coordinates?: [number, number] };
      }[];
    }>(`https://api.geoapify.com/v1/geocode/autocomplete?${search.toString()}`);

    const candidates = (data.features ?? [])
      .map((f) => this.mapFeatureToCandidate(f))
      .filter((c): c is ResolvedLocationCandidate => c !== null);

    return {
      candidates,
      creditsUsed: 1,
      providerName: this.policy.providerName,
      attributionText: ATTRIBUTION,
    };
  }

  async geocodeLocation(params: GeocodeParams) {
    const category = params.category ?? "destination";
    const internalId = normalizeInternalId(params.query, category);

    const search = new URLSearchParams({
      text: params.query.trim(),
      limit: "5",
      apiKey: this.apiKey,
    });
    if (params.countryCode) {
      search.set("filter", `countrycode:${params.countryCode.toLowerCase()}`);
    }
    if (params.biasPoint) {
      search.set(
        "bias",
        `proximity:${params.biasPoint.longitude},${params.biasPoint.latitude}`
      );
    }

    const data = await this.fetchJson<{
      features?: {
        properties?: Record<string, unknown>;
        geometry?: { coordinates?: [number, number] };
      }[];
    }>(`https://api.geoapify.com/v1/geocode/search?${search.toString()}`);

    const candidates = (data.features ?? [])
      .map((f) => this.mapFeatureToCandidate(f))
      .filter((c): c is ResolvedLocationCandidate => c !== null);

    if (candidates.length === 0) {
      return {
        creditsUsed: 1,
        location: {
          internalId,
          externalPlaceId: null,
          displayName: params.query.trim(),
          latitude: null,
          longitude: null,
          category,
          dataSource: this.policy.providerName,
          verificationStatus: "unresolved" as const,
          lastVerifiedAt: null,
          verificationNote: "No geocoding match returned by Geoapify.",
        },
      };
    }

    const top = candidates[0];
    const second = candidates[1];
    const isAmbiguous =
      candidates.length > 1 &&
      (top.confidence ?? 1) < 0.75 &&
      second &&
      top.state !== second.state;

    if (isAmbiguous) {
      return {
        creditsUsed: 1,
        location: {
          internalId,
          externalPlaceId: null,
          displayName: params.query.trim(),
          latitude: null,
          longitude: null,
          category,
          dataSource: this.policy.providerName,
          verificationStatus: "ambiguous" as const,
          lastVerifiedAt: null,
          isAmbiguous: true,
          candidates: candidates.slice(0, 5),
          verificationNote:
            "Multiple distinct locations matched; confirmation required.",
        },
      };
    }

    return {
      creditsUsed: 1,
      location: {
        internalId,
        externalPlaceId: top.externalPlaceId,
        displayName: top.displayName,
        latitude: top.latitude,
        longitude: top.longitude,
        city: top.city,
        state: top.state,
        country: top.country,
        category,
        dataSource: this.policy.providerName,
        verificationStatus: "verified" as const,
        lastVerifiedAt: new Date().toISOString(),
        verificationNote:
          "Coordinates resolved via Geoapify; opening hours and live road closures remain unverified.",
      },
    };
  }

  async getPlaceDetails(externalPlaceId: string) {
    const search = new URLSearchParams({
      id: externalPlaceId,
      apiKey: this.apiKey,
    });
    const data = await this.fetchJson<{
      features?: {
        properties?: Record<string, unknown>;
        geometry?: { coordinates?: [number, number] };
      }[];
    }>(`https://api.geoapify.com/v2/place-details?${search.toString()}`);

    const first = data.features?.[0];
    const candidate = first ? this.mapFeatureToCandidate(first) : null;
    if (!candidate) return { location: null, creditsUsed: 1 };

    return {
      creditsUsed: 1,
      location: {
        internalId: normalizeInternalId(
          candidate.city || candidate.displayName,
          "destination"
        ),
        externalPlaceId: candidate.externalPlaceId,
        displayName: candidate.displayName,
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        city: candidate.city,
        state: candidate.state,
        country: candidate.country,
        category: "destination" as const,
        dataSource: this.policy.providerName,
        verificationStatus: "verified" as const,
        lastVerifiedAt: new Date().toISOString(),
      },
    };
  }

  async findNearbyAttractions(params: NearbyParams) {
    const search = new URLSearchParams({
      categories: "tourism,natural,heritage,religion,leisure",
      filter: `circle:${params.longitude},${params.latitude},${Math.min(
        50000,
        Math.max(1000, params.radiusMeters)
      )}`,
      limit: String(Math.min(15, params.limit ?? 8)),
      apiKey: this.apiKey,
    });

    const data = await this.fetchJson<{
      features?: {
        properties?: Record<string, unknown>;
        geometry?: { coordinates?: [number, number] };
      }[];
    }>(`https://api.geoapify.com/v2/places?${search.toString()}`);

    const interestSet = new Set(
      (params.interests ?? []).map((i) => i.toLowerCase())
    );
    const attractions: NearbyAttraction[] = (data.features ?? [])
      .map((f): NearbyAttraction | null => {
        const p = f.properties ?? {};
        const lat = Number(p.lat ?? f.geometry?.coordinates?.[1]);
        const lng = Number(p.lon ?? f.geometry?.coordinates?.[0]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !p.name) {
          return null;
        }
        const rawCats = Array.isArray(p.categories)
          ? (p.categories as string[])
          : [];
        const matched = rawCats.filter((c) =>
          Array.from(interestSet).some((interest) =>
            c.toLowerCase().includes(interest)
          )
        );
        return {
          externalPlaceId: String(p.place_id || `${lat},${lng}`),
          name: String(p.name),
          category: String(rawCats[0] || "attraction"),
          distanceMeters:
            typeof p.distance === "number" ? Math.round(p.distance) : null,
          latitude: lat,
          longitude: lng,
          address: typeof p.formatted === "string" ? p.formatted : undefined,
          dataSource: this.policy.providerName,
          matchedInterests: matched,
          verificationNote:
            "Point of interest sourced via Geoapify OSM data; verify opening hours locally.",
        };
      })
      .filter((a): a is NearbyAttraction => a !== null);

    return {
      attractions,
      creditsUsed: 1,
      providerAvailable: true,
      note: ATTRIBUTION,
    };
  }

  async calculateRouteSegment(
    params: RouteSegmentRequest
  ): Promise<{ segment: RouteSegment; creditsUsed: number }> {
    const isTransit =
      params.mode === "train" ||
      params.mode === "flight" ||
      params.mode === "bus";

    if (isTransit) {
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
          verificationStatus: "transit_schedule_unavailable",
          attributionText: ATTRIBUTION,
          note: `Road driving routes are not substituted for ${params.mode} schedules or fares.`,
        },
      };
    }

    if (
      params.from.latitude === null ||
      params.from.longitude === null ||
      params.to.latitude === null ||
      params.to.longitude === null
    ) {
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
          verificationStatus: "coordinates_incomplete",
          attributionText: ATTRIBUTION,
          note: "Coordinates for origin or destination could not be verified.",
        },
      };
    }

    const geoMode =
      params.mode === "bike"
        ? "motorcycle"
        : params.mode === "walk"
          ? "walk"
          : "drive";

    const search = new URLSearchParams({
      waypoints: `${params.from.latitude},${params.from.longitude}|${params.to.latitude},${params.to.longitude}`,
      mode: geoMode,
      apiKey: this.apiKey,
    });

    const data = await this.fetchJson<{
      features?: {
        properties?: { distance?: number; time?: number };
        geometry?: { coordinates?: [number, number][][] };
      }[];
    }>(`https://api.geoapify.com/v1/routing?${search.toString()}`);

    const feat = data.features?.[0];
    const distanceMeters =
      typeof feat?.properties?.distance === "number"
        ? Math.round(feat.properties.distance)
        : null;
    const durationSeconds =
      typeof feat?.properties?.time === "number"
        ? Math.round(feat.properties.time)
        : null;

    const rawCoords = feat?.geometry?.coordinates?.[0] ?? [];
    const polylinePoints: GeoPoint[] = rawCoords.map(([lng, lat]) => ({
      latitude: lat,
      longitude: lng,
    }));

    return {
      creditsUsed: 1,
      segment: {
        id: `seg-${params.from.internalId}-to-${params.to.internalId}`,
        dayNumber: params.dayNumber,
        fromInternalId: params.from.internalId,
        toInternalId: params.to.internalId,
        fromLabel: params.from.displayName,
        toLabel: params.to.displayName,
        mode: params.mode,
        distanceMeters,
        durationSeconds,
        encodedPolyline: null,
        polylinePoints,
        tollEstimate: null, // Geoapify does not provide live toll pricing
        providerName: this.policy.providerName,
        calculatedAt: new Date().toISOString(),
        verificationStatus:
          distanceMeters !== null ? "provider_verified" : "provider_unavailable",
        attributionText: ATTRIBUTION,
      },
    };
  }

  async calculateDistanceMatrix(params: MatrixRequest): Promise<MatrixResponse> {
    const valid = params.locations.every(
      (l) => l.latitude !== null && l.longitude !== null
    );
    if (!valid || params.locations.length === 0) {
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
        attributionText: ATTRIBUTION,
      };
    }

    const mode =
      params.mode === "bike"
        ? "motorcycle"
        : params.mode === "walk"
          ? "walk"
          : "drive";

    const pts = params.locations.map((l) => ({
      location: [l.longitude!, l.latitude!],
    }));

    const data = await this.fetchJson<{
      sources_to_targets?: { distance?: number; time?: number }[][];
    }>(`https://api.geoapify.com/v1/routematrix?apiKey=${this.apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, sources: pts, targets: pts }),
    });

    const rows = data.sources_to_targets ?? [];
    const distanceMeters = rows.map((row) =>
      row.map((cell) =>
        typeof cell.distance === "number" ? Math.round(cell.distance) : null
      )
    );
    const durationSeconds = rows.map((row) =>
      row.map((cell) =>
        typeof cell.time === "number" ? Math.round(cell.time) : null
      )
    );

    return {
      distanceMeters,
      durationSeconds,
      providerName: this.policy.providerName,
      verified: rows.length === params.locations.length,
      creditsUsed: 1,
      attributionText: ATTRIBUTION,
    };
  }
}
