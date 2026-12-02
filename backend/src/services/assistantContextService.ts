import type { TravelContextProviders } from "../providers/travelContextProviders.js";
import { buildTravelContextBundle } from "../providers/travelContextProviders.js";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import type {
  AssistantConversationDTO,
  AssistantMessageDTO,
  AssistantModificationContext,
  ItineraryActivity,
  ItineraryDay,
  ItineraryRouteRecord,
} from "../types/shared.js";
import { computeFinancialDashboard } from "./financialEngine.js";
import type { WeatherService } from "./weatherService.js";

export interface AssistantPromptContext {
  itineraryVersion: number;
  tripTitle: string;
  origin: string;
  destinations: string[];
  mandatoryDestinations: string[];
  journeyType: string;
  totalDays: number;
  maxTripDaysAllowed: number;
  datesSummary: string;
  transportSummary: string;
  accommodationPreference: string;
  travellersSummary: string;
  entryContext: AssistantModificationContext;
  focusedDay: ItineraryDay | null;
  focusedActivity: ItineraryActivity | null;
  adjacentDays: {
    dayNumber: number;
    title: string;
    primaryDestination: string;
    activityCount: number;
  }[];
  allDaysCompact: {
    dayNumber: number;
    title: string;
    primaryDestination: string;
    activities: {
      id: string;
      name: string;
      location: string;
      category: string;
      schedule?: ItineraryActivity["schedule"];
      isMandatory: boolean;
      status: string;
      costAmount: number | null;
      costScope: string;
    }[];
  }[];
  completedActivityIds: string[];
  budgetSummary: {
    currency: string;
    totalAllocatedBudgetMinor: number;
    actualTotalMinor: number;
    remainingBudgetMinor: number;
    estimatedTotalGroupMinor: number | null;
    utilizationPercent: number;
    categoryTotals: {
      categoryId: string;
      name: string;
      allocatedMinor: number;
      actualMinor: number;
    }[];
  };
  routeSummary: {
    hasRoute: boolean;
    totalDistanceMeters: number | null;
    totalDurationSeconds: number | null;
    verificationStatus: string;
    feasible: boolean;
    issueSummaries: string[];
  };
  verifiedDestinationFacts: {
    name: string;
    region: string;
    recommendedMonths: string[];
    majorAttractions: string[];
    travelTips: string[];
  }[];
  weatherSummary?: {
    hasData: boolean;
    horizonNote: string;
    days: {
      dayNumber: number;
      horizonKind: string;
      conditionLabel: string;
      tempMinC: number | null;
      tempMaxC: number | null;
      precipProbPct: number | null;
      snowfallCm: number | null;
      overallImpactLevel: string;
      impactSummary: string;
    }[];
  };
  unavailableProviders: string[];
  recentTurns: { role: "user" | "assistant"; text: string }[];
  conversationDigest: string;
}

export class AssistantContextService {
  private readonly repository: PlannerRepository;
  private readonly contextProviders: TravelContextProviders;
  private readonly maxTripDays: number;
  private readonly weatherService?: WeatherService;

  constructor(options: {
    repository: PlannerRepository;
    contextProviders: TravelContextProviders;
    maxTripDays: number;
    weatherService?: WeatherService;
  }) {
    this.repository = options.repository;
    this.contextProviders = options.contextProviders;
    this.maxTripDays = options.maxTripDays;
    this.weatherService = options.weatherService;
  }

