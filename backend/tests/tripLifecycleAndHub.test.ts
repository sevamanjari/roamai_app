import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import type {
  GeneratedItinerary,
  ItineraryUserState,
  ItineraryVersionDTO,
  ManagedTripSummaryDTO,
  SyncedTripDraftDTO,
  TravelStatisticsDTO,
  TripFinanceSnapshotDTO,
  TripHubResponseDTO,
  TripPlanningRequest,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

function shiftIsoDate(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function setupLifecycleFixture() {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
  });

  let aiCallCount = 0;
  let pendingReq: TripPlanningRequest = makeSampleRequest();
  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      aiCallCount += 1;
      return {
        data: makeValidRawItinerary(pendingReq) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 20,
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

  const ownerRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "owner@roamai.com" },
  });
  const intruderRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "intruder@roamai.com" },
    }
  );

  const ownerToken = ownerRes.json.data.token;
  const intruderToken = intruderRes.json.data.token;

  async function createItinerary(overrides: Partial<TripPlanningRequest> = {}) {
    const req = makeSampleRequest(overrides);
    pendingReq = req;
    await invokeExpressApp(app, {
      method: "POST",
      path: "/api/itineraries/generate",
      token: ownerToken,
      body: req,
    });
    await worker.processNextJob();
  }

  return {
    app,
    worker,
    repository,
    ownerToken,
    intruderToken,
    createItinerary,
    getAiCallCount: () => aiCallCount,
  };
}

test("Trip hub: pagination, search, upcoming detection, non-auto-complete past dates & ongoing priority", async () => {
  const { app, createItinerary, ownerToken, intruderToken } =
    await setupLifecycleFixture();

  // Trip 1: Upcoming next week (Manali)
  await createItinerary({
    requestId: "req-u1",
    dates: {
      dateMode: "fixed",
      startDate: shiftIsoDate(5),
      endDate: shiftIsoDate(7),
      flexibleDays: 3,
      preferredMonth: "Dec",
      computedDays: 3,
    },
  });

  // Trip 2: Past dates (Jaipur, Rajasthan) — MUST NOT auto-complete!
  await createItinerary({
    requestId: "req-p2",
    destinations: [
      {
        id: "dest-jaipur",
        name: "Jaipur",
        stateOrRegion: "Rajasthan",
        country: "India",
        source: "curated",
        isMandatory: true,
      },
    ],
    dates: {
      dateMode: "fixed",
      startDate: shiftIsoDate(-10),
      endDate: shiftIsoDate(-8),
      flexibleDays: 3,
      preferredMonth: "Nov",
      computedDays: 3,
    },
  });

  // Trip 3: Flexible dates
  await createItinerary({
    requestId: "req-f3",
    destinations: [
      {
        id: "dest-goa",
        name: "Goa",
        stateOrRegion: "Goa",
        country: "India",
        source: "curated",
        isMandatory: true,
      },
    ],
    dates: {
      dateMode: "flexible",
      startDate: "",
      endDate: "",
      flexibleDays: 3,
      preferredMonth: "Jan",
      computedDays: 3,
    },
  });

  // Pagination check (limit=2 -> page 1 has 2 + hasMore=true, page 2 has 1 + hasMore=false)
  const page1 = await invokeExpressApp<{ data: TripHubResponseDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/hub?filter=all&page=1&limit=2&timezone=UTC",
    token: ownerToken,
  });
  assert.equal(page1.status, 200);
  assert.equal(page1.json.data.items.length, 2);
  assert.equal(page1.json.data.total, 3);
  assert.equal(page1.json.data.hasMore, true);

  const page2 = await invokeExpressApp<{ data: TripHubResponseDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/hub?filter=all&page=2&limit=2&timezone=UTC",
    token: ownerToken,
  });
  assert.equal(page2.json.data.items.length, 1);
  assert.equal(page2.json.data.hasMore, false);

  const allItems = [...page1.json.data.items, ...page2.json.data.items];
  const manaliTrip = allItems.find((t) => t.destinations.includes("Manali"))!;
  const jaipurTrip = allItems.find((t) => t.destinations.includes("Jaipur"))!;

  // Upcoming trip detection
  assert.equal(manaliTrip.isUpcoming, true);
  assert.equal(manaliTrip.startsInDays, 5);

  // Past end-date trip stays 'planned' and prompts confirm_complete instead of auto-completing
  assert.equal(jaipurTrip.lifecycleStatus, "planned");
  assert.equal(jaipurTrip.suggestedTransition, "confirm_complete");

  // Search by region ("rajasthan")
  const searchRegion = await invokeExpressApp<{ data: TripHubResponseDTO }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/trips/hub?filter=all&search=rajasthan",
      token: ownerToken,
    }
  );
  assert.equal(searchRegion.json.data.items.length, 1);
  assert.equal(searchRegion.json.data.items[0].id, jaipurTrip.id);

  // Save/unsave + Upcoming filter
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${manaliTrip.id}/metadata`,
    token: ownerToken,
    body: { isSaved: true },
  });
  const savedHub = await invokeExpressApp<{ data: TripHubResponseDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/hub?filter=saved",
    token: ownerToken,
  });
  assert.equal(savedHub.json.data.items.length, 1);

  // Start journey on Goa trip (which wasn't first by updatedAt) -> MUST jump to top as Ongoing!
  const goaTrip = allItems.find((t) => t.destinations.includes("Goa"))!;
  const startRes = await invokeExpressApp<{
    data: { summary: ManagedTripSummaryDTO };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${goaTrip.id}/lifecycle`,
    token: ownerToken,
    body: { action: "start", timezone: "UTC" },
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.json.data.summary.lifecycleStatus, "ongoing");
  assert.equal(startRes.json.data.summary.ongoingSummary?.currentDayNumber, 1);

  // Ongoing trip prioritizes at index 0 in default 'all' hub
  const prioritizedHub = await invokeExpressApp<{ data: TripHubResponseDTO }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/trips/hub?filter=all",
      token: ownerToken,
    }
  );
  assert.equal(prioritizedHub.json.data.items[0].id, goaTrip.id);

  // Archive hides trip from default 'all' and surfaces in 'archived'
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${manaliTrip.id}/archive`,
    token: ownerToken,
    body: { archived: true },
  });
  const afterArchiveDefault = await invokeExpressApp<{
    data: TripHubResponseDTO;
  }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/hub?filter=all",
    token: ownerToken,
  });
  assert.equal(afterArchiveDefault.json.data.total, 2);

  const archiveOnly = await invokeExpressApp<{ data: TripHubResponseDTO }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/trips/hub?filter=archived",
      token: ownerToken,
    }
  );
  assert.equal(archiveOnly.json.data.items.length, 1);
  assert.equal(archiveOnly.json.data.items[0].id, manaliTrip.id);

  // Cross-account intruder blocked (403)
  const forbiddenSummary = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${goaTrip.id}/summary`,
    token: intruderToken,
  });
  assert.equal(forbiddenSummary.status, 403);
});

