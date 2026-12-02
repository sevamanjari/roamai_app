import type {
  NearbyAttraction,
  ResolvedLocation,
  ResolvedLocationCandidate,
  RouteSegment,
} from "../../types/shared.js";
import {
  decodeEncodedPolyline,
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

const GOOGLE_ATTRIBUTION = "Map & route data © Google";

/**
 * Google Places API (New) & Routes API adapter.
 * Sets cacheableByPolicy=false to strictly comply with Google Maps Platform ToS §3.2.3
 * (prohibiting persistent caching/storage of Places/Routes payloads).
 */
export class GoogleMapsGeoProvider implements GeoProvider {
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  readonly policy: GeoProviderPolicy;

  constructor(options: {
    apiKey: string;
    timeoutMs: number;
    maxWaypoints: number;
  }) {
    if (!options.apiKey) {
      throw new Error("GoogleMapsGeoProvider requires GOOGLE_MAPS_API_KEY.");
    }
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.policy = {
      providerName: "GoogleMapsPlatform",
      cacheableByPolicy: false,
      attributionText: GOOGLE_ATTRIBUTION,
      attributionRequired: true,
      supportsRoadRouting: true,
      supportsMatrix: true,
      supportsNearby: true,
      maxWaypoints: Math.min(options.maxWaypoints, 25),
      supportedModes: ["car", "bike", "walk"],
    };
  }

  private async fetchGoogle<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      throw new GeoProviderError(
        `GOOGLE_MAPS_HTTP_${res.status}`,
        `Google Maps API responded with status ${res.status}`,
        res.status >= 500 || res.status === 429
      );
    }
    return (await res.json()) as T;
  }

  async autocomplete(params: AutocompleteParams): Promise<AutocompleteResult> {
    const data = await this.fetchGoogle<{
      suggestions?: {
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
        };
      }[];
    }>("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
      },
      body: JSON.stringify({
        input: params.query.trim(),
        ...(params.countryCode
          ? { includedRegionCodes: [params.countryCode.toUpperCase()] }
          : {}),
      }),
    });

    const candidates: ResolvedLocationCandidate[] = (data.suggestions ?? [])
      .map((s): ResolvedLocationCandidate | null => {
        const pred = s.placePrediction;
        if (!pred?.placeId || !pred.text?.text) return null;
        return {
          externalPlaceId: pred.placeId,
          displayName: pred.text.text,
          latitude: NaN,
          longitude: NaN,
        };
      })
      .filter((c): c is ResolvedLocationCandidate => c !== null)
      .slice(0, params.limit ?? 8);

    return {
      candidates,
      creditsUsed: 1,
      providerName: this.policy.providerName,
      attributionText: GOOGLE_ATTRIBUTION,
    };
  }

  async geocodeLocation(params: GeocodeParams) {
    const category = params.category ?? "destination";
    const internalId = normalizeInternalId(params.query, category);

    const data = await this.fetchGoogle<{
      places?: {
        id?: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
      }[];
    }>("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location",
      },
      body: JSON.stringify({
        textQuery: params.query.trim(),
        pageSize: 5,
        ...(params.countryCode
          ? { regionCode: params.countryCode.toUpperCase() }
          : {}),
      }),
    });

    const candidates: ResolvedLocationCandidate[] = (data.places ?? [])
      .map((p): ResolvedLocationCandidate | null => {
        const lat = p.location?.latitude;
        const lng = p.location?.longitude;
        if (typeof lat !== "number" || typeof lng !== "number" || !p.id) {
          return null;
        }
        return {
          externalPlaceId: p.id,
          displayName: p.displayName?.text || p.formattedAddress || params.query,
          latitude: lat,
          longitude: lng,
        };
      })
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
        },
      };
    }

    const first = candidates[0];
    return {
      creditsUsed: 1,
      location: {
        internalId,
        externalPlaceId: first.externalPlaceId,
        displayName: first.displayName,
        latitude: first.latitude,
        longitude: first.longitude,
        category,
        dataSource: this.policy.providerName,
        verificationStatus: "verified" as const,
        lastVerifiedAt: new Date().toISOString(),
        verificationNote:
          "Resolved via Google Places API (not cached persistently per Google ToS).",
      },
    };
  }

  async getPlaceDetails(externalPlaceId: string) {
    const data = await this.fetchGoogle<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
    }>(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(
        externalPlaceId
      )}`,
      {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": "id,displayName,formattedAddress,location",
        },
      }
    );

    if (
      !data.id ||
      typeof data.location?.latitude !== "number" ||
      typeof data.location?.longitude !== "number"
    ) {
      return { location: null, creditsUsed: 1 };
    }

    return {
      creditsUsed: 1,
      location: {
        internalId: normalizeInternalId(
          data.displayName?.text || externalPlaceId,
          "destination"
        ),
        externalPlaceId: data.id,
        displayName: data.displayName?.text || data.formattedAddress || data.id,
        latitude: data.location.latitude,
        longitude: data.location.longitude,
        category: "destination" as const,
        dataSource: this.policy.providerName,
        verificationStatus: "verified" as const,
        lastVerifiedAt: new Date().toISOString(),
      },
    };
  }

  async findNearbyAttractions(params: NearbyParams) {
    const data = await this.fetchGoogle<{
      places?: {
        id?: string;
        displayName?: { text?: string };
        primaryTypeDisplayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
      }[];
    }>("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.primaryTypeDisplayName,places.formattedAddress,places.location",
      },
      body: JSON.stringify({
        includedTypes: ["tourist_attraction", "park", "museum"],
        maxResultCount: Math.min(10, params.limit ?? 8),
        locationRestriction: {
          circle: {
            center: { latitude: params.latitude, longitude: params.longitude },
            radius: Math.min(50000, params.radiusMeters),
          },
        },
      }),
    });

    const attractions: NearbyAttraction[] = (data.places ?? [])
      .map((p): NearbyAttraction | null => {
        const lat = p.location?.latitude;
        const lng = p.location?.longitude;
        if (!p.id || typeof lat !== "number" || typeof lng !== "number") {
          return null;
        }
        return {
          externalPlaceId: p.id,
          name: p.displayName?.text || "Attraction",
          category: p.primaryTypeDisplayName?.text || "Attraction",
          distanceMeters: null,
          latitude: lat,
          longitude: lng,
          address: p.formattedAddress,
          dataSource: this.policy.providerName,
          matchedInterests: [],
          verificationNote: GOOGLE_ATTRIBUTION,
        };
      })
      .filter((a): a is NearbyAttraction => a !== null);

    return {
      attractions,
      creditsUsed: 1,
      providerAvailable: true,
      note: GOOGLE_ATTRIBUTION,
    };
  }

  async calculateRouteSegment(
    params: RouteSegmentRequest
  ): Promise<{ segment: RouteSegment; creditsUsed: number }> {
    const isTransit =
      params.mode === "train" ||
      params.mode === "flight" ||
      params.mode === "bus";

    if (
      isTransit ||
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
          verificationStatus: isTransit
            ? "transit_schedule_unavailable"
            : "coordinates_incomplete",
          attributionText: GOOGLE_ATTRIBUTION,
        },
      };
    }

    const travelMode =
      params.mode === "walk"
        ? "WALK"
        : params.mode === "bike"
          ? "TWO_WHEELER"
          : "DRIVE";

    const data = await this.fetchGoogle<{
      routes?: {
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
      }[];
    }>("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: {
          location: {
            latLng: {
              latitude: params.from.latitude,
              longitude: params.from.longitude,
            },
          },
        },
        destination: {
          location: {
            latLng: {
              latitude: params.to.latitude,
              longitude: params.to.longitude,
            },
          },
        },
        travelMode,
      }),
    });

    const route = data.routes?.[0];
    const encoded = route?.polyline?.encodedPolyline ?? null;
    const durationSeconds = route?.duration
      ? Number.parseInt(route.duration.replace("s", ""), 10)
      : null;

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
        distanceMeters:
          typeof route?.distanceMeters === "number"
            ? route.distanceMeters
            : null,
        durationSeconds: Number.isFinite(durationSeconds)
          ? durationSeconds
          : null,
        encodedPolyline: encoded,
        polylinePoints: encoded ? decodeEncodedPolyline(encoded) : [],
        tollEstimate: null,
        providerName: this.policy.providerName,
        calculatedAt: new Date().toISOString(),
        verificationStatus: route ? "provider_verified" : "provider_unavailable",
        attributionText: GOOGLE_ATTRIBUTION,
      },
    };
  }

  async calculateDistanceMatrix(params: MatrixRequest): Promise<MatrixResponse> {
    const n = params.locations.length;
    const valid = params.locations.every(
      (l) => l.latitude !== null && l.longitude !== null
    );
    const empty = Array.from({ length: n }, () =>
      Array.from({ length: n }, () => null as number | null)
    );
    if (!valid || n === 0) {
      return {
        distanceMeters: empty,
        durationSeconds: empty,
        providerName: this.policy.providerName,
        verified: false,
        creditsUsed: 0,
        attributionText: GOOGLE_ATTRIBUTION,
      };
    }

    const waypoints = params.locations.map((l) => ({
      waypoint: {
        location: {
          latLng: { latitude: l.latitude!, longitude: l.longitude! },
        },
      },
    }));

    const rows = await this.fetchGoogle<
      {
        originIndex?: number;
        destinationIndex?: number;
        distanceMeters?: number;
        duration?: string;
      }[]
    >("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask":
          "originIndex,destinationIndex,distanceMeters,duration",
      },
      body: JSON.stringify({
        origins: waypoints,
        destinations: waypoints,
        travelMode:
          params.mode === "walk"
            ? "WALK"
            : params.mode === "bike"
              ? "TWO_WHEELER"
              : "DRIVE",
      }),
    });

    const distanceMeters = empty.map((r) => [...r]);
    const durationSeconds = empty.map((r) => [...r]);
    for (const cell of rows ?? []) {
      const oi = cell.originIndex;
      const di = cell.destinationIndex;
      if (typeof oi === "number" && typeof di === "number") {
        distanceMeters[oi][di] =
          typeof cell.distanceMeters === "number" ? cell.distanceMeters : null;
        durationSeconds[oi][di] = cell.duration
          ? Number.parseInt(cell.duration.replace("s", ""), 10)
          : null;
      }
    }

    return {
      distanceMeters,
      durationSeconds,
      providerName: this.policy.providerName,
      verified: true,
      creditsUsed: Math.max(1, n),
      attributionText: GOOGLE_ATTRIBUTION,
    };
  }
}
