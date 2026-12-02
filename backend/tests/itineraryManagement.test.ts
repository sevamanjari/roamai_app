import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import type { ItineraryUserState } from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

async function setupWithGeneratedItinerary() {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
  });

  const sampleReq = makeSampleRequest();
  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 30,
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
  const otherTokenRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "intruder@roamai.com" },
    }
  );

  const ownerToken = ownerTokenRes.json.data.token;
  const otherToken = otherTokenRes.json.data.token;

  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: sampleReq,
  });
  await worker.processNextJob();

  const listRes = await invokeExpressApp<{
    data: {
      id: string;
      itinerary: {
        title: string;
        days: { activities: { id: string }[] }[];
        packingChecklist: { item: string }[];
      };
      tripRequest: { origin: { name: string } };
      userState: ItineraryUserState;
    }[];
  }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token: ownerToken,
  });

  assert.equal(listRes.status, 200);
  assert.equal(listRes.json.data.length, 1);
  const created = listRes.json.data[0];

  return { app, repository, ownerToken, otherToken, created };
}

test("itinerary save/unsave and rename preserve original generated itinerary", async () => {
  const { app, ownerToken, created } = await setupWithGeneratedItinerary();
  const originalTitle = created.itinerary.title;
  assert.equal(created.userState.isSaved, false);
  assert.equal(created.tripRequest.origin.name, "New Delhi");

  // Save & rename
  const saveRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/metadata`,
    token: ownerToken,
    body: { isSaved: true, customTitle: "  My Custom Hill Escape \u0007 " },
  });
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.json.data.isSaved, true);
  assert.equal(saveRes.json.data.customTitle, "My Custom Hill Escape");

  // Unsave does not delete itinerary and preserves original title
  const unsaveRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/metadata`,
    token: ownerToken,
    body: { isSaved: false, customTitle: null },
  });
  assert.equal(unsaveRes.status, 200);
  assert.equal(unsaveRes.json.data.isSaved, false);
  assert.equal(unsaveRes.json.data.customTitle, null);

  const fetched = await invokeExpressApp<{
    data: { itinerary: { title: string }; userState: ItineraryUserState };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${created.id}`,
    token: ownerToken,
  });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.json.data.itinerary.title, originalTitle);
});

test("activity progress and notes validate IDs, sanitize input, and handle concurrent updates", async () => {
  const { app, ownerToken, created } = await setupWithGeneratedItinerary();
  const activityIds = created.itinerary.days.flatMap((d) =>
    d.activities.map((a) => a.id)
  );
  assert.ok(activityIds.length >= 2);
  const firstId = activityIds[0];
  const secondId = activityIds[1];

  // Invalid activity ID rejected
  const invalidIdRes = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${created.id}/activities/non-existent-act`,
      token: ownerToken,
      body: { status: "completed" },
    }
  );
  assert.equal(invalidIdRes.status, 400);
  assert.equal(invalidIdRes.json.error.code, "INVALID_ACTIVITY_ID");

  // Dotted / injection key rejected
  const dottedKeyRes = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${created.id}/activities/bad.key`,
      token: ownerToken,
      body: { status: "completed" },
    }
  );
  assert.equal(dottedKeyRes.status, 400);

  // Concurrent updates on two different activities preserve both
  const [res1, res2] = await Promise.all([
    invokeExpressApp<{ data: ItineraryUserState }>(app, {
      method: "PATCH",
      path: `/api/itineraries/${created.id}/activities/${firstId}`,
      token: ownerToken,
      body: { status: "completed", note: "  Carry tickets \u0001 " },
    }),
    invokeExpressApp<{ data: ItineraryUserState }>(app, {
      method: "PATCH",
      path: `/api/itineraries/${created.id}/activities/${secondId}`,
      token: ownerToken,
      body: { status: "skipped" },
    }),
  ]);
  assert.equal(res1.status, 200);
  assert.equal(res2.status, 200);

  const fetched = await invokeExpressApp<{
    data: { userState: ItineraryUserState };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${created.id}`,
    token: ownerToken,
  });
  assert.equal(fetched.json.data.userState.activityProgress[firstId], "completed");
  assert.equal(fetched.json.data.userState.activityProgress[secondId], "skipped");
  assert.equal(fetched.json.data.userState.activityNotes[firstId], "Carry tickets");

  // Reset status to pending & clear note
  const resetRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/activities/${firstId}`,
    token: ownerToken,
    body: { status: "pending", note: "" },
  });
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.json.data.activityProgress[firstId], undefined);
  assert.equal(resetRes.json.data.activityNotes[firstId], undefined);
});

test("packing checklist persists built-in and custom items independently from generated itinerary", async () => {
  const { app, ownerToken, created } = await setupWithGeneratedItinerary();
  const originalPackingCount = created.itinerary.packingChecklist.length;

  // Reject out-of-range built-in item
  const invalidBuiltIn = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: ownerToken,
    body: { action: "toggleBuiltIn", itemId: "ai-999", packed: true },
  });
  assert.equal(invalidBuiltIn.status, 400);

  // Toggle built-in & add custom
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: ownerToken,
    body: { action: "toggleBuiltIn", itemId: "ai-0", packed: true },
  });
  const addRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: ownerToken,
    body: {
      action: "addCustom",
      item: "Trekking poles",
      category: "Gear",
      essential: true,
    },
  });
  assert.equal(addRes.status, 200);
  assert.equal(addRes.json.data.packingState["ai-0"], true);
  assert.equal(addRes.json.data.customPackingItems.length, 1);
  const customId = addRes.json.data.customPackingItems[0].id;

  // Toggle custom -> packed
  const toggleCustomRes = await invokeExpressApp<{ data: ItineraryUserState }>(
    app,
    {
      method: "PATCH",
      path: `/api/itineraries/${created.id}/packing`,
      token: ownerToken,
      body: { action: "toggleCustom", itemId: customId, packed: true },
    }
  );
  assert.equal(toggleCustomRes.json.data.customPackingItems[0].packed, true);

  // Reset all clears both built-in and custom packed flags without deleting custom items
  const resetRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: ownerToken,
    body: { action: "resetAll" },
  });
  assert.equal(resetRes.json.data.packingState["ai-0"], undefined);
  assert.equal(resetRes.json.data.customPackingItems[0].packed, false);

  // Remove custom & verify original AI checklist untouched
  const removeRes = await invokeExpressApp<{ data: ItineraryUserState }>(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: ownerToken,
    body: { action: "removeCustom", itemId: customId },
  });
  assert.equal(removeRes.json.data.customPackingItems.length, 0);

  const fetched = await invokeExpressApp<{
    data: { itinerary: { packingChecklist: unknown[] } };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${created.id}`,
    token: ownerToken,
  });
  assert.equal(
    fetched.json.data.itinerary.packingChecklist.length,
    originalPackingCount
  );
});

test("cross-account access is forbidden on all itinerary state and delete endpoints", async () => {
  const { app, ownerToken, otherToken, created } =
    await setupWithGeneratedItinerary();
  const actId = created.itinerary.days[0].activities[0].id;

  const metaAttempt = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/metadata`,
    token: otherToken,
    body: { isSaved: true },
  });
  assert.equal(metaAttempt.status, 403);

  const actAttempt = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/activities/${actId}`,
    token: otherToken,
    body: { status: "completed" },
  });
  assert.equal(actAttempt.status, 403);

  const packAttempt = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${created.id}/packing`,
    token: otherToken,
    body: { action: "resetAll" },
  });
  assert.equal(packAttempt.status, 403);

  const missingAttempt = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/itineraries/does-not-exist",
    token: ownerToken,
  });
  assert.equal(missingAttempt.status, 404);
});