  /**
   * Builds a strictly minimal, PII-free context snapshot tailored to the user's entry point.
   */
  async buildContext(params: {
    userId: string;
    record: StoredItineraryRecord;
    entryContext?: AssistantModificationContext;
    conversation: AssistantConversationDTO | null;
    recentMessages: AssistantMessageDTO[];
  }): Promise<AssistantPromptContext> {
    const { record, userId } = params;
    const { itinerary, tripRequest } = record;
    const entryContext: AssistantModificationContext = params.entryContext ?? {
      entrySource: "itinerary",
    };

    const [userState, financeState, routeRecord, travelBundle, weatherSnap] =
      await Promise.all([
        this.repository.getItineraryUserState(userId, record.id),
        this.repository.getOrInitTripFinanceState(userId, record),
        this.repository.getItineraryRoute(userId, record.id),
        buildTravelContextBundle(tripRequest, this.contextProviders),
        this.weatherService
          ? this.weatherService
              .getOrRefreshTripWeather({ userId, record })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

    const { dashboard } = computeFinancialDashboard({
      budget: financeState.budget,
      itinerary: record.originalItinerary ?? itinerary,
      categories: financeState.categories,
      participants: financeState.participants,
      expenses: financeState.expenses,
    });

    const selectedDayNum = entryContext.selectedDayNumber ?? null;
    const focusedDay =
      selectedDayNum !== null
        ? itinerary.days.find((d) => d.dayNumber === selectedDayNum) ?? null
        : itinerary.days[0] ?? null;

    let focusedActivity: ItineraryActivity | null = null;
    if (entryContext.selectedActivityId) {
      for (const day of itinerary.days) {
        const hit = day.activities.find(
          (a) => a.id === entryContext.selectedActivityId
        );
        if (hit) {
          focusedActivity = hit;
          break;
        }
      }
    }

    const adjacentDays = focusedDay
      ? itinerary.days
          .filter((d) => Math.abs(d.dayNumber - focusedDay.dayNumber) === 1)
          .map((d) => ({
            dayNumber: d.dayNumber,
            title: d.title,
            primaryDestination: d.primaryDestination,
            activityCount: d.activities.length,
          }))
      : [];

    const completedActivityIds = Object.entries(userState.activityProgress)
      .filter(([, status]) => status === "completed")
      .map(([id]) => id);

    const allDaysCompact = itinerary.days.map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      primaryDestination: d.primaryDestination,
      activities: d.activities.map((a) => ({
        id: a.id,
        name: a.name,
        location: a.location,
        category: a.category,
        schedule: a.schedule,
        isMandatory: a.isMandatory,
        status: userState.activityProgress[a.id] ?? "pending",
        costAmount: a.estimatedCost?.amount ?? null,
        costScope: a.estimatedCost?.scope ?? "unknown",
      })),
    }));

    const mandatoryDestinations = tripRequest.destinations
      .filter((d) => d.isMandatory)
      .map((d) => d.name);

    const recentTurns = params.recentMessages
      .slice(-6)
      .map((m) => ({
        role: m.role,
        text: m.content.slice(0, 320),
      }));

    const datesSummary =
      tripRequest.dates.dateMode === "fixed" && tripRequest.dates.startDate
        ? `${tripRequest.dates.startDate} to ${tripRequest.dates.endDate} (${itinerary.totalDurationDays} days)`
        : `${itinerary.totalDurationDays} flexible days (${
            tripRequest.dates.preferredMonth || "Any season"
          })`;

