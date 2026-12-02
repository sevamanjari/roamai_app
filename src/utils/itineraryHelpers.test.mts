import assert from "node:assert/strict";
import test from "node:test";
import type { StoredItineraryDTO } from "../types/aiItinerary";
import type { TripPlanningRequest } from "../types/tripPlanning";
import {
  buildRouteTimelineNodes,
  categorizeTravelConsiderations,
  computeDayProgress,
  computePackingProgress,
  computeTripProgress,
  formatCurrencyAmount,
  formatItineraryDateSummary,
  getDayCalendarDate,
  getDayEstimatedTransit,
  getDayStartEndLocations,
  resolveItineraryCoverImage,
} from "./itineraryHelpers";

function makeMobileTripRequest(): TripPlanningRequest {
  return {
    requestId: "req-mobile-1",
    accountId: "user-1",
    mode: "known",
    origin: {
      id: "orig-delhi",
      name: "Delhi",
      source: "curated",
      isMandatory: true,
    },
    destinations: [
      {
        id: "dest-manali",
        name: "Manali",
        stateOrRegion: "Himachal Pradesh",
        country: "India",
        destinationId: "manali",
        source: "curated",
        isMandatory: true,
      },
    ],
    journeyType: "round-trip",
    dates: {
      dateMode: "fixed",
      startDate: "2026-06-10",
      endDate: "2026-06-11",
      flexibleDays: 2,
      preferredMonth: "Jun",
      computedDays: 2,
    },
    travellers: {
      type: "couple",
      adults: 2,
      children: 0,
      childAgeGroups: [],
      seniors: 0,
      accessibilityNeeds: "",
      totalTravellers: 2,
    },
    transport: {
      mode: "car",
      vehicleDetails: {
        vehicleType: "suv",
        fuelType: "petrol",
        maxDrivingHoursPerDay: "8",
      },
      transitDetails: {},
      localTransport: "private-car",
    },
    budget: {
      currency: "INR",
      scope: "total-trip",
      amount: 30000,
      isFlexible: false,
      includesTransport: true,
      includesAccommodation: true,
      accommodationPreference: "comfort",
      totalGroupBudget: 30000,
    },
    preferences: {
      interests: ["Mountains", "Nature"],
      pace: "balanced",
      dietaryPreferences: "",
      specialRequirements: "",
      additionalInstructions: "",
    },
    createdAt: "2026-04-01T10:00:00.000Z",
  };
}

function makeStoredRecord(): StoredItineraryDTO {
  return {
    id: "itin-sample-1",
    userId: "user-1",
    status: "completed",
    tripRequest: makeMobileTripRequest(),
    userState: {
      isSaved: true,
      customTitle: null,
      activityProgress: {
        "d1-a1": "completed",
        "d1-a2": "skipped",
      },
      activityNotes: {
        "d1-a1": "Leave early",
      },
      packingState: { "ai-0": true },
      customPackingItems: [
        {
          id: "pack-1",
          item: "Tripod",
          category: "Gear",
          essential: false,
          packed: true,
        },
        {
          id: "pack-2",
          item: "Thermos",
          category: "Personal",
          essential: false,
          packed: false,
        },
      ],
      updatedAt: "2026-04-01T10:00:00.000Z",
    },
    createdAt: "2026-04-01T10:00:00.000Z",
    updatedAt: "2026-04-01T10:00:00.000Z",
    itinerary: {
      id: "itin-sample-1",
      title: "Manali 2-Day Escape",
      summary: "Road journey to Manali.",
      totalDurationDays: 2,
      travellerCount: 2,
      destinationSequence: ["Manali"],
      days: [
        {
          dayNumber: 1,
          title: "Delhi to Manali",
          theme: "Mountain arrival",
          primaryDestination: "Manali",
          activities: [
            {
              id: "d1-a1",
              name: "Scenic Highway Drive",
              description: "Drive north to Manali",
              category: "travel",
              location: "NH3 Route",
              schedule: { period: "morning", startTime: "07:00", endTime: "12:00" },
              estimatedDurationMinutes: 300,
              estimatedCost: { amount: null, currency: "INR", scope: "unknown" },
              isMandatory: true,
              verificationStatus: "unverified_ai_estimate",
            },
            {
              id: "d1-a2",
              name: "Hadimba Temple",
              description: "Cedar forest temple visit",
              category: "spiritual",
              location: "Manali",
              schedule: { period: "evening" },
              estimatedDurationMinutes: 90,
              estimatedCost: { amount: 200, currency: "INR", scope: "group" },
              isMandatory: true,
              verificationStatus: "curated_partial",
            },
          ],
          overnightStay: {
            area: "Old Manali",
            style: "Comfort",
            estimatedCostPerNight: 3500,
          },
          estimatedDailyExpenses: {
            groupAmount: 5000,
            perPersonAmount: 2500,
            currency: "INR",
            breakdownNote: "Includes stay and dinner estimate.",
          },
        },
        {
          dayNumber: 2,
          title: "Manali Return",
          theme: "Departure",
          primaryDestination: "Manali",
          activities: [
            {
              id: "d2-a1",
              name: "Mall Road Walk",
              description: "Morning stroll before return drive",
              category: "sightseeing",
              location: "Mall Road, Manali",
              schedule: { period: "morning" },
              estimatedDurationMinutes: 60,
              estimatedCost: { amount: 0, currency: "INR", scope: "group" },
              isMandatory: false,
              verificationStatus: "unverified_ai_estimate",
            },
          ],
          estimatedDailyExpenses: {
            groupAmount: null,
            perPersonAmount: null,
            currency: "INR",
            breakdownNote: "Return meal estimate unavailable.",
          },
        },
      ],
      transportationRequirements: {
        primaryMode: "Private SUV",
        localTransport: "Private SUV",
        notes: ["Check mountain highway advisories before sunrise departure."],
        drivingHoursPerDayLimit: 8,
      },
      overnightStayRecommendations: [],
      estimatedDailyExpensesSummary: {
        currency: "INR",
        averagePerPersonPerDay: 2500,
        averageGroupPerDay: 5000,
        note: "Partial daily estimates.",
      },
      budgetBreakdown: {
        currency: "INR",
        requestedGroupBudget: 30000,
        requestedPerPersonBudget: 15000,
        estimatedTotalGroupCost: null,
        estimatedTotalPerPersonCost: null,
        hasUnknownCosts: true,
        unknownCategories: ["fuel"],
        withinBudget: null,
        shortfallAmount: null,
        practicalAlternatives: [],
        items: [],
      },
      recommendations: ["Carry warm layers"],
      alternativeActivities: [],
      travelAdvisories: ["Verify Rohtang permit status if extending route."],
      packingChecklist: [
        { item: "Jacket", category: "Clothing", essential: true },
        { item: "ID Proof", category: "Documents", essential: true },
      ],
      assumptions: ["Comfort tier stays"],
      limitations: ["Weather not verified live"],
      structuralValidation: { valid: true, checkedAt: "2026-04-01T10:00:00.000Z" },
      factualVerification: {
        status: "partial",
        unavailableProviders: ["PlacesInfoProvider", "WeatherInfoProvider"],
        note: "Unverified AI estimates present.",
      },
      schemaVersion: "itinerary-schema-v1.0.0",
      promptVersion: "itinerary-v1.0.0",
    },
  };
}

