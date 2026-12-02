import assert from "node:assert/strict";
import test from "node:test";
import type {
  OfflineTripPackageDTO,
  StoredItineraryDTO,
} from "../types/aiItinerary";
import {
  DEFAULT_SHARE_SECTIONS,
  buildPdfHtmlDocument,
  buildPlainTextShareSummary,
} from "./tripShareBuilders";
import {
  applyLocalActivityState,
  applyLocalExpenseCreate,
  applyLocalExpenseDelete,
  applyLocalExpenseUpdate,
  applyLocalPackingOperation,
  computeNextBackoffMs,
  validateExpenseInputLocally,
} from "./offlineMutations";

function makeSampleRecord(): StoredItineraryDTO {
  return {
    id: "trip-1",
    userId: "owner_roamai_com",
    status: "completed",
    itineraryVersion: 2,
    tripRequest: {
      mode: "known",
      origin: { name: "Delhi", verified: true },
      destinations: [{ name: "Manali", verified: true, destinationId: "manali" }],
      journeyType: "multi-stop",
      dates: {
        dateMode: "fixed",
        startDate: "2026-06-10",
        endDate: "2026-06-12",
        flexibleDays: 3,
        computedDays: 3,
      },
      travellers: { type: "friends", adults: 3, children: 0, seniors: 0 },
      transport: { mode: "car" },
      budget: {
        currency: "INR",
        amount: 30000,
        scope: "group",
        isFlexible: true,
      },
      preferences: { pace: "balanced", interests: ["Mountains"] },
      requestId: "req-1",
      createdAt: "2026-06-01T10:00:00.000Z",
    },
    itinerary: {
      id: "trip-1",
      title: "Manali Mountain Escape",
      summary: "3-day alpine valley itinerary from Delhi.",
      totalDurationDays: 3,
      travellerCount: 3,
      destinationSequence: ["Delhi", "Manali"],
      days: [
        {
          dayNumber: 1,
          title: "Arrive in Old Manali",
          theme: "Mountain Arrival",
          primaryDestination: "Manali",
          activities: [
            {
              id: "act-1",
              name: "Hadimba Devi Temple",
              description: "Cedar forest temple walk",
              category: "culture",
              location: "Manali",
              schedule: {
                period: "afternoon",
                startTime: "15:00",
                endTime: "16:30",
              },
              estimatedDurationMinutes: 90,
              estimatedCost: {
                amount: 300,
                currency: "INR",
                scope: "group",
              },
              isMandatory: true,
              verificationStatus: "unverified_ai_estimate",
            },
          ],
          estimatedDailyExpenses: {
            groupAmount: 6500,
            perPersonAmount: 2167,
            currency: "INR",
            breakdownNote: "AI estimated stay & dining",
          },
        },
      ],
      transportationRequirements: {
        primaryMode: "Car / Road Trip",
        localTransport: "Taxi & walking",
        notes: ["Verify highway weather."],
      },
      overnightStayRecommendations: [
        {
          destination: "Manali",
          area: "Old Manali",
          tier: "moderate",
          nights: 2,
          note: "Walkable cafes",
        },
      ],
      estimatedDailyExpensesSummary: {
        currency: "INR",
        averagePerPersonPerDay: 3000,
        averageGroupPerDay: 9000,
        note: "Excludes intercity fuel variance",
      },
      budgetBreakdown: {
        currency: "INR",
        requestedGroupBudget: 30000,
        requestedPerPersonBudget: 10000,
        estimatedTotalGroupCost: 27000,
        estimatedTotalPerPersonCost: 9000,
        hasUnknownCosts: false,
        unknownCategories: [],
        withinBudget: true,
        shortfallAmount: null,
        practicalAlternatives: [],
        items: [
          {
            category: "accommodation",
            label: "Accommodation",
            groupAmount: 12000,
            perPersonAmount: 4000,
            includedInBudget: true,
            basis: "2 nights AI estimate",
          },
        ],
      },
      recommendations: ["Carry warm layers."],
      alternativeActivities: [],
      travelAdvisories: ["Check Atal Tunnel advisories."],
      packingChecklist: [
        { item: "Windproof Jacket", category: "Clothing", essential: true },
        { item: "Power Bank", category: "Tech", essential: false },
      ],
      assumptions: ["3 adults sharing cab"],
      limitations: ["Prices are AI estimates"],
      structuralValidation: { valid: true, checkedAt: "2026-06-01T10:00:00.000Z" },
      factualVerification: {
        status: "unverified",
        unavailableProviders: [],
        note: "Unverified AI estimates",
      },
      schemaVersion: "1.0.0",
      promptVersion: "1.0.0",
    },
    userState: {
      isSaved: true,
      customTitle: null,
      metadataVersion: 1,
      activityProgress: { "act-1": "pending" },
      activityNotes: { "act-1": "SECRET_PASSPORT_LOCKER_CODE <script>x</script>" },
      packingState: { "ai-0": true },
      customPackingItems: [],
      updatedAt: "2026-06-01T12:00:00.000Z",
    },
    createdAt: "2026-06-01T10:00:00.000Z",
    updatedAt: "2026-06-01T12:00:00.000Z",
  };
}