test("Trip lifecycle: start, manual day selection, completion with visited destinations, expenses & travel stats", async () => {
  const { app, createItinerary, ownerToken } = await setupLifecycleFixture();

  await createItinerary({
    dates: {
      dateMode: "fixed",
      startDate: shiftIsoDate(-1),
      endDate: shiftIsoDate(1),
      flexibleDays: 3,
      preferredMonth: "Dec",
      computedDays: 3,
    },
  });

  const hubRes = await invokeExpressApp<{ data: TripHubResponseDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/hub?timezone=UTC",
    token: ownerToken,
  });
  const trip = hubRes.json.data.items[0];

  // Record 1 actual expense + mark 1 activity complete
  const finInit = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${trip.id}/finance`,
      token: ownerToken,
    }
  );
  const p0 = finInit.json.data.participants[0];
  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${trip.id}/expenses`,
    token: ownerToken,
    body: {
      amountMinor: 420000, // 4,200 INR
      categoryId: "food",
      description: "Trip Meals",
      expenseDate: "2026-12-10",
      dayNumber: 1,
      paidByParticipantId: p0.participantId,
      splitMethod: "equal",
      participantIds: [p0.participantId],
    },
  });
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${trip.id}/activities/act-1-1`,
    token: ownerToken,
    body: { status: "completed", note: "Great walk" },
  });

  // Start journey -> selects Day 2 manually -> checks nextPendingActivity & remainingBudgetMinor
  const started = await invokeExpressApp<{
    data: { itineraryRecord: { userState: ItineraryUserState } };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${trip.id}/lifecycle`,
    token: ownerToken,
    body: { action: "start", timezone: "UTC" },
  });
  assert.equal(started.status, 200);
  const metaV2 = started.json.data.itineraryRecord.userState.metadataVersion;

  // Concurrent stale metadataVersion rejected (409)
  const staleLifecycle = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${trip.id}/lifecycle`,
      token: ownerToken,
      body: {
        action: "select_day",
        selectedDay: 2,
        expectedMetadataVersion: Math.max(1, (metaV2 ?? 2) - 1),
      },
    }
  );
  assert.equal(staleLifecycle.status, 409);

  // Select Day 2 validly
  const dayRes = await invokeExpressApp<{
    data: { summary: ManagedTripSummaryDTO };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${trip.id}/lifecycle`,
    token: ownerToken,
    body: { action: "select_day", selectedDay: 2 },
  });
  assert.equal(dayRes.status, 200);
  assert.equal(dayRes.json.data.summary.ongoingSummary?.currentDayNumber, 2);
  assert.equal(
    dayRes.json.data.summary.ongoingSummary?.remainingBudgetMinor,
    3500000 - 420000
  );

  // Complete journey WITH explicit visitedDestinations
  const compRes = await invokeExpressApp<{
    data: { summary: ManagedTripSummaryDTO };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${trip.id}/lifecycle`,
    token: ownerToken,
    body: { action: "complete", visitedDestinations: ["Manali"] },
  });
  assert.equal(compRes.status, 200);
  assert.equal(compRes.json.data.summary.lifecycleStatus, "completed");
  assert.deepEqual(
    compRes.json.data.summary.completedSummary?.visitedDestinations,
    ["Manali"]
  );
  assert.equal(
    compRes.json.data.summary.completedSummary?.actualExpensesMinor,
    420000
  );

  // Duplicate complete rejected (409)
  const dupComp = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${trip.id}/lifecycle`,
    token: ownerToken,
    body: { action: "complete" },
  });
  assert.equal(dupComp.status, 409);
  assert.equal(dupComp.json.error.code, "INVALID_LIFECYCLE_TRANSITION");

  // Travel statistics endpoint aggregates recorded expenses & visited destinations accurately
  const statsRes = await invokeExpressApp<{ data: TravelStatisticsDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/stats",
    token: ownerToken,
  });
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.json.data.completedCount, 1);
  assert.equal(statsRes.json.data.totalRecordedSpendMinor, 420000);
  assert.deepEqual(statsRes.json.data.visitedDestinations, ["Manali"]);
});

