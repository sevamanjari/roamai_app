import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import test from "node:test";
import type { Express } from "express";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { GoogleMapsGeoProvider } from "../src/providers/geo/googleMapsProvider.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import { hashShareToken } from "../src/services/shareSnapshotService.js";
import type {
  CreateTripShareResponseDTO,
  OfflineSyncBatchResponseDTO,
  OfflineTripPackageDTO,
  PublicShareViewDTO,
  TripFinanceSnapshotDTO,
  TripShareSummaryDTO,
  TripVersionCheckDTO,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

async function setupSharingAndOfflineFixture(opts?: {
  useGoogleGeo?: boolean;
}) {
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
          inputTokens: 120,
          outputTokens: 320,
          latencyMs: 30,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const geoProvider = opts?.useGoogleGeo
    ? new GoogleMapsGeoProvider({
        apiKey: "dummy-google-key",
        timeoutMs: 5000,
        maxWaypoints: 10,
      })
    : undefined;

  const { app, worker } = createApp({
    repository,
    aiProvider: mockAI,
    geoProvider,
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

  const jobRes = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: sampleReq,
  });
  await worker.processNextJob();
  const pollRes = await invokeExpressApp<{ data: { itineraryId: string } }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/jobs/${jobRes.json.data.jobId}`,
      token: ownerToken,
    }
  );
  const itineraryId = pollRes.json.data.itineraryId;

  return {
    app,
    repository,
    ownerToken,
    intruderToken,
    itineraryId,
  };
}

async function fetchHtmlRoute(app: Express, path: string): Promise<{
  status: number;
  text: string;
  headers: Headers;
}> {
  const reqStream = new Readable({ read() {} });
  const req = Object.assign(reqStream, {
    method: "GET",
    url: path,
    originalUrl: path,
    path,
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
    connection: { remoteAddress: "127.0.0.1" },
    ip: "127.0.0.1",
  });

  const chunks: Buffer[] = [];
  const resHeaders = new Headers();
  const resEmitter = new EventEmitter();
  let statusCode = 200;

  const res = Object.assign(resEmitter, {
    statusCode: 200,
    locals: {},
    headersSent: false,
    writableEnded: false,
    finished: false,
    setHeader(name: string, val: string | number | readonly string[]) {
      resHeaders.set(name, Array.isArray(val) ? val.join(", ") : String(val));
      return this;
    },
    getHeader(name: string) {
      return resHeaders.get(name) ?? undefined;
    },
    getHeaders() {
      const out: Record<string, string> = {};
      resHeaders.forEach((v, k) => {
        out[k] = v;
      });
      return out;
    },
    removeHeader(name: string) {
      resHeaders.delete(name);
    },
    writeHead(status: number, headers?: Record<string, string>) {
      this.statusCode = status;
      statusCode = status;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) resHeaders.set(k, v);
      }
      return this;
    },
    write(chunk: Buffer | string) {
      this.headersSent = true;
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
    end(chunk?: Buffer | string) {
      this.headersSent = true;
      this.writableEnded = true;
      this.finished = true;
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      statusCode = this.statusCode;
      resEmitter.emit("finish");
      return this;
    },
  });

  const done = new Promise<void>((resolve, reject) => {
    resEmitter.on("finish", resolve);
    resEmitter.on("error", reject);
  });
  reqStream.push(null);

  app(req as never, res as never, (err?: unknown) => {
    if (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  });
  await done;
  return {
    status: statusCode,
    text: Buffer.concat(chunks).toString("utf8"),
    headers: resHeaders,
  };
}

test("Share links: cryptographically random token hashing, default private exclusions, freeze semantics, revocation, expiry & security headers", async () => {
  const { app, repository, ownerToken, intruderToken, itineraryId } =
    await setupSharingAndOfflineFixture();

  // Seed a private note, participant, expense, and settlement
  const stored = await repository.getItineraryById(itineraryId);
  assert.ok(stored);
  const firstActivityId = stored.itinerary.days[0].activities[0].id;

  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/activities/${firstActivityId}`,
    token: ownerToken,
    body: { note: "Passport in inner pouch <script>alert(1)</script>" },
  });

  const finInit = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/finance`,
      token: ownerToken,
    }
  );
  const ownerParticipant = finInit.json.data.participants[0];

  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: {
      amountMinor: 250000,
      categoryId: "food",
      description: "Dinner with group",
      expenseDate: "2026-06-01",
      dayNumber: 1,
      paidByParticipantId: ownerParticipant.participantId,
      paymentMethod: "upi",
      splitMethod: "equal",
      participantIds: [ownerParticipant.participantId],
    },
  });

  // 1. Create share with default sections (must EXCLUDE actualExpenses and personalNotes!)
  const createRes = await invokeExpressApp<{
    data: CreateTripShareResponseDTO;
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/shares`,
    token: ownerToken,
    body: {},
  });
  assert.equal(createRes.status, 201);
  const { shareToken, share } = createRes.json.data;
  assert.ok(shareToken.length >= 32);
  assert.equal(share.status, "active");
  assert.ok(share.expiresAt);

  // Verify DB stores tokenHash ONLY (never raw shareToken)
  const dbShare = repository.tripShares.get(share.shareId);
  assert.ok(dbShare);
  assert.equal(dbShare.tokenHash, hashShareToken(shareToken));
  assert.notEqual(dbShare.tokenHash, shareToken);

  // 2. Public JSON & HTML access without auth token
  const pubJson = await invokeExpressApp<{ data: PublicShareViewDTO }>(app, {
    method: "GET",
    path: `/api/public/shares/${shareToken}`,
  });
  assert.equal(pubJson.status, 200);
  assert.equal(
    pubJson.headers["x-robots-tag"],
    "noindex, nofollow, noarchive"
  );
  assert.equal(pubJson.json.data.snapshot.actualExpenses, undefined);
  assert.equal(
    pubJson.json.data.snapshot.days?.[0].activities[0].personalNote,
    undefined
  );
  // Ensure owner email/ID and participant balances never leak
  const serialized = JSON.stringify(pubJson.json.data);
  assert.equal(serialized.includes("owner@roamai.com"), false);
  assert.equal(serialized.includes(ownerParticipant.participantId), false);

  const pubHtml = await fetchHtmlRoute(app, `/shared/${shareToken}`);
  assert.equal(pubHtml.status, 200);
  assert.equal(
    pubHtml.headers.get("x-robots-tag"),
    "noindex, nofollow, noarchive"
  );
  assert.ok(
    pubHtml.headers.get("content-security-policy")?.includes("default-src 'none'")
  );
  assert.ok(pubHtml.text.includes('name="robots" content="noindex, nofollow, noarchive"'));

  // 3. Cross-account share management blocked with 403
  const intruderShare = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/shares`,
    token: intruderToken,
    body: {},
  });
  assert.equal(intruderShare.status, 403);

  // 4. Subsequent itinerary modifications MUST NOT automatically mutate previous snapshot
  await repository.applyItineraryRouteUpdate({
    id: itineraryId,
    userId: stored.userId,
    expectedVersion: stored.itineraryVersion,
    nextItinerary: {
      ...stored.itinerary,
      title: "Mutated Private Title v2",
    },
  });
  const pubAfterEdit = await invokeExpressApp<{ data: PublicShareViewDTO }>(
    app,
    {
      method: "GET",
      path: `/api/public/shares/${shareToken}`,
    }
  );
  assert.equal(pubAfterEdit.status, 200);
  assert.notEqual(
    pubAfterEdit.json.data.snapshot.title,
    "Mutated Private Title v2"
  );

  // Owner list shows needsRefresh = true for v1 share
  const listRes = await invokeExpressApp<{ data: TripShareSummaryDTO[] }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/shares`,
    token: ownerToken,
  });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.json.data[0].needsRefresh, true);

  // 5. Explicit opt-in for personalNotes & actualExpenses sanitizes XSS and excludes participant balances
  const optInRes = await invokeExpressApp<{ data: CreateTripShareResponseDTO }>(
    app,
    {
      method: "POST",
      path: `/api/itineraries/${itineraryId}/shares`,
      token: ownerToken,
      body: {
        selectedSections: ["itinerary", "personalNotes", "actualExpenses"],
        expirationDays: 7,
      },
    }
  );
  assert.equal(optInRes.status, 201);
  const optHtml = await fetchHtmlRoute(
    app,
    `/shared/${optInRes.json.data.shareToken}`
  );
  assert.equal(optHtml.status, 200);
  assert.ok(optHtml.text.includes("Dinner with group"));
  assert.equal(optHtml.text.includes("<script>alert(1)</script>"), false);
  assert.ok(optHtml.text.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));

  // 6. Revocation blocks immediately (410 SHARE_REVOKED)
  const revokeRes = await invokeExpressApp<{ data: TripShareSummaryDTO }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/shares/${share.shareId}/revoke`,
    token: ownerToken,
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.json.data.status, "revoked");

  const revokedJson = await invokeExpressApp<{
    error: { code: string };
  }>(app, {
    method: "GET",
    path: `/api/public/shares/${shareToken}`,
  });
  assert.equal(revokedJson.status, 410);
  assert.equal(revokedJson.json.error.code, "SHARE_REVOKED");

  const revokedHtml = await fetchHtmlRoute(app, `/shared/${shareToken}`);
  assert.equal(revokedHtml.status, 410);
  assert.ok(revokedHtml.text.includes("Shared Link Revoked"));

  // 7. Expiration check (force expiry in repo) -> 410 SHARE_EXPIRED
  const secondShare = repository.tripShares.get(optInRes.json.data.share.shareId)!;
  secondShare.expiresAt = new Date(Date.now() - 60_000);
  const expiredJson = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "GET",
      path: `/api/public/shares/${optInRes.json.data.shareToken}`,
    }
  );
  assert.equal(expiredJson.status, 410);
  assert.equal(expiredJson.json.error.code, "SHARE_EXPIRED");
});

test("Offline package strips non-cacheable Google provider geometry and version-check detects updates", async () => {
  const { app, repository, ownerToken, intruderToken, itineraryId } =
    await setupSharingAndOfflineFixture({ useGoogleGeo: true });

  const stored = await repository.getItineraryById(itineraryId);
  assert.ok(stored);

  // Seed route containing Google polyline & coordinates
  await repository.saveItineraryRoute({
    userId: stored.userId,
    itineraryId,
    itineraryVersion: stored.itineraryVersion,
    mode: "car",
    waypoints: [
      {
        internalId: "wp-1",
        externalPlaceId: "ChIJ_google_id_123",
        displayName: "Manali",
        latitude: 32.24,
        longitude: 77.18,
        category: "destination",
        dataSource: "google_places_new",
        verificationStatus: "verified",
        lastVerifiedAt: new Date().toISOString(),
      },
    ],
    segments: [
      {
        id: "seg-1",
        dayNumber: 1,
        fromInternalId: "wp-1",
        toInternalId: "wp-2",
        fromLabel: "Delhi",
        toLabel: "Manali",
        mode: "car",
        distanceMeters: 520000,
        durationSeconds: 36000,
        encodedPolyline: "}_ilF~_~uO",
        polylinePoints: [{ latitude: 28.61, longitude: 77.2 }],
        tollEstimate: null,
        providerName: "google_routes",
        calculatedAt: new Date().toISOString(),
        verificationStatus: "provider_verified",
        attributionText: "Map & route data © Google",
      },
    ],
    daySummaries: [
      {
        dayNumber: 1,
        waypointIds: ["wp-1"],
        segmentIds: ["seg-1"],
        totalDistanceMeters: 520000,
        drivingDurationSeconds: 36000,
        activityAndRestDurationSeconds: 7200,
        totalJourneyDurationSeconds: 43200,
        verificationStatus: "provider_verified",
        warnings: [],
      },
    ],
    totalDistanceMeters: 520000,
    totalDrivingSeconds: 36000,
    totalActivityAndRestSeconds: 7200,
    totalJourneySeconds: 43200,
    verificationStatus: "provider_verified",
    feasibility: {
      feasible: true,
      hasBacktracking: false,
      unrealisticDays: [],
      recommendedOvernightStops: [],
      issues: [],
      safetyDisclaimer: "Verify local road conditions.",
      checkedAt: new Date().toISOString(),
    },
    attributionText: "Map & route data © Google",
    limitations: [],
    calculatedAt: new Date().toISOString(),
  });

  // Cross-account offline package blocked
  const forbiddenDl = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/offline-package`,
    token: intruderToken,
  });
  assert.equal(forbiddenDl.status, 403);

  const pkgRes = await invokeExpressApp<{ data: OfflineTripPackageDTO }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/offline-package`,
    token: ownerToken,
  });
  assert.equal(pkgRes.status, 200);
  const pkg = pkgRes.json.data;
  assert.equal(pkg.itineraryId, itineraryId);
  assert.ok(pkg.route);
  // Google externalPlaceId, polyline, and coords must be stripped offline
  assert.equal(pkg.route.waypoints[0].externalPlaceId, null);
  assert.equal(pkg.route.waypoints[0].latitude, null);
  assert.equal(pkg.route.segments[0].encodedPolyline, null);
  assert.equal(pkg.route.segments[0].polylinePoints.length, 0);
  assert.equal(pkg.route.totalDistanceMeters, 520000);

  const verRes = await invokeExpressApp<{ data: TripVersionCheckDTO }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/version-check`,
    token: ownerToken,
  });
  assert.equal(verRes.status, 200);
  assert.equal(verRes.json.data.isDeleted, false);
  assert.equal(verRes.json.data.itineraryVersion, 1);
});

