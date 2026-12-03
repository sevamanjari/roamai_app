import type {
  PublicAppConfigDTO,
  RemoteDestinationItemDTO,
} from "../types/aiItinerary";
import type {
  Destination,
  DestinationCategory,
  GeographicRegion,
  VisitMonth,
} from "../types/destination";

/**
 * Merges published backend destination records with local curated fallbacks,
 * keeping local curated cover images when a remote record uses an empty coverImage.
 */
export function mergeRemoteDestinations(
  remoteItems: RemoteDestinationItemDTO[],
  remoteEnabled: boolean,
  curatedFallback: Destination[]
): Destination[] {
  if (!remoteEnabled || !Array.isArray(remoteItems) || remoteItems.length === 0) {
    return curatedFallback;
  }

  const curatedById = new Map(curatedFallback.map((d) => [d.id, d]));

  const published = remoteItems
    .filter((item) => item.status === "published")
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return (a.displayPriority ?? 100) - (b.displayPriority ?? 100);
    })
    .map((item): Destination => {
      const localMatch = curatedById.get(item.id);
      return {
        id: item.id,
        name: item.name,
        cities: item.cities,
        stateOrRegion: item.stateOrRegion,
        region: item.region as GeographicRegion,
        country: item.country,
        coverImage: item.coverImage?.trim()
          ? item.coverImage
          : localMatch?.coverImage ?? "",
        shortDescription: item.shortDescription,
        categories: item.categories as DestinationCategory[],
        recommendedMonths: item.recommendedMonths as VisitMonth[],
        recommendedDuration: item.recommendedDuration,
        estimatedDailyExpenses:
          item.estimatedDailyExpenses ??
          localMatch?.estimatedDailyExpenses ?? {
            currency: "INR",
            minPerPersonPerDay: 2500,
            maxPerPersonPerDay: 5500,
            tier: "moderate",
            note: "Estimated typical daily local expenses; verify before booking.",
          },
        coordinates: item.coordinates,
        majorAttractions: item.majorAttractions,
        travelTips:
          item.travelTips && item.travelTips.length > 0
            ? item.travelTips
            : localMatch?.travelTips ?? [],
      };
    });

  return published.length > 0 ? published : curatedFallback;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function evaluateAppConfigNotice(
  config: PublicAppConfigDTO | null,
  currentAppVersion: string
): {
  isMaintenance: boolean;
  maintenanceMessage: string | null;
  belowMinSupported: boolean;
  updateRecommended: boolean;
} {
  if (!config) {
    return {
      isMaintenance: false,
      maintenanceMessage: null,
      belowMinSupported: false,
      updateRecommended: false,
    };
  }

  return {
    isMaintenance: Boolean(config.maintenanceMode),
    maintenanceMessage: config.maintenanceMode
      ? config.maintenanceMessage ||
        "Service maintenance in progress. Downloaded offline trips remain accessible."
      : null,
    belowMinSupported:
      compareSemver(currentAppVersion, config.minSupportedAppVersion) < 0,
    updateRecommended:
      compareSemver(currentAppVersion, config.recommendedAppVersion) < 0,
  };
}

export function shouldSendAnalytics(
  analyticsOptIn: boolean | undefined,
  config?: PublicAppConfigDTO | null
): boolean {
  if (analyticsOptIn !== true) return false;
  if (config && config.featureFlags.analyticsCollectionEnabled === false) {
    return false;
  }
  return true;
}
