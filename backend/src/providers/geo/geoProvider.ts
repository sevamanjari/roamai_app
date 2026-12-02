import type {
  GeoPoint,
  LocationCategory,
  NearbyAttraction,
  ResolvedLocation,
  ResolvedLocationCandidate,
  RouteSegment,
  RoutingTransportMode,
} from "../../types/shared.js";

export interface GeoProviderPolicy {
  providerName: string;
  cacheableByPolicy: boolean;
  attributionText: string;
  attributionRequired: boolean;
  supportsRoadRouting: boolean;
  supportsMatrix: boolean;
  supportsNearby: boolean;
  maxWaypoints: number;
  supportedModes: ("car" | "bike" | "walk")[];
}

export interface AutocompleteParams {
  query: string;
  scope?: "all" | "destinations";
  countryCode?: string;
  limit?: number;
}

export interface AutocompleteResult {
  candidates: ResolvedLocationCandidate[];
  creditsUsed: number;
  providerName: string;
  attributionText: string;
}

export interface GeocodeParams {
  query: string;
  countryCode?: string;
  category?: LocationCategory;
  biasPoint?: GeoPoint;
}

export interface NearbyParams {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  interests?: string[];
  limit?: number;
}

export interface RouteSegmentRequest {
  from: ResolvedLocation;
  to: ResolvedLocation;
  mode: RoutingTransportMode;
  dayNumber?: number;
}

export interface MatrixRequest {
  locations: ResolvedLocation[];
  mode: "car" | "bike" | "walk";
}

export interface MatrixResponse {
  distanceMeters: (number | null)[][];
  durationSeconds: (number | null)[][];
  providerName: string;
  verified: boolean;
  creditsUsed: number;
  attributionText: string;
}

export class GeoProviderError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = true) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

export interface GeoProvider {
  readonly policy: GeoProviderPolicy;

  autocomplete(
    params: AutocompleteParams
  ): Promise<AutocompleteResult>;

  geocodeLocation(
    params: GeocodeParams
  ): Promise<{ location: ResolvedLocation; creditsUsed: number }>;

  getPlaceDetails(
    externalPlaceId: string
  ): Promise<{ location: ResolvedLocation | null; creditsUsed: number }>;

  findNearbyAttractions(
    params: NearbyParams
  ): Promise<{
    attractions: NearbyAttraction[];
    creditsUsed: number;
    providerAvailable: boolean;
    note: string;
  }>;

  calculateRouteSegment(
    params: RouteSegmentRequest
  ): Promise<{ segment: RouteSegment; creditsUsed: number }>;

  calculateDistanceMatrix(
    params: MatrixRequest
  ): Promise<MatrixResponse>;
}

/**
 * Decodes Google/OSRM encoded polyline strings (precision 5) cleanly.
 */
export function decodeEncodedPolyline(encoded: string): GeoPoint[] {
  if (!encoded || !encoded.trim()) return [];
  const points: GeoPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({
      latitude: Number((lat * 1e-5).toFixed(6)),
      longitude: Number((lng * 1e-5).toFixed(6)),
    });
  }

  return points;
}

export function normalizeInternalId(name: string, category: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${category}-${slug || "loc"}`;
}
