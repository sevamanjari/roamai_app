import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import {
  calculateParticipantBalances,
  calculateSettlementSuggestions,
  computeAndValidateShares,
  computeRoadTripCosts,
  toMinorUnits,
} from "../src/services/financialEngine.js";
import type {
  ExpenseSettlementDTO,
  TripExpenseDTO,
  TripFinanceSnapshotDTO,
  TripParticipantDTO,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

async function setupFinanceFixture(options?: {
  withUnknownCosts?: boolean;
  requestedGroupBudget?: number;
}) {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
  });

  const sampleReq = makeSampleRequest({
    budget: {
      currency: "INR",
      scope: "total-trip",
      amount: options?.requestedGroupBudget ?? 30000,
      isFlexible: false,
      includesTransport: true,
      includesAccommodation: true,
      accommodationPreference: "comfort",
      totalGroupBudget: options?.requestedGroupBudget ?? 30000,
    },
  });

  const rawItinerary = makeValidRawItinerary(sampleReq);
  if (options?.withUnknownCosts) {
    // Strip cost estimates from day activities/stays so AI budget becomes partially unknown
    for (const day of rawItinerary.days) {
      for (const act of day.activities) {
        (act.estimatedCost as { amount: number | null }).amount = null;
      }
    }
  }

  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: rawItinerary as T,
        usage: {
          inputTokens: 120,
          outputTokens: 240,
          latencyMs: 25,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker } = createApp({
    repository,
    aiProvider: mockAI,
    env,
    autoProcessJobs: false,
  });

  const ownerTokenRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "owner@roamai.com" },
    }
  );
  const intruderTokenRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "intruder@roamai.com" },
    }
  );

  const ownerToken = ownerTokenRes.json.data.token;
  const intruderToken = intruderTokenRes.json.data.token;

  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: sampleReq,
  });
  await worker.processNextJob();

  const listRes = await invokeExpressApp<{ data: { id: string }[] }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token: ownerToken,
  });
  const itineraryId = listRes.json.data[0].id;

  return {
    app,
    repository,
    itineraryId,
    ownerToken,
    intruderToken,
  };
}

test("Financial engine: deterministic share calculation across equal, exact, percentage, and personal modes", () => {
  const validIds = new Set(["p1", "p2", "p3"]);

  // 1. Equal split with remainder distribution (1000 minor / 3 = 334, 333, 333)
  const equalShares = computeAndValidateShares({
    amountMinor: 1000,
    splitMethod: "equal",
    participantIds: ["p1", "p2", "p3"],
    validParticipantIds: validIds,
  });
  assert.deepEqual(
    equalShares.map((s) => s.amountMinor),
    [334, 333, 333]
  );
  assert.equal(
    equalShares.reduce((sum, s) => sum + s.amountMinor, 0),
    1000
  );

  // 2. Partial participant equal split (only p1 & p3)
  const partialEqual = computeAndValidateShares({
    amountMinor: 501,
    splitMethod: "equal",
    participantIds: ["p1", "p3"],
    validParticipantIds: validIds,
  });
  assert.deepEqual(
    partialEqual.map((s) => ({ id: s.participantId, amt: s.amountMinor })),
    [
      { id: "p1", amt: 251 },
      { id: "p3", amt: 250 },
    ]
  );

  // 3. Exact split matches strictly and rejects mismatch
  const exactShares = computeAndValidateShares({
    amountMinor: 1500,
    splitMethod: "exact",
    exactShares: [
      { participantId: "p1", amountMinor: 1000 },
      { participantId: "p2", amountMinor: 500 },
    ],
    validParticipantIds: validIds,
  });
  assert.equal(exactShares.length, 2);
  assert.throws(() =>
    computeAndValidateShares({
      amountMinor: 1500,
      splitMethod: "exact",
      exactShares: [
        { participantId: "p1", amountMinor: 900 },
        { participantId: "p2", amountMinor: 500 },
      ],
      validParticipantIds: validIds,
    })
  );

  // 4. Percentage split largest-remainder rounding
  const pctShares = computeAndValidateShares({
    amountMinor: 101,
    splitMethod: "percentage",
    percentageShares: [
      { participantId: "p1", percentage: 33.33 },
      { participantId: "p2", percentage: 33.33 },
      { participantId: "p3", percentage: 33.34 },
    ],
    validParticipantIds: validIds,
  });
  assert.equal(
    pctShares.reduce((sum, s) => sum + s.amountMinor, 0),
    101
  );

  // Reject invalid percentage sum != 100
  assert.throws(() =>
    computeAndValidateShares({
      amountMinor: 1000,
      splitMethod: "percentage",
      percentageShares: [
        { participantId: "p1", percentage: 50 },
        { participantId: "p2", percentage: 40 },
      ],
      validParticipantIds: validIds,
    })
  );

  // 5. Personal expense paid for one specific beneficiary (payer can differ from beneficiary)
  const personalShares = computeAndValidateShares({
    amountMinor: 800,
    splitMethod: "personal",
    participantIds: ["p2"],
    validParticipantIds: validIds,
  });
  assert.deepEqual(personalShares, [{ participantId: "p2", amountMinor: 800 }]);

  // Reject multiple beneficiaries on personal expense
  assert.throws(() =>
    computeAndValidateShares({
      amountMinor: 800,
      splitMethod: "personal",
      participantIds: ["p1", "p2"],
      validParticipantIds: validIds,
    })
  );
});

