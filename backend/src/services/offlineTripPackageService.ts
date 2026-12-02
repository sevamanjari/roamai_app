import type { GeoProvider } from "../providers/geo/geoProvider.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import { HttpError } from "../middleware/errorHandler.js";
import {
  calculateParticipantBalances,
  calculateSettlementSuggestions,
  computeFinancialDashboard,
} from "./financialEngine.js";
import { buildManagedTripSummary } from "./tripLifecycleService.js";
import type {
  ItineraryRouteRecord,
  OfflineTripPackageDTO,
  TripFinanceSnapshotDTO,
  TripVersionCheckDTO,
} from "../types/shared.js";
import { hashCanonicalObject } from "../utils/crypto.js";

function sanitizeRouteForOfflineStorage(
  route: ItineraryRouteRecord | null,
  geoProvider?: GeoProvider
): ItineraryRouteRecord | null {
  if (!route) return null;

  const isGoogleOrNonCacheable =
    (geoProvider && !geoProvider.policy.cacheableByPolicy) ||
    route.segments.some((s) => s.providerName.toLowerCase().includes("google")) ||
    route.waypoints.some((w) => w.dataSource.toLowerCase().includes("google"));

  if (!isGoogleOrNonCacheable) {
    return route;
  }

  // Comply with third-party provider licensing/caching limits (e.g. Google Maps ToS §3.2.3):
  // strip external provider coordinates, external place IDs, and encoded polylines while
  // keeping non-proprietary day distance/duration summaries and disclosure.
  return {
    ...route,
    waypoints: route.waypoints.map((w) => ({
      ...w,
      externalPlaceId: null,
      latitude: null,
      longitude: null,
      candidates: undefined,
      verificationNote:
        "Coordinates excluded offline to comply with map provider terms.",
    })),
    segments: route.segments.map((s) => ({
      ...s,
      encodedPolyline: null,
      polylinePoints: [],
      note: "Route geometry excluded offline to comply with map provider terms.",
    })),
    limitations: Array.from(
      new Set([
        ...route.limitations,
        "Detailed provider coordinates and map polylines are omitted from offline storage to comply with provider licensing terms.",
      ])
    ),
  };
}

export const OfflineTripPackageService = {
  async buildOfflinePackage(input: {
    repository: PlannerRepository;
    userId: string;
    itineraryId: string;
    geoProvider?: GeoProvider;
    timezone?: string;
  }): Promise<OfflineTripPackageDTO> {
    const rec = await input.repository.getItineraryById(input.itineraryId);
    if (!rec) {
      throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
    }
    if (rec.userId !== input.userId) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "You do not have permission to download this itinerary."
      );
    }

    const [userState, financeState, rawRoute, cachedWeather] = await Promise.all([
      input.repository.getItineraryUserState(input.userId, rec.id),
      input.repository.getOrInitTripFinanceState(input.userId, rec),
      input.repository.getItineraryRoute(input.userId, rec.id),
      input.repository.getTripWeatherSnapshot(input.userId, rec.id),
    ]);

    const { dashboard } = computeFinancialDashboard({
      budget: financeState.budget,
      itinerary: rec.originalItinerary ?? rec.itinerary,
      categories: financeState.categories,
      participants: financeState.participants,
      expenses: financeState.expenses,
    });
    const balances = calculateParticipantBalances(
      financeState.participants,
      financeState.expenses,
      financeState.settlements
    );
    const settlementSuggestions = calculateSettlementSuggestions(balances);

    const finance: TripFinanceSnapshotDTO = {
      itineraryId: rec.id,
      budget: financeState.budget,
      categories: financeState.categories,
      participants: financeState.participants,
      expenses: financeState.expenses,
      settlements: financeState.settlements,
      balances,
      settlementSuggestions,
      dashboard,
    };

    const route = sanitizeRouteForOfflineStorage(rawRoute, input.geoProvider);
    const summary = buildManagedTripSummary({
      record: rec,
      userState,
      financeState,
      timezoneOverride: input.timezone || userState.timezone,
    });

    const recordDTO: OfflineTripPackageDTO["record"] = {
      id: rec.id,
      userId: rec.userId,
      status: "completed",
      itineraryVersion: rec.itineraryVersion ?? 1,
      tripRequest: rec.tripRequest,
      itinerary: rec.itinerary,
      userState,
      providerModel: rec.providerModel,
      createdAt: rec.createdAt.toISOString(),
      updatedAt: rec.updatedAt.toISOString(),
    };

    const downloadedAt = new Date().toISOString();
    const contentHash = hashCanonicalObject({
      itineraryVersion: recordDTO.itineraryVersion,
      metadataVersion: userState.metadataVersion ?? 1,
      budgetVersion: finance.budget.version,
      expensesCount: finance.expenses.length,
      userStateUpdatedAt: userState.updatedAt,
      serverUpdatedAt: recordDTO.updatedAt,
    });

    return {
      packageVersion: 1,
      itineraryId: rec.id,
      accountId: input.userId,
      itineraryVersion: recordDTO.itineraryVersion,
      contentHash,
      downloadedAt,
      serverUpdatedAt: recordDTO.updatedAt,
      record: recordDTO,
      route,
      finance,
      summary,
      weatherSnapshot:
        cachedWeather && cachedWeather.snapshot.cacheableByPolicy
          ? cachedWeather.snapshot
          : null,
    };
  },

  async checkItineraryVersion(input: {
    repository: PlannerRepository;
    userId: string;
    itineraryId: string;
  }): Promise<TripVersionCheckDTO> {
    const rec = await input.repository.getItineraryById(input.itineraryId);
    if (!rec) {
      return {
        itineraryId: input.itineraryId,
        itineraryVersion: 0,
        metadataVersion: 0,
        budgetVersion: 0,
        serverUpdatedAt: new Date(0).toISOString(),
        userStateUpdatedAt: new Date(0).toISOString(),
        financeUpdatedAt: new Date(0).toISOString(),
        isDeleted: true,
      };
    }
    if (rec.userId !== input.userId) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "You do not have permission to inspect this itinerary."
      );
    }

    const [userState, financeState] = await Promise.all([
      input.repository.getItineraryUserState(input.userId, rec.id),
      input.repository.getOrInitTripFinanceState(input.userId, rec),
    ]);

    return {
      itineraryId: rec.id,
      itineraryVersion: rec.itineraryVersion ?? 1,
      metadataVersion: userState.metadataVersion ?? 1,
      budgetVersion: financeState.budget.version,
      serverUpdatedAt: rec.updatedAt.toISOString(),
      userStateUpdatedAt: userState.updatedAt,
      financeUpdatedAt: financeState.budget.updatedAt,
      isDeleted: false,
    };
  },
};

