import { HttpError } from "../middleware/errorHandler.js";
import {
  normalizeInternalId,
  type GeoProvider,
} from "../providers/geo/geoProvider.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type {
  GeoPoint,
  LocationCategory,
  LocationStop,
  NearbyAttraction,
  ResolvedLocation,
} from "../types/shared.js";
import { getUtcDateKey } from "./usageLimitService.js";

export interface GeoServiceConfig {
  geoDailyCreditLimit: number;
  geoLocationCacheTtlHours: number;
}

export class GeoVerificationService {
  private readonly provider: GeoProvider;
  private readonly repository: PlannerRepository;
  private readonly dailyCreditLimit: number;
  private readonly locationCacheTtlMs: number;

  constructor(options: {
    provider: GeoProvider;
    repository: PlannerRepository;
    config: GeoServiceConfig;
  }) {
    this.provider = options.provider;
    this.repository = options.repository;
    this.dailyCreditLimit = options.config.geoDailyCreditLimit;
    this.locationCacheTtlMs =
      options.config.geoLocationCacheTtlHours * 60 * 60 * 1000;
  }

  private async ensureCredits(userId: string, neededCredits = 1): Promise<void> {
    if (neededCredits <= 0) return;
    const used = await this.repository.getDailyProviderCredits(
      userId,
      getUtcDateKey()
    );
    if (used + neededCredits > this.dailyCreditLimit) {
      throw new HttpError(
        429,
        "GEO_DAILY_LIMIT_EXCEEDED",
        `Daily map & routing credit quota (${this.dailyCreditLimit}) reached.`
      );
    }
  }

  private async logUsage(params: {
    userId: string;
    operation:
      | "autocomplete"
      | "geocode"
      | "place_details"
      | "nearby"
      | "route"
      | "matrix";
    creditsUsed: number;
    cacheHit: boolean;
    latencyMs: number;
    status: "success" | "failed" | "rate_limited";
  }): Promise<void> {
    await this.repository.recordProviderUsage({
      userId: params.userId,
      dateKey: getUtcDateKey(),
      provider: this.provider.policy.providerName,
      operation: params.operation,
      creditsUsed: params.creditsUsed,
      cacheHit: params.cacheHit,
      latencyMs: params.latencyMs,
      status: params.status,
    });
  }

  async searchPlaces(params: {
    userId: string;
    query: string;
    scope?: "all" | "destinations";
    countryCode?: string;
    limit?: number;
  }) {
    const started = Date.now();
    const trimmed = params.query.trim();
    if (trimmed.length > 0 && trimmed.length < 2) {
      return {
        candidates: [],
        providerName: this.provider.policy.providerName,
        attributionText: this.provider.policy.attributionText,
        requiresMinQueryLength: true,
      };
    }

    const needCredits =
      this.provider.policy.providerName === "CuratedLocalCatalogue" ||
      trimmed.length === 0
        ? 0
        : 1;
    await this.ensureCredits(params.userId, needCredits);

    try {
      const result = await this.provider.autocomplete({
        query: trimmed,
        scope: params.scope,
        countryCode: params.countryCode,
        limit: params.limit,
      });

      await this.logUsage({
        userId: params.userId,
        operation: "autocomplete",
        creditsUsed: result.creditsUsed,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "success",
      });

      return {
        ...result,
        requiresMinQueryLength: false,
      };
    } catch (err) {
      await this.logUsage({
        userId: params.userId,
        operation: "autocomplete",
        creditsUsed: 0,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "failed",
      });
      throw err;
    }
  }

  async getPlaceDetails(userId: string, externalPlaceId: string) {
    const started = Date.now();
    const cacheKey = `place:${this.provider.policy.providerName}:${externalPlaceId}`;

    if (this.provider.policy.cacheableByPolicy) {
      const cached = await this.repository.getCachedResolvedLocation(cacheKey);
      if (cached) {
        await this.logUsage({
          userId,
          operation: "place_details",
          creditsUsed: 0,
          cacheHit: true,
          latencyMs: Date.now() - started,
          status: "success",
        });
        return cached;
      }
    }

    await this.ensureCredits(userId, 1);
    const res = await this.provider.getPlaceDetails(externalPlaceId);
    await this.logUsage({
      userId,
      operation: "place_details",
      creditsUsed: res.creditsUsed,
      cacheHit: false,
      latencyMs: Date.now() - started,
      status: "success",
    });

    if (res.location && this.provider.policy.cacheableByPolicy) {
      await this.repository.setCachedResolvedLocation(
        cacheKey,
        res.location,
        this.provider.policy.providerName,
        this.locationCacheTtlMs
      );
    }
    return res.location;
  }

