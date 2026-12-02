import assert from "node:assert/strict";
import test from "node:test";
import type { ManagedTripSummaryDTO } from "../types/aiItinerary";
import type { TripDraftRecord } from "../types/tripPlanning";
import { createInitialTripPlanningState } from "./planAIPresets";
import {
  filterAndSortDrafts,
  selectHomePriorityTrip,
} from "./tripLifecycleHelpers";

function makeSummary(
  overrides: Partial<ManagedTripSummaryDTO>
): ManagedTripSummaryDTO {
  return {
    id: "trip-1",
    itineraryVersion: 1,
    title: "Manali Trip",
    destinations: ["Manali"],
    regionLabel: "Himachal Pradesh",
    countryLabel: "India",
    startDate: "2026-12-20",
    endDate: "2026-12-22",
    preferredMonth: null,
    dateMode: "fixed",
    totalDurationDays: 3,
    travellerCount: 2,
    currency: "INR",
    estimatedGroupBudget: 35000,
    lifecycleStatus: "planned",
    isUpcoming: true,
    startsInDays: 5,
    suggestedTransition: null,
    isSaved: false,
    isArchived: false,
    dateRevalidationWarnings: [],
    activityProgress: { completed: 0, skipped: 0, total: 6 },
    ongoingSummary: null,
    completedSummary: null,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function makeDraft(id: string, title: string, updatedAt: string): TripDraftRecord {
  return {
    id,
    accountId: "user_roamai",
    title,
    currentStep: 4,
    state: createInitialTripPlanningState(),
    updatedAt,
  };
}

test("selectHomePriorityTrip enforces strict priority: Ongoing > Upcoming > Draft > null", () => {
  const draft = makeDraft("d1", "Goa Draft", "2026-12-01T12:00:00Z");
  const upcoming = makeSummary({
    id: "up-1",
    title: "Jaipur Upcoming",
    lifecycleStatus: "planned",
    isUpcoming: true,
  });
  const ongoing = makeSummary({
    id: "on-1",
    title: "Ladakh Active",
    lifecycleStatus: "ongoing",
    ongoingSummary: {
      currentDayNumber: 2,
      calendarDayNumber: 2,
      currentDestination: "Leh",
      nextPendingActivity: null,
      completedActivities: 1,
      totalActivities: 4,
      remainingBudgetMinor: 1200000,
      allocatedBudgetMinor: 2000000,
      currency: "INR",
    },
  });
  const completed = makeSummary({
    id: "comp-1",
    lifecycleStatus: "completed",
    isUpcoming: false,
  });
  const archivedOngoing = makeSummary({
    id: "arch-1",
    lifecycleStatus: "ongoing",
    isArchived: true,
  });

  // 1. Ongoing beats upcoming and draft
  const topOngoing = selectHomePriorityTrip({
    trips: [completed, upcoming, ongoing],
    drafts: [draft],
  });
  assert.equal(topOngoing?.id, "on-1");
  assert.equal(topOngoing?.status, "ongoing");
  assert.equal(topOngoing?.currentDayNumber, 2);

  // 2. Upcoming beats draft (archived ongoing is ignored)
  const topUpcoming = selectHomePriorityTrip({
    trips: [archivedOngoing, completed, upcoming],
    drafts: [draft],
  });
  assert.equal(topUpcoming?.id, "up-1");
  assert.equal(topUpcoming?.status, "upcoming");

  // 3. Draft shows when only completed/archived trips exist
  const topDraft = selectHomePriorityTrip({
    trips: [archivedOngoing, completed],
    drafts: [draft],
  });
  assert.equal(topDraft?.id, "d1");
  assert.equal(topDraft?.status, "draft");

  // 4. Hidden (null) when no active trip or draft exists
  const empty = selectHomePriorityTrip({
    trips: [archivedOngoing, completed],
    drafts: [],
  });
  assert.equal(empty, null);
});

test("filterAndSortDrafts searches by title/destination and sorts newest updated first", () => {
  const d1 = makeDraft("d1", "Rishikesh Weekend", "2026-12-01T10:00:00Z");
  const d2 = makeDraft("d2", "Spiti Adventure", "2026-12-02T10:00:00Z");

  const sorted = filterAndSortDrafts([d1, d2], "");
  assert.deepEqual(
    sorted.map((d) => d.id),
    ["d2", "d1"]
  );

  const filtered = filterAndSortDrafts([d1, d2], "spiti");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, "d2");
});
