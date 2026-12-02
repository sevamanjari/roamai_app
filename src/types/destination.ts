export type DestinationCategory =
  | "Mountains"
  | "Beaches"
  | "Spiritual"
  | "Adventure"
  | "Heritage"
  | "Wildlife"
  | "Snowfall"
  | "Hidden Gems"
  | "Relaxation"
  | "Food & Culture";

export type TravelCategory = "All" | DestinationCategory;

export type GeographicRegion =
  | "North India"
  | "West India"
  | "South India"
  | "East & Northeast India"
  | "Central India";

export type BudgetTierId = "budget" | "moderate" | "luxury";

export type DurationBucketId = "short" | "medium" | "extended";

export type VisitMonth =
  | "Jan"
  | "Feb"
  | "Mar"
  | "Apr"
  | "May"
  | "Jun"
  | "Jul"
  | "Aug"
  | "Sep"
  | "Oct"
  | "Nov"
  | "Dec";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface DailyExpenseEstimate {
  currency: "INR";
  minPerPersonPerDay: number;
  maxPerPersonPerDay: number;
  tier: BudgetTierId;
  note: string;
}

export interface Destination {
  id: string;
  name: string;
  cities: string[];
  stateOrRegion: string;
  region: GeographicRegion;
  country: string;
  coverImage: string;
  shortDescription: string;
  categories: DestinationCategory[];
  recommendedMonths: VisitMonth[];
  recommendedDuration: {
    minDays: number;
    maxDays: number;
    label: string;
  };
  estimatedDailyExpenses?: DailyExpenseEstimate;
  coordinates: Coordinates;
  majorAttractions: string[];
  travelTips: string[];
}

export interface DestinationFilters {
  searchQuery: string;
  category: TravelCategory;
  budgetTier: BudgetTierId | null;
  durationBucket: DurationBucketId | null;
  preferredMonth: VisitMonth | null;
  region: GeographicRegion | null;
}