  async verifyLocation(params: {
    userId: string;
    name: string;
    category: LocationCategory;
    existingCoordinates?: GeoPoint;
    existingSource?: "curated" | "manual";
    countryCode?: string;
    biasPoint?: GeoPoint;
  }): Promise<ResolvedLocation> {
    const internalId = normalizeInternalId(params.name, params.category);

    // Preserve verified curated stop coordinates without redundant API spend
    if (
      params.existingSource === "curated" &&
      params.existingCoordinates &&
      Number.isFinite(params.existingCoordinates.latitude) &&
      Number.isFinite(params.existingCoordinates.longitude)
    ) {
      return {
        internalId,
        externalPlaceId: null,
        displayName: params.name,
        latitude: params.existingCoordinates.latitude,
        longitude: params.existingCoordinates.longitude,
        country: "India",
        category: params.category,
        dataSource: "CuratedLocalCatalogue",
        verificationStatus: "curated_partial",
        lastVerifiedAt: new Date().toISOString(),
        verificationNote:
          "Coordinates sourced from curated catalogue; hours and live access not verified.",
      };
    }

    const started = Date.now();
    const cacheKey = `geocode:${this.provider.policy.providerName}:${params.name
      .trim()
      .toLowerCase()}:${params.countryCode || "any"}`;

    if (this.provider.policy.cacheableByPolicy) {
      const cached = await this.repository.getCachedResolvedLocation(cacheKey);
      if (cached) {
        await this.logUsage({
          userId: params.userId,
          operation: "geocode",
          creditsUsed: 0,
          cacheHit: true,
          latencyMs: Date.now() - started,
          status: "success",
        });
        return {
          ...cached,
          internalId,
          category: params.category,
        };
      }
    }

    try {
      await this.ensureCredits(
        params.userId,
        this.provider.policy.providerName === "CuratedLocalCatalogue" ? 0 : 1
      );
      const res = await this.provider.geocodeLocation({
        query: params.name,
        countryCode: params.countryCode,
        category: params.category,
        biasPoint: params.biasPoint,
      });

      await this.logUsage({
        userId: params.userId,
        operation: "geocode",
        creditsUsed: res.creditsUsed,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "success",
      });

      if (
        this.provider.policy.cacheableByPolicy &&
        res.location.verificationStatus !== "ambiguous"
      ) {
        await this.repository.setCachedResolvedLocation(
          cacheKey,
          res.location,
          this.provider.policy.providerName,
          this.locationCacheTtlMs
        );
      }

      return res.location;
    } catch {
      await this.logUsage({
        userId: params.userId,
        operation: "geocode",
        creditsUsed: 0,
        cacheHit: false,
        latencyMs: Date.now() - started,
        status: "failed",
      });
      return {
        internalId,
        externalPlaceId: null,
        displayName: params.name,
        latitude: null,
        longitude: null,
        category: params.category,
        dataSource: this.provider.policy.providerName,
        verificationStatus: "unresolved",
        lastVerifiedAt: null,
        verificationNote:
          "Geographical lookup failed; coordinates left empty rather than invented.",
      };
    }
  }

  async resolveLocationStops(
    userId: string,
    stops: LocationStop[],
    category: LocationCategory
  ): Promise<ResolvedLocation[]> {
    const out: ResolvedLocation[] = [];
    for (const stop of stops) {
      const resolved = await this.verifyLocation({
        userId,
        name: stop.name,
        category,
        existingCoordinates: stop.coordinates,
        existingSource: stop.source,
      });
      out.push({
        ...resolved,
        internalId: stop.id || resolved.internalId,
        city: resolved.city || stop.name,
        state: resolved.state || stop.stateOrRegion,
        country: resolved.country || stop.country,
      });
    }
    return out;
  }

  async discoverNearbyAttractions(params: {
    userId: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    interests?: string[];
    limit?: number;
  }): Promise<{
    attractions: NearbyAttraction[];
    providerAvailable: boolean;
    note: string;
  }> {
    const started = Date.now();
    await this.ensureCredits(
      params.userId,
      this.provider.policy.providerName === "CuratedLocalCatalogue" ? 0 : 1
    );

    const res = await this.provider.findNearbyAttractions({
      latitude: params.latitude,
      longitude: params.longitude,
      radiusMeters: params.radiusMeters ?? 15000,
      interests: params.interests,
      limit: params.limit ?? 8,
    });

    await this.logUsage({
      userId: params.userId,
      operation: "nearby",
      creditsUsed: res.creditsUsed,
      cacheHit: false,
      latencyMs: Date.now() - started,
      status: "success",
    });

    return {
      attractions: res.attractions,
      providerAvailable: res.providerAvailable,
      note: res.note,
    };
  }
}
