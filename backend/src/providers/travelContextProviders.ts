import {
  CURATED_INDIAN_DESTINATIONS,
  type CuratedDestinationRecord,
} from "../data/curatedDestinations.js";
import type { TripPlanningRequest } from "../types/shared.js";

export type ProviderAvailability<T> =
  | { status: "available"; data: T }
  | { status: "unavailable"; provider: string; reason: string };

export interface DestinationInfoProvider {
  findCuratedDestinations(names: string[]): Promise<CuratedDestinationRecord[]>;
  listAllCurated(): Promise<CuratedDestinationRecord[]>;
}

export interface PlacesInfoProvider {
  getVerifiedPlaces(destinationName: string): Promise<ProviderAvailability<unknown[]>>;
}

export interface RouteInfoProvider {
  getRouteSummary(
    originName: string,
    destinationNames: string[]
  ): Promise<
    ProviderAvailability<{
      distanceKm: number;
      estimatedDrivingHours: number;
    }>
  >;
}

export interface WeatherInfoProvider {
  getForecast(
    destinationName: string,
    dateRange: { startDate?: string; endDate?: string }
  ): Promise<ProviderAvailability<{ summary: string }>>;
}

export interface TravelExpenseProvider {
  getDailyDestinationEstimate(
    destinationName: string
  ): Promise<
    ProviderAvailability<{
      currency: "INR";
      minPerPersonPerDay: number;
      maxPerPersonPerDay: number;
      tier: "budget" | "moderate" | "luxury";
      note: string;
    }>
  >;
}

export interface TravelContextBundle {
  curatedDestinations: CuratedDestinationRecord[];
  expenseEstimates: Record<
    string,
    {
      currency: "INR";
      minPerPersonPerDay: number;
      maxPerPersonPerDay: number;
      tier: "budget" | "moderate" | "luxury";
      note: string;
    }
  >;
  routeDistanceKm: number | null;
  routeEstimatedDrivingHours: number | null;
  weatherGuidanceSummary?: string;
  unavailableProviders: string[];
  providerNotes: string[];
}

export const defaultDestinationInfoProvider: DestinationInfoProvider = {
  async findCuratedDestinations(names: string[]) {
    const normalized = names.map((n) => n.trim().toLowerCase());
    return CURATED_INDIAN_DESTINATIONS.filter(
      (d) =>
        normalized.includes(d.id.toLowerCase()) ||
        normalized.includes(d.name.toLowerCase()) ||
        d.cities.some((c) => normalized.includes(c.toLowerCase()))
    );
  },
  async listAllCurated() {
    return CURATED_INDIAN_DESTINATIONS;
  },
};

export const defaultPlacesInfoProvider: PlacesInfoProvider = {
  async getVerifiedPlaces() {
    return {
      status: "unavailable",
      provider: "GooglePlacesProvider",
      reason: "External Places API is not configured in this phase.",
    };
  },
};

export const defaultRouteInfoProvider: RouteInfoProvider = {
  async getRouteSummary() {
    return {
      status: "unavailable",
      provider: "GoogleRoutesProvider",
      reason: "External Routes / Distance Matrix API is not configured in this phase.",
    };
  },
};

export const defaultWeatherInfoProvider: WeatherInfoProvider = {
  async getForecast() {
    return {
      status: "unavailable",
      provider: "WeatherProvider",
      reason: "External live weather API is not configured in this phase.",
    };
  },
};

export const defaultTravelExpenseProvider: TravelExpenseProvider = {
  async getDailyDestinationEstimate(destinationName: string) {
    const normalized = destinationName.trim().toLowerCase();
    const match = CURATED_INDIAN_DESTINATIONS.find(
      (d) =>
        d.name.toLowerCase() === normalized ||
        d.id.toLowerCase() === normalized ||
        d.cities.some((c) => c.toLowerCase() === normalized)
    );

    if (!match || !match.estimatedDailyExpenses) {
      return {
        status: "unavailable",
        provider: "TravelExpenseProvider",
        reason: `No curated daily expense data available for "${destinationName}".`,
      };
    }

    return {
      status: "available",
      data: match.estimatedDailyExpenses,
    };
  },
};

export interface TravelContextProviders {
  destinationInfo: DestinationInfoProvider;
  placesInfo: PlacesInfoProvider;
  routeInfo: RouteInfoProvider;
  weatherInfo: WeatherInfoProvider;
  expenseInfo: TravelExpenseProvider;
}

export const defaultTravelContextProviders: TravelContextProviders = {
  destinationInfo: defaultDestinationInfoProvider,
  placesInfo: defaultPlacesInfoProvider,
  routeInfo: defaultRouteInfoProvider,
  weatherInfo: defaultWeatherInfoProvider,
  expenseInfo: defaultTravelExpenseProvider,
};

export async function buildTravelContextBundle(
  request: TripPlanningRequest,
  providers: TravelContextProviders = defaultTravelContextProviders
): Promise<TravelContextBundle> {
  const targetNames = request.destinations.map(
    (d) => d.destinationId || d.name
  );
  const curatedDestinations =
    request.mode === "known" && targetNames.length > 0
      ? await providers.destinationInfo.findCuratedDestinations(targetNames)
      : [];

  const expenseEstimates: TravelContextBundle["expenseEstimates"] = {};
  const unavailableSet = new Set<string>();
  const providerNotes: string[] = [];

  for (const dest of request.destinations) {
    const est = await providers.expenseInfo.getDailyDestinationEstimate(
      dest.destinationId || dest.name
    );
    if (est.status === "available") {
      expenseEstimates[dest.name] = est.data;
    } else {
      unavailableSet.add(est.provider);
      providerNotes.push(est.reason);
    }
  }

  const routeResult = await providers.routeInfo.getRouteSummary(
    request.origin.name,
    request.destinations.map((d) => d.name)
  );
  let routeDistanceKm: number | null = null;
  let routeEstimatedDrivingHours: number | null = null;
  if (routeResult.status === "available") {
    routeDistanceKm = routeResult.data.distanceKm;
    routeEstimatedDrivingHours = routeResult.data.estimatedDrivingHours;
  } else {
    unavailableSet.add(routeResult.provider);
    providerNotes.push(routeResult.reason);
  }

  const placesResult = await providers.placesInfo.getVerifiedPlaces(
    request.destinations[0]?.name || request.origin.name
  );
  if (placesResult.status === "unavailable") {
    unavailableSet.add(placesResult.provider);
    providerNotes.push(placesResult.reason);
  }

  const weatherResult = await providers.weatherInfo.getForecast(
    request.destinations[0]?.name || request.origin.name,
    {
      startDate: request.dates.startDate || undefined,
      endDate: request.dates.endDate || undefined,
    }
  );
  if (weatherResult.status === "unavailable") {
    unavailableSet.add(weatherResult.provider);
    providerNotes.push(weatherResult.reason);
  }

  return {
    curatedDestinations,
    expenseEstimates,
    routeDistanceKm,
    routeEstimatedDrivingHours,
    unavailableProviders: Array.from(unavailableSet),
    providerNotes,
  };
}