test("itineraryHelpers distinguishes completed vs skipped progress and tracks packing progress", () => {
  const record = makeStoredRecord();
  const tripProgress = computeTripProgress(record.itinerary, record.userState);
  assert.equal(tripProgress.total, 3);
  assert.equal(tripProgress.completed, 1);
  assert.equal(tripProgress.skipped, 1);
  assert.equal(tripProgress.pending, 1);
  assert.equal(tripProgress.completedPercent, 33);

  const day1Progress = computeDayProgress(
    record.itinerary.days[0],
    record.userState!.activityProgress
  );
  assert.equal(day1Progress.completed, 1);
  assert.equal(day1Progress.skipped, 1);
  assert.equal(day1Progress.completedPercent, 50);

  const packing = computePackingProgress(record.itinerary, record.userState);
  assert.equal(packing.total, 4);
  assert.equal(packing.packed, 2);
  assert.equal(packing.percent, 50);
});

test("itineraryHelpers formats dates, null costs, cover images, routes, and advisories safely", () => {
  const record = makeStoredRecord();
  assert.equal(formatCurrencyAmount(null, "INR"), "Unavailable");
  assert.equal(formatCurrencyAmount(15000, "INR"), "INR 15,000");

  assert.ok(formatItineraryDateSummary(record).includes("2 Days"));
  assert.ok(getDayCalendarDate(record, 1));

  const flexRecord: StoredItineraryDTO = {
    ...record,
    tripRequest: {
      ...record.tripRequest!,
      dates: {
        dateMode: "flexible",
        startDate: "",
        endDate: "",
        flexibleDays: 2,
        preferredMonth: "May",
        computedDays: 2,
      },
    },
  };
  assert.equal(getDayCalendarDate(flexRecord, 1), null);

  const cover = resolveItineraryCoverImage(record);
  assert.equal(cover.matchedName, "Manali");
  assert.ok(cover.imageUrl);

  const day1Locs = getDayStartEndLocations(record, 0);
  assert.equal(day1Locs.startLocation, "Delhi");
  assert.match(day1Locs.endLocation, /Old Manali/);

  const day2Locs = getDayStartEndLocations(record, 1);
  assert.equal(day2Locs.endLocation, "Delhi (Return)");

  const transit = getDayEstimatedTransit(record.itinerary.days[0]);
  assert.equal(transit.transitMinutes, 300);

  const routeNodes = buildRouteTimelineNodes(record);
  assert.equal(routeNodes[0].kind, "origin");
  assert.equal(routeNodes[routeNodes.length - 1].kind, "return");

  const considerations = categorizeTravelConsiderations(record);
  assert.equal(considerations.permits.length, 1);
  assert.ok(considerations.roadAndTransport.length >= 1);
});