    return {
      itineraryVersion: record.itineraryVersion ?? 1,
      tripTitle: userState.customTitle || itinerary.title,
      origin: tripRequest.origin.name,
      destinations: itinerary.destinationSequence,
      mandatoryDestinations,
      journeyType: tripRequest.journeyType,
      totalDays: itinerary.totalDurationDays,
      maxTripDaysAllowed: this.maxTripDays,
      datesSummary,
      transportSummary: `${tripRequest.transport.mode} (local: ${tripRequest.transport.localTransport})`,
      accommodationPreference: tripRequest.budget.accommodationPreference,
      travellersSummary: `${tripRequest.travellers.totalTravellers} travellers (${tripRequest.travellers.type})`,
      entryContext,
      focusedDay,
      focusedActivity,
      adjacentDays,
      allDaysCompact,
      completedActivityIds,
      budgetSummary: {
        currency: dashboard.currency,
        totalAllocatedBudgetMinor: dashboard.totalAllocatedBudgetMinor,
        actualTotalMinor: dashboard.actualTotalMinor,
        remainingBudgetMinor: dashboard.remainingBudgetMinor,
        estimatedTotalGroupMinor: dashboard.originalAiEstimatedGroupMinor,
        utilizationPercent: dashboard.utilizationPercent,
        categoryTotals: dashboard.categoryComparisons.map((c) => ({
          categoryId: c.categoryId,
          name: c.name,
          allocatedMinor: c.allocatedMinor,
          actualMinor: c.actualMinor,
        })),
      },
      routeSummary: summarizeRoute(routeRecord),
      verifiedDestinationFacts: travelBundle.curatedDestinations.map((d) => ({
        name: d.name,
        region: d.stateOrRegion,
        recommendedMonths: d.recommendedMonths,
        majorAttractions: d.majorAttractions.slice(0, 5),
        travelTips: d.travelTips.slice(0, 4),
      })),
      ...(weatherSnap
        ? {
            weatherSummary: {
              hasData: true,
              horizonNote: weatherSnap.horizonCoverageSummary.note,
              days: weatherSnap.days.map((d) => {
                const o = d.locations[0]?.observation;
                const h = d.locations[0]?.historicalGuidance;
                return {
                  dayNumber: d.dayNumber,
                  horizonKind: d.horizonKind,
                  conditionLabel: o?.conditionLabel || (h ? "Historical climate guidance" : "Unavailable"),
                  tempMinC: o?.tempMinC ?? h?.meanTempMinC ?? null,
                  tempMaxC: o?.tempMaxC ?? h?.meanTempMaxC ?? null,
                  precipProbPct: o?.precipitationProbabilityPct ?? null,
                  snowfallCm: o?.snowfallCm ?? h?.avgSnowfallCm ?? null,
                  overallImpactLevel: d.overallImpactLevel,
                  impactSummary: d.impactSummary,
                };
              }),
            },
          }
        : {}),
      unavailableProviders: travelBundle.unavailableProviders,
      recentTurns,
      conversationDigest: params.conversation?.summaryDigest ?? "",
    };
  }

  /**
   * Produces concise, context-aware suggested instructions (max 4).
   */
  getSuggestedInstructions(params: {
    entryContext?: AssistantModificationContext;
    itineraryVersion: number;
    utilizationPercent?: number;
    hasRouteIssues?: boolean;
    hasWeatherDisruption?: boolean;
  }): string[] {
    const ctx = params.entryContext ?? { entrySource: "itinerary" };
    switch (ctx.entrySource) {
      case "activity":
        return [
          ctx.selectedActivityName
            ? `Replace ${ctx.selectedActivityName} with a relaxing option`
            : "Replace this activity",
          "Shift this activity to a better time",
          "Replace with an indoor backup if it rains",
          "Estimate tips for this stop",
        ];
      case "day":
        return [
          ctx.selectedDayNumber
            ? `Swap outdoor spots on Day ${ctx.selectedDayNumber} for indoor alternatives`
            : "Replace outdoor activities with indoor alternatives",
          ctx.selectedDayNumber
            ? `Adjust Day ${ctx.selectedDayNumber} timings for weather`
            : "Adjust travel timings for better weather",
          "What weather gear should I pack for today?",
          "Find nearby attractions",
        ];
      case "budget":
        return [
          "Reduce my trip expenses",
          "Switch accommodation to budget tier",
          "Replace costly activities with free options",
          params.utilizationPercent && params.utilizationPercent >= 80
            ? "How can I avoid exceeding my budget?"
            : "Optimize daily food and local travel costs",
        ];
      case "route":
        return [
          "Optimize my route",
          params.hasRouteIssues
            ? "Fix long driving legs in this itinerary"
            : "Suggest scenic stops along the route",
          "Switch to train or cab travel",
          "Extend my trip by 1 day",
        ];
      default:
        return [
          "Reduce my trip expenses",
          "Make this trip more relaxing",
          "Extend my trip by 1 day",
          "What are key packing & safety tips?",
        ];
    }
  }
}

function summarizeRoute(routeRecord: ItineraryRouteRecord | null) {
  if (!routeRecord) {
    return {
      hasRoute: false,
      totalDistanceMeters: null,
      totalDurationSeconds: null,
      verificationStatus: "unverified",
      feasible: true,
      issueSummaries: [],
    };
  }

  return {
    hasRoute: true,
    totalDistanceMeters: routeRecord.totalDistanceMeters,
    totalDurationSeconds: routeRecord.totalDrivingSeconds,
    verificationStatus: routeRecord.verificationStatus,
    feasible: routeRecord.feasibility.feasible,
    issueSummaries: routeRecord.feasibility.issues
      .slice(0, 4)
      .map((i) => i.message),
  };
}
