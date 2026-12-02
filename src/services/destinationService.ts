import {
  CURATED_DESTINATIONS,
  DURATION_OPTIONS,
} from "../data/destinations";
import type {
  DailyExpenseEstimate,
  Destination,
  DestinationFilters,
} from "../types/destination";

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
  async fetchDestinations(): Promise<Destination[]> {
    return CURATED_DESTINATIONS;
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
