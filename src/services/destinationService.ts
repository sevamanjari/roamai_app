import {
  CURATED_DESTINATIONS,
  DURATION_OPTIONS,
} from "../data/destinations";
import type { RemoteDestinationItemDTO } from "../types/aiItinerary";
import type {
  DailyExpenseEstimate,
  Destination,
  DestinationFilters,
} from "../types/destination";
import { mergeRemoteDestinations } from "../utils/platformHelpers";
import { getApiBaseUrl } from "./backendClient";

const DESTINATIONS_CACHE_KEY = "@roamai_destinations_cache_v1";

interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

function getOptionalAsyncStorage(): AsyncStorageLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-async-storage/async-storage");
    const store = mod?.default ?? mod;
    if (typeof store?.getItem === "function" && typeof store?.setItem === "function") {
      return store as AsyncStorageLike;
    }
    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_DESTINATION_FILTERS: DestinationFilters = {
  searchQuery: "",
  category: "All",
  budgetTier: null,
  durationBucket: null,
  preferredMonth: null,
  region: null,
};

/**
 * Counts how many optional advanced filters are currently applied.
 */
export function countActiveAdvancedFilters(filters: DestinationFilters): number {
  let count = 0;
  if (filters.budgetTier) count += 1;
  if (filters.durationBucket) count += 1;
  if (filters.preferredMonth) count += 1;
  if (filters.region) count += 1;
  return count;
}

/**
 * Formats estimated daily local destination expenses clearly without implying total trip cost.
 */
export function formatDailyExpenseRange(
  estimate: DailyExpenseEstimate
): string {
  return `₹${estimate.minPerPersonPerDay.toLocaleString("en-IN")} – ₹${estimate.maxPerPersonPerDay.toLocaleString("en-IN")} / person / day`;
}

/**
 * Backend-ready destination catalogue service.
 * Swap internal data reads with API client calls when connecting a remote catalogue.
 */
export const DestinationService = {
  async loadCachedDestinations(): Promise<Destination[] | null> {
    const store = getOptionalAsyncStorage();
    if (!store) return null;
    try {
      const raw = await store.getItem(DESTINATIONS_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as RemoteDestinationItemDTO[];
      return mergeRemoteDestinations(parsed, true, CURATED_DESTINATIONS);
    } catch {
      return null;
    }
  },

  async fetchDestinations(): Promise<Destination[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/destinations`, {
        method: "GET",
        signal: controller.signal,
      });
      const json = await response.json().catch(() => null);
      if (response.ok && json?.success && json?.data) {
        const remoteEnabled = Boolean(json.data.remoteEnabled);
        const items = Array.isArray(json.data.items)
          ? (json.data.items as RemoteDestinationItemDTO[])
          : [];
        if (remoteEnabled && items.length > 0) {
          const store = getOptionalAsyncStorage();
          if (store) {
            await store
              .setItem(DESTINATIONS_CACHE_KEY, JSON.stringify(items))
              .catch(() => {});
          }
        }
        return mergeRemoteDestinations(items, remoteEnabled, CURATED_DESTINATIONS);
      }
      return (await this.loadCachedDestinations()) ?? CURATED_DESTINATIONS;
    } catch {
      return (await this.loadCachedDestinations()) ?? CURATED_DESTINATIONS;
    } finally {
      clearTimeout(timer);
    }
  },

  async getDestinationById(id: string): Promise<Destination | null> {
    const destinations = await this.fetchDestinations();
    return destinations.find((item) => item.id === id) ?? null;
  },

  filterDestinations(
    destinations: Destination[],
    filters: DestinationFilters
  ): Destination[] {
    const query = filters.searchQuery.trim().toLowerCase();
    const durationOption = filters.durationBucket
      ? DURATION_OPTIONS.find((opt) => opt.id === filters.durationBucket) ?? null
      : null;

    return destinations.filter((dest) => {
      if (
        filters.category !== "All" &&
        !dest.categories.includes(filters.category)
      ) {
        return false;
      }

      if (
        filters.budgetTier &&
        dest.estimatedDailyExpenses?.tier !== filters.budgetTier
      ) {
        return false;
      }

      if (filters.region && dest.region !== filters.region) {
        return false;
      }

      if (
        filters.preferredMonth &&
        !dest.recommendedMonths.includes(filters.preferredMonth)
      ) {
        return false;
      }

      if (durationOption) {
        const overlapsDuration =
          dest.recommendedDuration.maxDays >= durationOption.minDays &&
          dest.recommendedDuration.minDays <= durationOption.maxDays;
        if (!overlapsDuration) {
          return false;
        }
      }

      if (query) {
        const searchableFields = [
          dest.name,
          ...dest.cities,
          dest.stateOrRegion,
          dest.region,
          dest.country,
          ...dest.categories,
        ];
        const matchesQuery = searchableFields.some((field) =>
          field.toLowerCase().includes(query)
        );
        if (!matchesQuery) {
          return false;
        }
      }

      return true;
    });
  },
};
