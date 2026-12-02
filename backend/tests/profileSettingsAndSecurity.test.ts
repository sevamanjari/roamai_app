import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { OpenMeteoWeatherProvider } from "../src/providers/weather/openMeteoProvider.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import type {
  AccountDeletionResultDTO,
  AccountSettingsBundleDTO,
  ApplicationPreferencesDTO,
  DataExportRequestDTO,
  PrivacyPreferencesDTO,
  SupportTicketDTO,
  TravelStatisticsDTO,
  UserProfileDTO,
  UserSessionDTO,
  UserTravelPreferencesDTO,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

// Valid 1x1 transparent PNG bytes
const VALID_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

test("Profile updates, avatar magic-byte validation, and verified email change flow", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "comp13-profile-secret",
  });
  const { app } = createApp({ repository, env, autoProcessJobs: false });

  const authRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "maya@roamai.com", displayName: "Maya Sharma" },
  });
  const token = authRes.json.data.token;

  // Profile bootstrap & update
  const patchRes = await invokeExpressApp<{ data: UserProfileDTO }>(app, {
    method: "PATCH",
    path: "/api/profile",
    token,
    body: {
      displayName: "Maya R. Sharma",
      phoneNumber: "+91 98111 22334",
      defaultDepartureCity: "New Delhi",
    },
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.json.data.displayName, "Maya R. Sharma");
  assert.equal(patchRes.json.data.defaultDepartureCity, "New Delhi");

  // Reject invalid phone number
  const badPhone = await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/profile",
    token,
    body: { phoneNumber: "invalid-abc" },
  });
  assert.equal(badPhone.status, 400);

  // Reject spoofed file claiming to be image/jpeg when bytes are ASCII HTML/text
  const spoofedBase64 = Buffer.from("<script>alert(1)</script>not-an-image").toString(
    "base64"
  );
  const badAvatar = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/profile/avatar",
    token,
    body: { mimeType: "image/jpeg", base64Data: spoofedBase64 },
  });
  assert.equal(badAvatar.status, 400);

  // Accept valid PNG magic-byte image & later remove it
  const okAvatar = await invokeExpressApp<{ data: UserProfileDTO }>(app, {
    method: "POST",
    path: "/api/profile/avatar",
    token,
    body: { mimeType: "image/png", base64Data: VALID_PNG_BASE64 },
  });
  assert.equal(okAvatar.status, 200);
  assert.ok(okAvatar.json.data.avatarMediaId);
  assert.match(okAvatar.json.data.avatarUrl || "", /^data:image\/png;base64,/);

  const removedAvatar = await invokeExpressApp<{ data: UserProfileDTO }>(app, {
    method: "DELETE",
    path: "/api/profile/avatar",
    token,
  });
  assert.equal(removedAvatar.status, 200);
  assert.equal(removedAvatar.json.data.avatarUrl, null);

  // Verified email change requires matching current email re-auth + valid verification code
  const badReauth = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/profile/email/request-change",
    token,
    body: {
      confirmCurrentEmail: "wrong@roamai.com",
      newEmail: "maya.new@roamai.com",
    },
  });
  assert.equal(badReauth.status, 403);

  const reqEmail = await invokeExpressApp<{
    data: { profile: UserProfileDTO; previewVerificationCode?: string };
  }>(app, {
    method: "POST",
    path: "/api/profile/email/request-change",
    token,
    body: {
      confirmCurrentEmail: "maya@roamai.com",
      newEmail: "maya.new@roamai.com",
    },
  });
  assert.equal(reqEmail.status, 200);
  assert.ok(reqEmail.json.data.previewVerificationCode);

  const confirmRes = await invokeExpressApp<{ data: UserProfileDTO }>(app, {
    method: "POST",
    path: "/api/profile/email/confirm-change",
    token,
    body: { verificationCode: reqEmail.json.data.previewVerificationCode },
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.json.data.email, "maya.new@roamai.com");
  assert.equal(confirmRes.json.data.emailVerified, true);
});