test("Financial engine: road-trip fuel, EV, and multi-vehicle cost arithmetic", () => {
  const petrolCar = computeRoadTripCosts({
    distanceKm: 560,
    distanceSource: "provider",
    mileageKmPerUnit: 14,
    fuelPriceMinor: 10200, // 102 INR
    fuelPriceSource: "estimated",
    vehicleCount: 2,
    isElectric: false,
    evEfficiencyKmPerKwh: null,
    tollEstimateMinor: 150000,
    tollSource: "manual",
    parkingEstimateMinor: 50000,
    parkingSource: "manual",
  });

  // (560 / 14) * 2 = 80 litres * 10200 minor = 816000 minor
  assert.equal(petrolCar.estimatedFuelUnits, 80);
  assert.equal(petrolCar.estimatedFuelCostMinor, 816000);

  const evCar = computeRoadTripCosts({
    distanceKm: 325,
    distanceSource: "manual",
    mileageKmPerUnit: null,
    fuelPriceMinor: 1500, // 15 INR/kWh
    fuelPriceSource: "manual",
    vehicleCount: 1,
    isElectric: true,
    evEfficiencyKmPerKwh: 6.5,
    tollEstimateMinor: null,
    tollSource: "unavailable",
    parkingEstimateMinor: null,
    parkingSource: "unavailable",
  });
  // 325 / 6.5 = 50 kWh * 1500 = 75000 minor
  assert.equal(evCar.estimatedFuelUnits, 50);
  assert.equal(evCar.estimatedFuelCostMinor, 75000);
});

test("Financial engine: zero-sum group balances and minimized settlements (exact match + greedy)", () => {
  const participants: TripParticipantDTO[] = [
    { participantId: "p1", name: "Alice", isOwner: true, createdAt: "", updatedAt: "" },
    { participantId: "p2", name: "Bob", isOwner: false, createdAt: "", updatedAt: "" },
    { participantId: "p3", name: "Carol", isOwner: false, createdAt: "", updatedAt: "" },
    { participantId: "p4", name: "Dave", isOwner: false, createdAt: "", updatedAt: "" },
  ];

  // p1 pays 1000 split p1/p2 (p2 owes 500)
  // p3 pays 1000 split p3/p4 (p4 owes 500)
  // Exact match should produce 2 direct transfers instead of mixing pairs unnecessarily
  const expenses: TripExpenseDTO[] = [
    {
      expenseId: "e1",
      itineraryId: "it1",
      currency: "INR",
      amountMinor: 1000,
      categoryId: "food",
      description: "Dinner 1",
      expenseDate: "2026-12-10",
      dayNumber: 1,
      paidByParticipantId: "p1",
      paymentMethod: "upi",
      splitMethod: "equal",
      shares: [
        { participantId: "p1", amountMinor: 500 },
        { participantId: "p2", amountMinor: 500 },
      ],
      version: 1,
      createdAt: "",
      updatedAt: "",
    },
    {
      expenseId: "e2",
      itineraryId: "it1",
      currency: "INR",
      amountMinor: 1000,
      categoryId: "food",
      description: "Dinner 2",
      expenseDate: "2026-12-10",
      dayNumber: 1,
      paidByParticipantId: "p3",
      paymentMethod: "cash",
      splitMethod: "equal",
      shares: [
        { participantId: "p3", amountMinor: 500 },
        { participantId: "p4", amountMinor: 500 },
      ],
      version: 1,
      createdAt: "",
      updatedAt: "",
    },
  ];

  const balancesBefore = calculateParticipantBalances(participants, expenses, []);
  const netSum = balancesBefore.reduce((sum, b) => sum + b.netBalanceMinor, 0);
  assert.equal(netSum, 0);

  const suggestions = calculateSettlementSuggestions(balancesBefore);
  assert.equal(suggestions.length, 2);
  assert.equal(
    suggestions.reduce((sum, s) => sum + s.amountMinor, 0),
    1000
  );

  // Partial settlement from p2 -> p1 (300 of 500)
  const settlements: ExpenseSettlementDTO[] = [
    {
      settlementId: "s1",
      itineraryId: "it1",
      currency: "INR",
      fromParticipantId: "p2",
      toParticipantId: "p1",
      amountMinor: 300,
      settlementDate: "2026-12-11",
      createdAt: "",
    },
  ];
  const balancesAfterPartial = calculateParticipantBalances(
    participants,
    expenses,
    settlements
  );
  assert.equal(
    balancesAfterPartial.reduce((sum, b) => sum + b.netBalanceMinor, 0),
    0
  );
  const p2After = balancesAfterPartial.find((b) => b.participantId === "p2");
  const p1After = balancesAfterPartial.find((b) => b.participantId === "p1");
  assert.equal(p2After?.netBalanceMinor, -200);
  assert.equal(p1After?.netBalanceMinor, 200);
});

