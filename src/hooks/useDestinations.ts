import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_DESTINATION_FILTERS,
  DestinationService,
  countActiveAdvancedFilters,
} from "../services/destinationService";
import type {
  Destination,
  DestinationFilters,
  TravelCategory,
} from "../types/destination";

export type AdvancedFilterValues = Pick<
  DestinationFilters,
  "budgetTier" | "durationBucket" | "preferredMonth" | "region"
>;

/**
 * Manages destination catalogue loading, search, category, and advanced filters.
 */
export function useDestinations() {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<DestinationFilters>(
    DEFAULT_DESTINATION_FILTERS
  );

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await DestinationService.fetchDestinations();
      setDestinations(data);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to load destinations right now.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    DestinationService.fetchDestinations()
      .then((data) => {
        if (!active) return;
        setDestinations(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load destinations right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const setSearchQuery = useCallback((searchQuery: string) => {
    setFilters((prev) => ({ ...prev, searchQuery }));
  }, []);

  const setCategory = useCallback((category: TravelCategory) => {
    setFilters((prev) => ({ ...prev, category }));
  }, []);

  const applyAdvancedFilters = useCallback(
    (advanced: AdvancedFilterValues) => {
      setFilters((prev) => ({ ...prev, ...advanced }));
    },
    []
  );

  const resetAdvancedFilters = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      budgetTier: null,
      durationBucket: null,
      preferredMonth: null,
      region: null,
    }));
  }, []);

  const resetAllFilters = useCallback(() => {
    setFilters(DEFAULT_DESTINATION_FILTERS);
  }, []);

  const filteredDestinations = useMemo(
    () => DestinationService.filterDestinations(destinations, filters),
    [destinations, filters]
  );

  const activeAdvancedFilterCount = useMemo(
    () => countActiveAdvancedFilters(filters),
    [filters]
  );

  return {
    destinations,
    filteredDestinations,
    loading,
    error,
    filters,
    activeAdvancedFilterCount,
    reload,
    setSearchQuery,
    setCategory,
    applyAdvancedFilters,
    resetAdvancedFilters,
    resetAllFilters,
  };
}