test("Travel, app & notification preferences: partial updates, opt-in defaults, reset, and weather monitoring gating", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "comp13-prefs-secret",
  });

  const sampleReq = makeSampleRequest({
    dates: {
      dateMode: "fixed",
      startDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
      flexibleDays: 2,
      preferredMonth: null,
      computedDays: 2,
    },
  });

  const aiProvider: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 10,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        elevation: 2050,
        timezone: "Asia/Kolkata",
        daily: {
          time: [sampleReq.dates.startDate, sampleReq.dates.endDate],
          weather_code: [95, 95],
          temperature_2m_max: [18, 17],
          temperature_2m_min: [10, 9],
          rain_sum: [45, 40],
          snowfall_sum: [0, 0],
          precipitation_probability_max: [90, 88],
          wind_speed_10m_max: [55, 50],
          wind_gusts_10m_max: [70, 65],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;

  const { app, worker, weatherMonitoringService } = createApp({
    repository,
    aiProvider,
    weatherProvider: new OpenMeteoWeatherProvider({ fetchImpl: mockFetch }),
    env,
    autoProcessJobs: false,
  });

  const authRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "prefs@roamai.com" },
  });
  const token = authRes.json.data.token;

  // Verify safe opt-in defaults
  const bundle = await invokeExpressApp<{ data: AccountSettingsBundleDTO }>(
    app,
    { method: "GET", path: "/api/account/settings", token }
  );
  assert.equal(bundle.status, 200);
  assert.equal(
    bundle.json.data.notificationPreferences.promotionalNotifications,
    false
  );
  assert.equal(bundle.json.data.privacyPreferences.analyticsOptIn, false);
  assert.equal(bundle.json.data.applicationPreferences.preferredCurrency, "INR");

  // Partial update preserves unrelated fields
  await invokeExpressApp<{ data: UserTravelPreferencesDTO }>(app, {
    method: "PATCH",
    path: "/api/preferences/travel",
    token,
    body: { preferredTransportMode: "car", travelPace: "relaxed" },
  });
  const secondPatch = await invokeExpressApp<{ data: UserTravelPreferencesDTO }>(
    app,
    {
      method: "PATCH",
      path: "/api/preferences/travel",
      token,
      body: { dietaryPreferences: "Vegetarian" },
    }
  );
  assert.equal(secondPatch.status, 200);
  assert.equal(secondPatch.json.data.preferredTransportMode, "car");
  assert.equal(secondPatch.json.data.dietaryPreferences, "Vegetarian");

  // Reset restores defaults
  const resetRes = await invokeExpressApp<{ data: UserTravelPreferencesDTO }>(
    app,
    { method: "POST", path: "/api/preferences/travel/reset", token }
  );
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.json.data.preferredTransportMode, null);

  // Turning off weatherAlerts suppresses monitoring sweep alert emission
  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/alerts/preferences",
    token,
    body: { weatherAlerts: false },
  });

  const genRes = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: sampleReq,
  });
  await worker.processNextJob();
  const jobPoll = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${genRes.json.data.jobId}`,
    token,
  });
  const rec = await repository.getItineraryById(jobPoll.json.data.itineraryId);
  assert.ok(rec);
  const existingSnap = await repository.getTripWeatherSnapshot(rec.userId, rec.id);
  if (existingSnap) {
    await repository.saveTripWeatherSnapshot({
      userId: rec.userId,
      itineraryId: rec.id,
      itineraryVersion: rec.itineraryVersion,
      snapshot: existingSnap.snapshot,
      nextRefreshDueAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 60_000),
    });
  }
  const sweepRes = await weatherMonitoringService.runMonitoringSweep();
  assert.equal(
    sweepRes.alertsEmitted,
    0,
    "Disabling weatherAlerts must suppress weather alert generation"
  );

  // Application preferences update
  const appPrefRes = await invokeExpressApp<{ data: ApplicationPreferencesDTO }>(
    app,
    {
      method: "PATCH",
      path: "/api/preferences/app",
      token,
      body: {
        language: "hi",
        distanceUnit: "mi",
        temperatureUnit: "F",
        appearanceMode: "dark",
      },
    }
  );
  assert.equal(appPrefRes.status, 200);
  assert.equal(appPrefRes.json.data.language, "hi");
  assert.equal(appPrefRes.json.data.appearanceMode, "dark");
});

test("Travel statistics never count planned destinations, separate mixed currencies, and keep actual distance null", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "comp13-stats-secret",
  });
  const req = makeSampleRequest();
  const aiProvider: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(req) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 10,
          model: "gemini-2.5-flash",
        },
      };
    },
  };
  const mockWeatherFetch = (async () =>
    new Response(
      JSON.stringify({
        elevation: 2050,
        timezone: "Asia/Kolkata",
        daily: {
          time: [req.dates.startDate, req.dates.endDate],
          weather_code: [1, 1],
          temperature_2m_max: [18, 17],
          temperature_2m_min: [10, 9],
          rain_sum: [0, 0],
          snowfall_sum: [0, 0],
          precipitation_probability_max: [10, 10],
          wind_speed_10m_max: [12, 10],
          wind_gusts_10m_max: [18, 16],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;
  const { app, worker } = createApp({
    repository,
    aiProvider,
    weatherProvider: new OpenMeteoWeatherProvider({
      fetchImpl: mockWeatherFetch,
    }),
    env,
    autoProcessJobs: false,
  });

  const authRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "stats@roamai.com" },
  });
  const token = authRes.json.data.token;

  const jobRes = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: req,
  });
  await worker.processNextJob();
  const pollRes = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${jobRes.json.data.jobId}`,
    token,
  });
  const tripId = pollRes.json.data.itineraryId;

  // Before completing trip, planned Manali should NOT count as visited
  const plannedStats = await invokeExpressApp<{ data: TravelStatisticsDTO }>(
    app,
    { method: "GET", path: "/api/itineraries/trips/stats", token }
  );
  assert.equal(plannedStats.status, 200);
  assert.equal(plannedStats.json.data.completedCount, 0);
  assert.equal(plannedStats.json.data.visitedDestinationsCount, 0);
  assert.equal(plannedStats.json.data.recordedTravelDays, 0);
  assert.equal(plannedStats.json.data.actualRecordedDistanceKm, null);

  // Add second USD trip to verify multi-currency expenses stay segregated
  const usdReq = makeSampleRequest({
    requestId: "req-usd-1",
    budget: {
      currency: "USD",
      scope: "total-trip",
      amount: 1200,
      isFlexible: false,
      includesTransport: true,
      includesAccommodation: true,
      accommodationPreference: "comfort",
      totalGroupBudget: 1200,
    },
  });
  const j2 = await invokeExpressApp<{ data: { jobId: string } }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: usdReq,
  });
  await worker.processNextJob();
  const p2 = await invokeExpressApp<{ data: { itineraryId: string } }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${j2.json.data.jobId}`,
    token,
  });
  const usdTripId = p2.json.data.itineraryId;

  // Record 1 INR expense on tripId and 1 USD expense on usdTripId
  const rec1 = await repository.getItineraryById(tripId);
  const rec2 = await repository.getItineraryById(usdTripId);
  assert.ok(rec1 && rec2);
  const fin1 = await repository.getOrInitTripFinanceState(rec1.userId, rec1);
  const fin2 = await repository.getOrInitTripFinanceState(rec2.userId, rec2);
  const exp1 = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${tripId}/expenses`,
    token,
    body: {
      description: "Train ticket",
      categoryId: fin1.categories[0].categoryId,
      amountMinor: 250000,
      paidByParticipantId: fin1.participants[0].participantId,
      splitMethod: "equal",
      participantIds: [fin1.participants[0].participantId],
      expenseDate: "2026-12-01",
    },
  });
  assert.equal(exp1.status, 201);
  const exp2 = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${usdTripId}/expenses`,
    token,
    body: {
      description: "Hotel deposit",
      categoryId: fin2.categories[0].categoryId,
      amountMinor: 15000,
      paidByParticipantId: fin2.participants[0].participantId,
      splitMethod: "equal",
      participantIds: [fin2.participants[0].participantId],
      expenseDate: "2026-12-01",
    },
  });
  assert.equal(exp2.status, 201);

  // Mark one activity completed & complete tripId
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${tripId}/activities/${rec1.itinerary.days[0].activities[0].id}`,
    token,
    body: { status: "completed" },
  });
  const lcRes = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${tripId}/lifecycle`,
    token,
    body: { action: "complete", visitedDestinations: ["Manali"] },
  });
  assert.equal(lcRes.status, 200);

  const finalStats = await invokeExpressApp<{ data: TravelStatisticsDTO }>(app, {
    method: "GET",
    path: "/api/itineraries/trips/stats",
    token,
  });
  assert.equal(finalStats.json.data.completedCount, 1);
  assert.equal(finalStats.json.data.completedActivitiesCount, 1);
  assert.equal(finalStats.json.data.recordedTravelDays, 3);
  assert.deepEqual(finalStats.json.data.visitedDestinations, ["Manali"]);
  assert.equal(finalStats.json.data.hasMixedCurrencies, true);
  assert.deepEqual(
    finalStats.json.data.expensesByCurrency.sort((a, b) =>
      a.currency.localeCompare(b.currency)
    ),
    [
      { currency: "INR", totalMinor: 250000 },
      { currency: "USD", totalMinor: 15000 },
    ]
  );
  assert.equal(finalStats.json.data.actualRecordedDistanceKm, null);
});

test("Sessions, support requests, sanitized data export, and full account deletion with job cancellation", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "comp13-security-secret",
  });
  const req = makeSampleRequest();
  const aiProvider: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(req) as T,
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          latencyMs: 10,
          model: "gemini-2.5-flash",
        },
      };
    },
  };
  const mockWeatherFetch = (async () =>
    new Response(
      JSON.stringify({
        elevation: 2050,
        timezone: "Asia/Kolkata",
        daily: {
          time: [req.dates.startDate, req.dates.endDate],
          weather_code: [1, 1],
          temperature_2m_max: [18, 17],
          temperature_2m_min: [10, 9],
          rain_sum: [0, 0],
          snowfall_sum: [0, 0],
          precipitation_probability_max: [10, 10],
          wind_speed_10m_max: [12, 10],
          wind_gusts_10m_max: [18, 16],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;
  const { app, worker } = createApp({
    repository,
    aiProvider,
    weatherProvider: new OpenMeteoWeatherProvider({
      fetchImpl: mockWeatherFetch,
    }),
    env,
    autoProcessJobs: false,
  });

  // Mint two sessions for owner + intruder
  const s1 = await invokeExpressApp<{
    data: { token: string; sessionId: string };
  }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "sec@roamai.com", deviceLabel: "Pixel 9" },
  });
  const s2 = await invokeExpressApp<{
    data: { token: string; sessionId: string };
  }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "sec@roamai.com", deviceLabel: "Web Browser" },
  });
  const intruder = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "attacker@roamai.com" },
  });

  const tok1 = s1.json.data.token;
  const tok2 = s2.json.data.token;

  const listSess = await invokeExpressApp<{ data: UserSessionDTO[] }>(app, {
    method: "GET",
    path: "/api/security/sessions",
    token: tok2,
  });
  assert.equal(listSess.status, 200);
  assert.equal(listSess.json.data.length, 2);

  // Revoke session 1 -> token 1 immediately fails with 401 while token 2 stays valid
  await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/security/sessions/${s1.json.data.sessionId}`,
    token: tok2,
  });
  const revokedCall = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/profile",
    token: tok1,
  });
  assert.equal(revokedCall.status, 401);

  // Cross-account isolation on sessions
  const intruderRevoke = await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/security/sessions/${s2.json.data.sessionId}`,
    token: intruder.json.data.token,
  });
  assert.equal(intruderRevoke.status, 404);

  // Support ticket submission with attachment + diagnostics
  const tktRes = await invokeExpressApp<{ data: SupportTicketDTO }>(app, {
    method: "POST",
    path: "/api/support/tickets",
    token: tok2,
    body: {
      category: "bug_report",
      subject: "Offline sync question",
      description: "Testing support request storage with diagnostics attached.",
      attachmentMimeType: "image/png",
      attachmentBase64: VALID_PNG_BASE64,
      attachmentName: "screen.png",
      diagnosticsIncluded: true,
      diagnosticsSummary: { appVersion: "1.0.0", platform: "android" },
    },
  });
  assert.equal(tktRes.status, 201);
  assert.equal(tktRes.json.data.status, "submitted");

  // Create itinerary & queued job before export + deletion
  const completedJob = await invokeExpressApp<{ data: { jobId: string } }>(
    app,
    {
      method: "POST",
      path: "/api/itineraries/generate",
      token: tok2,
      body: req,
    }
  );
  await worker.processNextJob();
  const completedPoll = await invokeExpressApp<{
    data: { itineraryId: string };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${completedJob.json.data.jobId}`,
    token: tok2,
  });
  assert.ok(completedPoll.json.data.itineraryId);

  // Generate and download personal data export
  const exportRes = await invokeExpressApp<{
    data: { exportRequest: DataExportRequestDTO };
  }>(app, {
    method: "POST",
    path: "/api/privacy/export",
    token: tok2,
  });
  assert.equal(exportRes.status, 201);
  const { exportId, downloadToken } = exportRes.json.data.exportRequest;
  assert.ok(downloadToken);

  const dlRes = await invokeExpressApp<Record<string, unknown>>(app, {
    method: "GET",
    path: `/api/privacy/export/${exportId}/download?token=${encodeURIComponent(
      downloadToken!
    )}`,
    token: tok2,
  });
  assert.equal(dlRes.status, 200);
  const serializedExport = JSON.stringify(dlRes.json);
  assert.match(serializedExport, /"trips"/);
  assert.match(serializedExport, /"supportTickets"/);
  assert.equal(serializedExport.includes("emailVerificationHash"), false);
  assert.equal(serializedExport.includes("passwordHash"), false);

  // Queue another background job with distinct dates to prove account deletion cancels pending jobs and prevents recreation
  const baseReq = makeSampleRequest();
  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: tok2,
    body: makeSampleRequest({
      requestId: "req-pending-before-del",
      dates: { ...baseReq.dates, endDate: "2026-12-11", computedDays: 2 },
    }),
  });

  // Wrong confirmation email rejected
  const badDel = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/privacy/delete-account",
    token: tok2,
    body: { confirmEmail: "wrong@roamai.com", confirmPhrase: "DELETE" },
  });
  assert.equal(badDel.status, 403);

  // Confirmed deletion
  const delRes = await invokeExpressApp<{ data: AccountDeletionResultDTO }>(
    app,
    {
      method: "POST",
      path: "/api/privacy/delete-account",
      token: tok2,
      body: { confirmEmail: "sec@roamai.com", confirmPhrase: "DELETE" },
    }
  );
  assert.equal(delRes.status, 200);
  assert.equal(delRes.json.data.status, "completed");
  assert.equal(delRes.json.data.deletedCounts.itineraries, 1);
  assert.equal(delRes.json.data.deletedCounts.jobsCancelled, 1);

  // Token is immediately rejected after deletion
  const postDelCall = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/profile",
    token: tok2,
  });
  assert.equal(postDelCall.status, 401);

  // Worker tick must not recreate deleted user trips
  await worker.processNextJob();
  const remainingTrips = await repository.listItinerariesByUser("sec_roamai.com");
  assert.equal(remainingTrips.length, 0);

  // Re-login attempt for deleted account is rejected
  const relogin = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "sec@roamai.com" },
  });
  assert.equal(relogin.status, 403);
});