function makeSampleOfflinePackage(): OfflineTripPackageDTO {
  const record = makeSampleRecord();
  return {
    packageVersion: 1,
    itineraryId: record.id,
    accountId: "owner_roamai_com",
    itineraryVersion: 2,
    contentHash: "hash-1",
    downloadedAt: "2026-06-01T12:05:00.000Z",
    serverUpdatedAt: record.updatedAt,
    record,
    route: null,
    finance: {
      itineraryId: record.id,
      budget: {
        userId: "owner_roamai_com",
        itineraryId: record.id,
        currency: "INR",
        minorUnitScale: 100,
        totalBudgetMinor: 3000000,
        emergencyReserveMinor: 200000,
        categoryAllocations: [
          { categoryId: "food", allocatedMinor: 600000 },
        ],
        roadTripAssumptions: {
          distanceKm: 520,
          distanceSource: "provider",
          mileageKmPerUnit: 14,
          fuelPriceMinor: 10000,
          fuelPriceSource: "manual",
          vehicleCount: 1,
          isElectric: false,
          evEfficiencyKmPerKwh: null,
          estimatedFuelUnits: 37,
          estimatedFuelCostMinor: 370000,
          tollEstimateMinor: null,
          tollSource: "unavailable",
          parkingEstimateMinor: null,
          parkingSource: "unavailable",
        },
        alertsConfig: { enabled: true, thresholds: [50, 80, 100], triggeredThresholds: [] },
        version: 1,
        updatedAt: "2026-06-01T12:00:00.000Z",
      },
      categories: [
        {
          categoryId: "food",
          name: "Food",
          iconKey: "utensils",
          isSystem: true,
          includedInBudget: true,
          sortOrder: 1,
        },
      ],
      participants: [
        {
          participantId: "p1",
          name: "Shivam",
          isOwner: true,
          createdAt: "2026-06-01T10:00:00.000Z",
          updatedAt: "2026-06-01T10:00:00.000Z",
        },
        {
          participantId: "p2",
          name: "Aarav",
          isOwner: false,
          createdAt: "2026-06-01T10:00:00.000Z",
          updatedAt: "2026-06-01T10:00:00.000Z",
        },
      ],
      expenses: [],
      settlements: [],
      balances: [],
      settlementSuggestions: [],
      dashboard: {
        currency: "INR",
        minorUnitScale: 100,
        participantCount: 2,
        originalAiEstimatedGroupMinor: 2700000,
        originalAiKnownSubtotalMinor: 2700000,
        originalAiHasUnknownCosts: false,
        originalAiUnknownCategories: [],
        totalAllocatedBudgetMinor: 3000000,
        categoryAllocatedSumMinor: 600000,
        allocationExceedsTotalBudget: false,
        emergencyReserveMinor: 200000,
        actualTotalMinor: 0,
        actualPerPersonMinor: 0,
        estimatedPerPersonMinor: 1350000,
        remainingBudgetMinor: 3000000,
        utilizationPercent: 0,
        remainingPlannedCostsMinor: 2700000,
        projectedTotalMinor: 2700000,
        forecastIncompleteReason: null,
        budgetSurplusOrShortfallMinor: 300000,
        categoryComparisons: [
          {
            categoryId: "food",
            name: "Food",
            parentCategoryId: null,
            iconKey: "utensils",
            includedInBudget: true,
            aiEstimatedMinor: 600000,
            allocatedMinor: 600000,
            actualMinor: 0,
            remainingAllocatedMinor: 600000,
            utilizationPercent: 0,
            isOverspent: false,
          },
        ],
        dayComparisons: [
          {
            dayNumber: 1,
            estimatedDailyMinor: 650000,
            actualSpentMinor: 0,
            perPersonActualMinor: 0,
          },
        ],
        alerts: [],
      },
    },
    summary: {
      id: record.id,
      itineraryVersion: 2,
      title: "Manali Mountain Escape",
      destinations: ["Manali"],
      regionLabel: "North India",
      countryLabel: "India",
      startDate: "2026-06-10",
      endDate: "2026-06-12",
      preferredMonth: null,
      dateMode: "fixed",
      totalDurationDays: 3,
      travellerCount: 3,
      currency: "INR",
      estimatedGroupBudget: 27000,
      lifecycleStatus: "planned",
      isUpcoming: true,
      startsInDays: 9,
      suggestedTransition: null,
      isSaved: true,
      isArchived: false,
      dateRevalidationWarnings: [],
      activityProgress: { completed: 0, skipped: 0, total: 1 },
      ongoingSummary: null,
      completedSummary: null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  };
}

test("Default share sections exclude personal notes & actual expenses and text share omits private notes", () => {
  assert.equal(DEFAULT_SHARE_SECTIONS.includes("personalNotes"), false);
  assert.equal(DEFAULT_SHARE_SECTIONS.includes("actualExpenses"), false);

  const record = makeSampleRecord();
  const textDefault = buildPlainTextShareSummary({
    record,
    selectedSections: DEFAULT_SHARE_SECTIONS,
  });
  assert.equal(textDefault.includes("SECRET_PASSPORT_LOCKER_CODE"), false);
  assert.ok(textDefault.includes("Manali Mountain Escape"));
  assert.ok(textDefault.includes("Hadimba Devi Temple"));
});

test("PDF template builder creates quick & detailed A4 HTML offline with no remote requests and escapes scripts", () => {
  const record = makeSampleRecord();

  const quickHtml = buildPdfHtmlDocument({
    record,
    format: "quick",
    selectedSections: DEFAULT_SHARE_SECTIONS,
    isOfflineSnapshot: true,
  });
  assert.ok(quickHtml.includes("@page"));
  assert.ok(quickHtml.includes("size: A4 portrait"));
  assert.ok(quickHtml.includes("Quick Itinerary · v2"));
  assert.equal(quickHtml.includes("https://"), false);
  assert.equal(quickHtml.includes("SECRET_PASSPORT_LOCKER_CODE"), false);

  const detailedHtml = buildPdfHtmlDocument({
    record,
    format: "detailed",
    selectedSections: [...DEFAULT_SHARE_SECTIONS, "personalNotes"],
    localCoverDataUri: "data:image/jpeg;base64,AAAA",
    isOfflineSnapshot: true,
    isOutdated: true,
  });
  assert.ok(detailedHtml.includes("page-break-after: always"));
  assert.ok(detailedHtml.includes("data:image/jpeg;base64,AAAA"));
  assert.ok(detailedHtml.includes("Offline Snapshot Notice"));
  assert.equal(detailedHtml.includes("<script>x</script>"), false);
  assert.ok(detailedHtml.includes("&lt;script&gt;x&lt;/script&gt;"));
});

test("Offline mutations deterministically update expenses, activity progress, notes, packing & backoff", () => {
  const pkg = makeSampleOfflinePackage();
  const now = "2026-06-10T10:00:00.000Z";

  const badErr = validateExpenseInputLocally(
    {
      currency: "USD",
      amountMinor: 500,
      categoryId: "food",
      description: "Test",
      expenseDate: "2026-06-10",
      dayNumber: 1,
      paidByParticipantId: "p1",
      paymentMethod: "cash",
      splitMethod: "equal",
    },
    pkg.finance,
    3
  );
  assert.ok(badErr?.includes("INR"));

  const withExp = applyLocalExpenseCreate(
    pkg,
    {
      amountMinor: 120000,
      categoryId: "food",
      description: "Offline Lunch",
      expenseDate: "2026-06-10",
      dayNumber: 1,
      paidByParticipantId: "p1",
      paymentMethod: "upi",
      splitMethod: "equal",
      participantIds: ["p1", "p2"],
    },
    "op-1",
    now
  );
  assert.equal(withExp.finance.expenses.length, 1);
  assert.equal(withExp.finance.dashboard.actualTotalMinor, 120000);
  assert.equal(withExp.finance.dashboard.actualPerPersonMinor, 60000);
  assert.equal(withExp.finance.dashboard.remainingBudgetMinor, 2880000);

  const editedExp = applyLocalExpenseUpdate(
    withExp,
    "local-op-1",
    {
      amountMinor: 200000,
      categoryId: "food",
      description: "Offline Lunch Edited",
      expenseDate: "2026-06-10",
      dayNumber: 1,
      paidByParticipantId: "p1",
      paymentMethod: "cash",
      splitMethod: "equal",
      participantIds: ["p1", "p2"],
    },
    now
  );
  assert.equal(editedExp.finance.dashboard.actualTotalMinor, 200000);

  const deletedExp = applyLocalExpenseDelete(editedExp, "local-op-1");
  assert.equal(deletedExp.finance.expenses.length, 0);
  assert.equal(deletedExp.finance.dashboard.actualTotalMinor, 0);

  const withAct = applyLocalActivityState(
    deletedExp,
    "act-1",
    { status: "completed", note: "Arrived early" },
    now
  );
  assert.equal(withAct.record.userState?.activityProgress["act-1"], "completed");
  assert.equal(withAct.record.userState?.activityNotes["act-1"], "Arrived early");

  const withPack = applyLocalPackingOperation(
    withAct,
    { action: "addCustom", item: "Sunglasses", category: "Gear", essential: true },
    now
  );
  assert.equal(withPack.record.userState?.customPackingItems.length, 1);

  assert.equal(computeNextBackoffMs(0), 2000);
  assert.equal(computeNextBackoffMs(1), 4000);
  assert.equal(computeNextBackoffMs(10), 300000);
});