test("Budget API: initialization preserves original AI estimate & unknown costs as null", async () => {
  const { app, itineraryId, ownerToken } = await setupFinanceFixture({
    withUnknownCosts: true,
    requestedGroupBudget: 30000,
  });

  const res = await invokeExpressApp<{
    success: boolean;
    data: TripFinanceSnapshotDTO;
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/finance`,
    token: ownerToken,
  });

  assert.equal(res.status, 200);
  const snap = res.json.data;
  assert.equal(snap.budget.currency, "INR");
  assert.equal(snap.budget.minorUnitScale, 100);
  assert.equal(snap.budget.totalBudgetMinor, 3000000);
  assert.equal(snap.dashboard.originalAiHasUnknownCosts, true);
  assert.equal(snap.dashboard.originalAiEstimatedGroupMinor, null);
  assert.ok(snap.dashboard.forecastIncompleteReason);
  assert.ok(
    snap.categories.some((c) => c.categoryId === "fuel") &&
      snap.categories.some((c) => c.categoryId === "tolls_parking")
  );
});

test("Budget API: customization, over-allocation warning, custom category, optimistic concurrency & reset to AI estimate", async () => {
  const { app, itineraryId, ownerToken } = await setupFinanceFixture({
    requestedGroupBudget: 30000,
  });

  const initRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/finance`,
      token: ownerToken,
    }
  );
  const v1 = initRes.json.data.budget.version;
  const originalAiTotal =
    initRes.json.data.dashboard.originalAiEstimatedGroupMinor;

  // Create custom category
  const catRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/budget/categories`,
    token: ownerToken,
    body: {
      name: "Ski Gear Rental",
      iconKey: "compass",
      includedInBudget: true,
    },
  });
  assert.equal(catRes.status, 201);
  const customCat = catRes.json.data.categories.find(
    (c) => c.name === "Ski Gear Rental"
  );
  assert.ok(customCat);

  // Duplicate custom category -> 409
  const dupCatRes = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/budget/categories`,
    token: ownerToken,
    body: { name: "ski gear rental" },
  });
  assert.equal(dupCatRes.status, 409);

  // Update budget with over-allocated categories + verify expectedVersion optimistic locking
  const freshSnap = catRes.json.data;
  const currentVersion = freshSnap.budget.version;

  const updateRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget`,
      token: ownerToken,
      body: {
        expectedVersion: currentVersion,
        totalBudgetMinor: toMinorUnits(20000),
        emergencyReserveMinor: toMinorUnits(3000),
        categoryAllocations: freshSnap.budget.categoryAllocations.map((a) =>
          a.categoryId === "food"
            ? { categoryId: a.categoryId, allocatedMinor: toMinorUnits(22000) }
            : a
        ),
        roadTripAssumptions: {
          distanceKm: 600,
          mileageKmPerUnit: 15,
          fuelPriceMinor: 10500,
          vehicleCount: 1,
          tollEstimateMinor: 120000,
          parkingEstimateMinor: 40000,
        },
      },
    }
  );
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.json.data.dashboard.allocationExceedsTotalBudget, true);
  assert.equal(updateRes.json.data.dashboard.emergencyReserveMinor, 300000);
  assert.equal(
    updateRes.json.data.budget.roadTripAssumptions.estimatedFuelUnits,
    40
  );
  assert.equal(
    updateRes.json.data.budget.roadTripAssumptions.estimatedFuelCostMinor,
    420000
  );
  // Original AI baseline remains unchanged
  assert.equal(
    updateRes.json.data.dashboard.originalAiEstimatedGroupMinor,
    originalAiTotal
  );

  // Using the outdated currentVersion now MUST return 409 BUDGET_VERSION_CONFLICT
  const conflictRes = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget`,
      token: ownerToken,
      body: {
        expectedVersion: currentVersion,
        totalBudgetMinor: toMinorUnits(50000),
      },
    }
  );
  assert.equal(conflictRes.status, 409);
  assert.equal(conflictRes.json.error.code, "BUDGET_VERSION_CONFLICT");

  // Reset to AI estimate
  const resetRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget`,
      token: ownerToken,
      body: {
        resetToAiEstimate: true,
      },
    }
  );
  assert.equal(resetRes.status, 200);
  assert.equal(
    resetRes.json.data.budget.totalBudgetMinor,
    toMinorUnits(30000)
  );
});

test("Budget API: expenses, duplicate idempotency, currency enforcement, participant deletion guard, threshold alerts & settlements", async () => {
  const { app, itineraryId, ownerToken, intruderToken } =
    await setupFinanceFixture({
      requestedGroupBudget: 10000, // 10,000 INR = 1,000,000 minor for easy threshold testing
    });

  // Unauthorized cross-user access must fail (403)
  const forbiddenRes = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/finance`,
    token: intruderToken,
  });
  assert.equal(forbiddenRes.status, 403);

  // Add participants (owner + 2 named participants, plus 1 unused participant)
  const pAdd1 = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/budget/participants`,
    token: ownerToken,
    body: { action: "add", name: "Rohan" },
  });
  assert.equal(pAdd1.status, 200);

  const pAdd2 = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/budget/participants`,
    token: ownerToken,
    body: { action: "add", name: "Meera" },
  });
  assert.equal(pAdd2.status, 200);

  const pAddTemp = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget/participants`,
      token: ownerToken,
      body: { action: "add", name: "Temp Guest" },
    }
  );
  const participants = pAddTemp.json.data.participants;
  const ownerP = participants.find((p) => p.isOwner)!;
  const rohan = participants.find((p) => p.name === "Rohan")!;
  const meera = participants.find((p) => p.name === "Meera")!;
  const tempGuest = participants.find((p) => p.name === "Temp Guest")!;

  // Rename tempGuest then remove unused tempGuest cleanly
  const renameRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget/participants`,
      token: ownerToken,
      body: {
        action: "rename",
        participantId: tempGuest.participantId,
        name: "Unused Guest",
      },
    }
  );
  assert.equal(renameRes.status, 200);
  assert.ok(
    renameRes.json.data.participants.some((p) => p.name === "Unused Guest")
  );

  const delUnusedRes = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget/participants`,
      token: ownerToken,
      body: { action: "remove", participantId: tempGuest.participantId },
    }
  );
  assert.equal(delUnusedRes.status, 200);

  // Cannot remove trip organizer
  const delOwnerRes = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${itineraryId}/budget/participants`,
      token: ownerToken,
      body: { action: "remove", participantId: ownerP.participantId },
    }
  );
  assert.equal(delOwnerRes.status, 400);
  assert.equal(delOwnerRes.json.error.code, "CANNOT_REMOVE_OWNER");

  // Reject wrong currency on expense creation
  const badCurrRes = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "POST",
      path: `/api/itineraries/${itineraryId}/expenses`,
      token: ownerToken,
      body: {
        currency: "USD",
        amountMinor: 1000,
        categoryId: "food",
        description: "Coffee",
        expenseDate: "2026-12-10",
        dayNumber: 1,
        paidByParticipantId: ownerP.participantId,
        splitMethod: "equal",
        participantIds: [ownerP.participantId],
      },
    }
  );
  assert.equal(badCurrRes.status, 400);
  assert.equal(badCurrRes.json.error.code, "CURRENCY_MISMATCH");

  // Create 55% expense (5,500 INR = 550,000 minor) with Idempotency-Key -> triggers 50% threshold (isNew = true)
  const expPayload = {
    amountMinor: toMinorUnits(5500),
    categoryId: "accommodation",
    description: "Mountain Cottages",
    expenseDate: "2026-12-10",
    dayNumber: 1,
    paidByParticipantId: ownerP.participantId,
    paymentMethod: "card",
    splitMethod: "equal",
    participantIds: [
      ownerP.participantId,
      rohan.participantId,
      meera.participantId,
    ],
    idempotencyKey: "exp-key-cottage-1",
  };
  const expRes1 = await invokeExpressApp<{
    duplicate: boolean;
    data: { expense: TripExpenseDTO; finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: expPayload,
  });
  assert.equal(expRes1.status, 201);
  assert.equal(expRes1.json.duplicate, false);
  const exp50Alert = expRes1.json.data.finance.dashboard.alerts.find(
    (a) => a.scope === "trip" && a.thresholdPercent === 50
  );
  assert.equal(exp50Alert?.isNew, true);

  // Duplicate retry with same idempotencyKey -> returns existing (status 200, duplicate: true)
  const expDupRes = await invokeExpressApp<{
    duplicate: boolean;
    data: { finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: expPayload,
  });
  assert.equal(expDupRes.status, 200);
  assert.equal(expDupRes.json.duplicate, true);
  assert.equal(expDupRes.json.data.finance.expenses.length, 1);

  // Create second expense (2,500 INR -> 80% total) & third (3,000 INR -> 110% total -> >100%)
  // Use personal expense paid by Rohan for Meera (payer !== beneficiary)
  const exp2Res = await invokeExpressApp<{
    data: { expense: TripExpenseDTO; finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: {
      amountMinor: toMinorUnits(2500),
      categoryId: "food",
      description: "Meera Ski Pass",
      expenseDate: "2026-12-11",
      dayNumber: 2,
      paidByParticipantId: rohan.participantId,
      paymentMethod: "upi",
      splitMethod: "personal",
      participantIds: [meera.participantId],
    },
  });
  assert.equal(exp2Res.status, 201);
  assert.equal(exp2Res.json.data.finance.dashboard.utilizationPercent, 80);
  const exp80Alert = exp2Res.json.data.finance.dashboard.alerts.find(
    (a) => a.scope === "trip" && a.thresholdPercent === 80
  );
  assert.equal(exp80Alert?.isNew, true);

  // Subsequent GET must NOT repeat threshold 80 as isNew
  const refetchAfter80 = await invokeExpressApp<{
    data: TripFinanceSnapshotDTO;
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/finance`,
    token: ownerToken,
  });
  const repeat80 = refetchAfter80.json.data.dashboard.alerts.find(
    (a) => a.scope === "trip" && a.thresholdPercent === 80
  );
  assert.equal(repeat80?.isNew, false);

  // Push spending above 100% -> 101% alert fires once
  const exp3Res = await invokeExpressApp<{
    data: { expense: TripExpenseDTO; finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: {
      amountMinor: toMinorUnits(3000),
      categoryId: "fuel",
      description: "Highway Fuel Refill",
      expenseDate: "2026-12-12",
      dayNumber: 3,
      paidByParticipantId: ownerP.participantId,
      paymentMethod: "cash",
      splitMethod: "equal",
      participantIds: [ownerP.participantId, rohan.participantId],
    },
  });
  assert.equal(exp3Res.status, 201);
  assert.equal(exp3Res.json.data.finance.dashboard.utilizationPercent, 110);
  assert.equal(exp3Res.json.data.finance.dashboard.remainingBudgetMinor, -100000);
  assert.ok(
    exp3Res.json.data.finance.dashboard.alerts.some(
      (a) => a.scope === "trip" && a.thresholdPercent === 101 && a.isNew
    )
  );

  // Concurrent expense update check
  const expToEdit = exp2Res.json.data.expense;
  const patchExpOk = await invokeExpressApp<{
    data: { expense: TripExpenseDTO };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/expenses/${expToEdit.expenseId}`,
    token: ownerToken,
    body: {
      expectedVersion: expToEdit.version,
      amountMinor: toMinorUnits(2500),
      categoryId: "food",
      description: "Meera Full Ski Pass",
      expenseDate: "2026-12-11",
      dayNumber: 2,
      paidByParticipantId: rohan.participantId,
      paymentMethod: "upi",
      splitMethod: "personal",
      participantIds: [meera.participantId],
    },
  });
  assert.equal(patchExpOk.status, 200);
  assert.equal(patchExpOk.json.data.expense.version, expToEdit.version + 1);

  const patchExpConflict = await invokeExpressApp<{
    error: { code: string };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/expenses/${expToEdit.expenseId}`,
    token: ownerToken,
    body: {
      expectedVersion: expToEdit.version, // stale
      amountMinor: toMinorUnits(2600),
      categoryId: "food",
      description: "Conflict",
      expenseDate: "2026-12-11",
      dayNumber: 2,
      paidByParticipantId: rohan.participantId,
      paymentMethod: "upi",
      splitMethod: "personal",
      participantIds: [meera.participantId],
    },
  });
  assert.equal(patchExpConflict.status, 409);
  assert.equal(patchExpConflict.json.error.code, "EXPENSE_VERSION_CONFLICT");

  // Cannot delete Rohan now because he is part of expenses (409 PARTICIPANT_HAS_RECORDS)
  const delUsedRes = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/budget/participants`,
    token: ownerToken,
    body: { action: "remove", participantId: rohan.participantId },
  });
  assert.equal(delUsedRes.status, 409);
  assert.equal(delUsedRes.json.error.code, "PARTICIPANT_HAS_RECORDS");

  // Projected total avoids double-counting: actualTotalMinor is 11000 INR = 1,100,000 minor
  const totalBeforeSettlement =
    exp3Res.json.data.finance.dashboard.actualTotalMinor;
  assert.equal(totalBeforeSettlement, toMinorUnits(11000));

  // Record a settlement following the top suggestion and verify actualTotalMinor does NOT increase
  const topSuggestion = exp3Res.json.data.finance.settlementSuggestions[0];
  assert.ok(topSuggestion);
  const settleRes = await invokeExpressApp<{
    duplicate: boolean;
    data: { finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/settlements`,
    token: ownerToken,
    body: {
      fromParticipantId: topSuggestion.fromParticipantId,
      toParticipantId: topSuggestion.toParticipantId,
      amountMinor: topSuggestion.amountMinor,
      settlementDate: "2026-12-12",
      idempotencyKey: "settle-key-1",
    },
  });
  assert.equal(settleRes.status, 201);
  assert.equal(settleRes.json.duplicate, false);
  assert.equal(
    settleRes.json.data.finance.dashboard.actualTotalMinor,
    totalBeforeSettlement
  );

  // Duplicate settlement protection
  const settleDup = await invokeExpressApp<{ duplicate: boolean }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/settlements`,
    token: ownerToken,
    body: {
      fromParticipantId: topSuggestion.fromParticipantId,
      toParticipantId: topSuggestion.toParticipantId,
      amountMinor: topSuggestion.amountMinor,
      settlementDate: "2026-12-12",
      idempotencyKey: "settle-key-1",
    },
  });
  assert.equal(settleDup.status, 200);
  assert.equal(settleDup.json.duplicate, true);

  // Disable alerts cleanly
  const disableAlertsRes = await invokeExpressApp<{
    data: TripFinanceSnapshotDTO;
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/budget`,
    token: ownerToken,
    body: {
      alertsConfig: { enabled: false },
    },
  });
  assert.equal(disableAlertsRes.status, 200);
  assert.equal(disableAlertsRes.json.data.dashboard.alerts.length, 0);

  // Delete an expense updates dashboard total properly
  const delExpRes = await invokeExpressApp<{
    data: { deleted: boolean; finance: TripFinanceSnapshotDTO };
  }>(app, {
    method: "DELETE",
    path: `/api/itineraries/${itineraryId}/expenses/${expToEdit.expenseId}`,
    token: ownerToken,
  });
  assert.equal(delExpRes.status, 200);
  assert.equal(
    delExpRes.json.data.finance.dashboard.actualTotalMinor,
    toMinorUnits(8500)
  );

  // Deleting the itinerary returns 404 on subsequent /finance access
  const delItineraryRes = await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/itineraries/${itineraryId}`,
    token: ownerToken,
  });
  assert.equal(delItineraryRes.status, 200);

  const afterDelFinance = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/finance`,
    token: ownerToken,
  });
  assert.equal(afterDelFinance.status, 404);
});