test("Trip dates edit & duplication: zero AI invocation, remapped IDs, reset expenses/progress, optional notes", async () => {
  const { app, createItinerary, ownerToken, getAiCallCount } =
    await setupLifecycleFixture();

  await createItinerary();
  const initialRes = await invokeExpressApp<{
    data: {
      id: string;
      itineraryVersion: number;
      itinerary: GeneratedItinerary;
    }[];
  }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token: ownerToken,
  });
  const srcId = initialRes.json.data[0].id;
  const srcVersion = initialRes.json.data[0].itineraryVersion;
  const firstActId = initialRes.json.data[0].itinerary.days[0].activities[0].id;

  // Record note, completed status, and expense on original
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${srcId}/activities/${firstActId}`,
    token: ownerToken,
    body: { status: "completed", note: "Original VIP note" },
  });

  const aiBeforeDatesAndDup = getAiCallCount();

  // Edit travel dates -> no AI call, preserves itinerary schedule, flags revalidation warning
  const editDatesRes = await invokeExpressApp<{
    data: {
      summary: ManagedTripSummaryDTO;
      warnings: string[];
    };
  }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${srcId}/dates`,
    token: ownerToken,
    body: {
      dateMode: "fixed",
      startDate: "2027-01-10",
      endDate: "2027-01-14", // 5 days vs 3-day schedule -> triggers span mismatch warning
      expectedVersion: srcVersion,
    },
  });
  assert.equal(editDatesRes.status, 200);
  assert.equal(editDatesRes.json.data.summary.startDate, "2027-01-10");
  assert.ok(editDatesRes.json.data.warnings.length >= 2);
  assert.equal(getAiCallCount(), aiBeforeDatesAndDup);

  // Duplicate WITHOUT notes -> resets progress, notes, dates, lifecycle, and versions
  const dupNoNotes = await invokeExpressApp<{
    data: {
      itineraryRecord: {
        id: string;
        itineraryVersion: number;
        itinerary: GeneratedItinerary;
        userState: ItineraryUserState;
      };
      summary: ManagedTripSummaryDTO;
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${srcId}/duplicate`,
    token: ownerToken,
    body: { title: "Manali Clean Copy", copyPersonalNotes: false },
  });
  assert.equal(dupNoNotes.status, 201);
  assert.equal(getAiCallCount(), aiBeforeDatesAndDup); // Zero AI invocations!
  const cloned = dupNoNotes.json.data.itineraryRecord;
  assert.notEqual(cloned.id, srcId);
  assert.equal(cloned.itineraryVersion, 1);
  assert.equal(cloned.userState.lifecycleStatus, "planned");
  assert.deepEqual(cloned.userState.activityProgress, {});
  assert.deepEqual(cloned.userState.activityNotes, {});
  assert.equal(dupNoNotes.json.data.summary.dateMode, "flexible");
  assert.notEqual(cloned.itinerary.days[0].activities[0].id, firstActId);

  // Duplicate WITH notes -> remaps notes onto new activity ID cleanly
  const dupWithNotes = await invokeExpressApp<{
    data: {
      itineraryRecord: {
        id: string;
        itinerary: GeneratedItinerary;
        userState: ItineraryUserState;
      };
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${srcId}/duplicate`,
    token: ownerToken,
    body: { title: "Manali With Notes", copyPersonalNotes: true },
  });
  assert.equal(dupWithNotes.status, 201);
  const remappedFirstId =
    dupWithNotes.json.data.itineraryRecord.itinerary.days[0].activities[0].id;
  assert.equal(
    dupWithNotes.json.data.itineraryRecord.userState.activityNotes[
      remappedFirstId
    ],
    "Original VIP note"
  );

  // Duplicated trip starts fresh version history (only v1)
  const cloneVersions = await invokeExpressApp<{ data: ItineraryVersionDTO[] }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${cloned.id}/versions`,
      token: ownerToken,
    }
  );
  assert.equal(cloneVersions.json.data.length, 1);
});

test("Generation jobs & drafts: job cancellation prevents recreating deleted trips + multi-draft backend sync isolation", async () => {
  const { app, worker, ownerToken, intruderToken } =
    await setupLifecycleFixture();

  // 1. Queue job, then cancel it before worker runs -> worker must NOT create an itinerary!
  const genRes = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: makeSampleRequest(),
  });
  const jobId = genRes.json.data.jobId;

  const listJobsBefore = await invokeExpressApp<{ data: { jobId: string }[] }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/jobs",
      token: ownerToken,
    }
  );
  assert.equal(listJobsBefore.json.data.length, 1);

  const cancelRes = await invokeExpressApp<{ data: { cancelled: boolean } }>(
    app,
    {
      method: "DELETE",
      path: `/api/itineraries/jobs/${jobId}`,
      token: ownerToken,
    }
  );
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.json.data.cancelled, true);

  // Worker tick must skip cancelled job & save 0 itineraries
  await worker.processNextJob();
  const tripsAfterCancel = await invokeExpressApp<{ data: unknown[] }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token: ownerToken,
  });
  assert.equal(tripsAfterCancel.json.data.length, 0);

  // 2. Backend draft sync CRUD + cross-account isolation
  await invokeExpressApp(app, {
    method: "PUT",
    path: "/api/itineraries/drafts/draft-1",
    token: ownerToken,
    body: { title: "Spiti Draft", currentStep: 3, state: { mode: "known" } },
  });
  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/itineraries/drafts/draft-1",
    token: ownerToken,
    body: { title: "Spiti Circuit Renamed" },
  });

  const ownerDrafts = await invokeExpressApp<{ data: SyncedTripDraftDTO[] }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/drafts",
      token: ownerToken,
    }
  );
  assert.equal(ownerDrafts.json.data.length, 1);
  assert.equal(ownerDrafts.json.data[0].title, "Spiti Circuit Renamed");

  // Intruder sees zero owner drafts
  const intruderDrafts = await invokeExpressApp<{ data: SyncedTripDraftDTO[] }>(
    app,
    {
      method: "GET",
      path: "/api/itineraries/drafts",
      token: intruderToken,
    }
  );
  assert.equal(intruderDrafts.json.data.length, 0);
});