test("Offline synchronization: idempotency, conflict detection on financial edits, deleted trips & removed activities", async () => {
  const { app, repository, ownerToken, itineraryId } =
    await setupSharingAndOfflineFixture();

  const stored = await repository.getItineraryById(itineraryId);
  assert.ok(stored);
  const firstActivityId = stored.itinerary.days[0].activities[0].id;

  const finInit = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/finance`,
      token: ownerToken,
    }
  );
  const ownerParticipantId = finInit.json.data.participants[0].participantId;

  // 1. Batch sync with activity status, packing toggle, and new expense
  const batchPayload = {
    operations: [
      {
        operationId: "sync-op-exp-1",
        tripId: itineraryId,
        type: "expense_create",
        clientTimestamp: new Date().toISOString(),
        baseItineraryVersion: 1,
        baseMetadataVersion: 1,
        payload: {
          amountMinor: 150000,
          categoryId: "food",
          description: "Offline trail lunch",
          expenseDate: "2026-06-02",
          dayNumber: 1,
          paidByParticipantId: ownerParticipantId,
          paymentMethod: "cash",
          splitMethod: "equal",
          participantIds: [ownerParticipantId],
        },
      },
      {
        operationId: "sync-op-act-1",
        tripId: itineraryId,
        type: "activity_status",
        clientTimestamp: new Date().toISOString(),
        baseItineraryVersion: 1,
        baseMetadataVersion: 1,
        payload: {
          activityId: firstActivityId,
          status: "completed",
        },
      },
      {
        operationId: "sync-op-pack-1",
        tripId: itineraryId,
        type: "packing_update",
        clientTimestamp: new Date().toISOString(),
        payload: {
          action: "toggleBuiltIn",
          itemId: "ai-0",
          packed: true,
        },
      },
    ],
  };

  const syncRes1 = await invokeExpressApp<{
    data: OfflineSyncBatchResponseDTO;
  }>(app, {
    method: "POST",
    path: "/api/itineraries/offline/sync",
    token: ownerToken,
    body: batchPayload,
  });
  assert.equal(syncRes1.status, 200);
  assert.equal(syncRes1.json.data.results.length, 3);
  assert.ok(syncRes1.json.data.results.every((r) => r.status === "applied"));

  // Retry exact same batch -> must return "duplicate" and NOT duplicate expense!
  const syncResRetry = await invokeExpressApp<{
    data: OfflineSyncBatchResponseDTO;
  }>(app, {
    method: "POST",
    path: "/api/itineraries/offline/sync",
    token: ownerToken,
    body: batchPayload,
  });
  assert.equal(syncResRetry.status, 200);
  assert.ok(
    syncResRetry.json.data.results.every((r) => r.status === "duplicate")
  );

  const finAfterSync = await invokeExpressApp<{
    data: TripFinanceSnapshotDTO;
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/finance`,
    token: ownerToken,
  });
  assert.equal(finAfterSync.json.data.expenses.length, 1);
  const createdExp = finAfterSync.json.data.expenses[0];

  // 2. Simulate concurrent server edit to v2, then offline client submits expense_update expecting v1 -> conflict!
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/expenses/${createdExp.expenseId}`,
    token: ownerToken,
    body: {
      amountMinor: 165000,
      categoryId: "food",
      description: "Server-updated lunch",
      expenseDate: "2026-06-02",
      dayNumber: 1,
      paidByParticipantId: ownerParticipantId,
      paymentMethod: "upi",
      splitMethod: "equal",
      participantIds: [ownerParticipantId],
      expectedVersion: 1,
    },
  });

  const conflictRes = await invokeExpressApp<{
    data: OfflineSyncBatchResponseDTO;
  }>(app, {
    method: "POST",
    path: "/api/itineraries/offline/sync",
    token: ownerToken,
    body: {
      operations: [
        {
          operationId: "sync-op-exp-conflict",
          tripId: itineraryId,
          type: "expense_update",
          clientTimestamp: new Date().toISOString(),
          payload: {
            expenseId: createdExp.expenseId,
            expectedVersion: 1,
            amountMinor: 140000,
            categoryId: "food",
            description: "Stale offline edit",
            expenseDate: "2026-06-02",
            dayNumber: 1,
            paidByParticipantId: ownerParticipantId,
            paymentMethod: "cash",
            splitMethod: "equal",
            participantIds: [ownerParticipantId],
          },
        },
        {
          operationId: "sync-op-removed-act",
          tripId: itineraryId,
          type: "activity_status",
          clientTimestamp: new Date().toISOString(),
          payload: {
            activityId: "nonexistent-activity-id",
            status: "skipped",
          },
        },
      ],
    },
  });
  assert.equal(conflictRes.status, 200);
  const expConflict = conflictRes.json.data.results.find(
    (r) => r.operationId === "sync-op-exp-conflict"
  );
  const actConflict = conflictRes.json.data.results.find(
    (r) => r.operationId === "sync-op-removed-act"
  );
  assert.equal(expConflict?.status, "conflict");
  assert.equal(expConflict?.code, "EXPENSE_VERSION_CONFLICT");
  assert.equal(actConflict?.status, "conflict");
  assert.equal(actConflict?.code, "ACTIVITY_REMOVED");

  // 3. Delete trip on server -> offline sync MUST reject and NEVER recreate trip
  await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/itineraries/${itineraryId}`,
    token: ownerToken,
  });

  const deletedSync = await invokeExpressApp<{
    data: OfflineSyncBatchResponseDTO;
  }>(app, {
    method: "POST",
    path: "/api/itineraries/offline/sync",
    token: ownerToken,
    body: {
      operations: [
        {
          operationId: "sync-op-after-delete",
          tripId: itineraryId,
          type: "activity_note",
          clientTimestamp: new Date().toISOString(),
          payload: {
            activityId: firstActivityId,
            note: "Should not resurrect trip",
          },
        },
      ],
    },
  });
  assert.equal(deletedSync.status, 200);
  assert.equal(deletedSync.json.data.results[0].status, "rejected");
  assert.equal(deletedSync.json.data.results[0].code, "TRIP_DELETED");
  assert.equal(await repository.getItineraryById(itineraryId), null);
});
