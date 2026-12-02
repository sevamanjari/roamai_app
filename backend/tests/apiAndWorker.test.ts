import assert from "node:assert/strict";
import test from "node:test";
import type { AIProvider, GenerateStructuredParams } from "../src/ai/aiProvider.js";
import { GeminiAIError } from "../src/ai/geminiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { defaultTravelContextProviders } from "../src/providers/travelContextProviders.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import { ItineraryJobWorker } from "../src/services/itineraryJobWorker.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

async function issueToken(
  app: ReturnType<typeof createApp>["app"],
  email: string
): Promise<string> {
  const res = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email },
  });
  return res.json.data.token;
}

test("POST /api/ai/discover returns recommendations, enforces rate limits and daily limits", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    AI_DAILY_GENERATION_LIMIT: "2",
    AI_RATE_LIMIT_MAX_REQUESTS: "3",
    AI_RATE_LIMIT_WINDOW_MS: "60000",
  });

  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: {
          recommendations: [
            {
              id: "manali",
              name: "Manali",
              stateOrRegion: "Himachal Pradesh",
              region: "North India",
              country: "India",
              overview: "Himalayan valley destination.",
              reasons: ["Matches mountain interests"],
              recommendedDuration: { minDays: 3, maxDays: 5, label: "3–5 days" },
              estimatedBudgetRange: {
                currency: "INR",
                minPerPerson: 8000,
                maxPerPerson: 14000,
                assumptions: ["Mid-range stay"],
              },
              relevantInterests: ["Mountains"],
              travelConsiderations: ["Carry warm layers"],
            },
            {
              id: "mussoorie",
              name: "Mussoorie",
              stateOrRegion: "Uttarakhand",
              region: "North India",
              country: "India",
              overview: "Hill station near Dehradun.",
              reasons: ["Short drive from Delhi"],
              recommendedDuration: { minDays: 2, maxDays: 4, label: "2–4 days" },
              estimatedBudgetRange: {
                currency: "INR",
                minPerPerson: 7000,
                maxPerPerson: 12000,
                assumptions: ["2-3 star stay"],
              },
              relevantInterests: ["Nature"],
              travelConsiderations: ["Avoid peak weekend traffic"],
            },
            {
              id: "rishikesh",
              name: "Rishikesh",
              stateOrRegion: "Uttarakhand",
              region: "North India",
              country: "India",
              overview: "Riverside adventure and yoga town.",
              reasons: ["Easy weekend road trip"],
              recommendedDuration: { minDays: 2, maxDays: 3, label: "2–3 days" },
              estimatedBudgetRange: {
                currency: "INR",
                minPerPerson: 5000,
                maxPerPerson: 9000,
                assumptions: ["Local guesthouses"],
              },
              relevantInterests: ["Adventure"],
              travelConsiderations: ["Rafting seasonal"],
            },
          ],
          assumptions: ["Estimated local expenses only"],
          limitations: ["No live weather"],
        } as T,
        usage: {
          inputTokens: 300,
          outputTokens: 450,
          latencyMs: 120,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app } = createApp({ repository, aiProvider: mockAI, env });

  const unauth = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/ai/discover",
    body: {},
  });
  assert.equal(unauth.status, 401);

  const token = await issueToken(app, "alice@roamai.com");
  const body = {
    origin: makeSampleRequest().origin,
    durationDays: 3,
    preferredMonth: "Nov",
    budget: { currency: "INR", totalGroupBudget: 30000, perPersonBudget: 15000 },
    interests: ["Mountains"],
    transportMode: "car",
    travellers: { type: "couple", adults: 2, children: 0, seniors: 0 },
  };

  const r1 = await invokeExpressApp<{
    data: { recommendations: { name: string }[] };
  }>(app, {
    method: "POST",
    path: "/api/ai/discover",
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.json.data.recommendations.length, 3);

  const r2 = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/ai/discover",
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  assert.equal(r2.status, 200);

  // 3rd call hits daily limit (limit = 2)
  const r3 = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: "/api/ai/discover",
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  assert.equal(r3.status, 429);
  assert.equal(r3.json.error.code, "DAILY_LIMIT_EXCEEDED");

  // 4th call hits sliding-window per-user rate limit (maxRequests = 3)
  const r4 = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: "/api/ai/discover",
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  assert.equal(r4.status, 429);
  assert.equal(r4.json.error.code, "RATE_LIMIT_EXCEEDED");
});

test("itinerary generation handles duplicate requests, corrective AI retry, ownership isolation, and delete", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
  });

  const sampleReq = makeSampleRequest();
  let callCount = 0;

  const correctiveMockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>(_params: GenerateStructuredParams) {
      callCount += 1;
      if (callCount === 1) {
        const invalid = makeValidRawItinerary(sampleReq);
        invalid.totalDurationDays = 99;
        return {
          data: invalid as T,
          usage: {
            inputTokens: 200,
            outputTokens: 200,
            latencyMs: 50,
            model: "gemini-2.5-flash",
          },
        };
      }
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 250,
          outputTokens: 500,
          latencyMs: 80,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app } = createApp({
    repository,
    aiProvider: correctiveMockAI,
    env,
    autoProcessJobs: false,
  });

  const aliceToken = await issueToken(app, "alice@roamai.com");
  const bobToken = await issueToken(app, "bob@roamai.com");

  const res1 = await invokeExpressApp<{
    duplicate: boolean;
    data: { jobId: string; status: string };
  }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    headers: {
      Authorization: `Bearer ${aliceToken}`,
      "Idempotency-Key": "idem-key-1",
    },
    body: sampleReq,
  });
  assert.equal(res1.status, 202);
  assert.equal(res1.json.duplicate, false);
  assert.equal(res1.json.data.status, "queued");

  const resDupKey = await invokeExpressApp<{
    duplicate: boolean;
    data: { jobId: string };
  }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    headers: {
      Authorization: `Bearer ${aliceToken}`,
      "Idempotency-Key": "idem-key-1",
    },
    body: sampleReq,
  });
  assert.equal(resDupKey.json.duplicate, true);
  assert.equal(resDupKey.json.data.jobId, res1.json.data.jobId);

  const resDupHash = await invokeExpressApp<{
    duplicate: boolean;
    data: { jobId: string };
  }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: { ...sampleReq, requestId: "req-different-id" },
  });
  assert.equal(resDupHash.json.duplicate, true);
  assert.equal(resDupHash.json.data.jobId, res1.json.data.jobId);

  const worker = new ItineraryJobWorker({
    repository,
    aiProvider: correctiveMockAI,
    contextProviders: defaultTravelContextProviders,
    leaseDurationMs: 60000,
  });
  const processed = await worker.processNextJob();
  assert.equal(processed, true);
  assert.equal(callCount, 2);

  const jobRes = await invokeExpressApp<{
    data: { status: string; itineraryId: string };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${res1.json.data.jobId}`,
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert.equal(jobRes.json.data.status, "completed");
  assert.ok(jobRes.json.data.itineraryId);

  const bobJobRes = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${res1.json.data.jobId}`,
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(bobJobRes.status, 403);

  const bobItinRes = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${jobRes.json.data.itineraryId}`,
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(bobItinRes.status, 403);

  const bobDelRes = await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/itineraries/${jobRes.json.data.itineraryId}`,
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(bobDelRes.status, 403);

  const listRes = await invokeExpressApp<{ data: { id: string }[] }>(app, {
    method: "GET",
    path: "/api/itineraries",
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert.equal(listRes.json.data.length, 1);

  const delRes = await invokeExpressApp(app, {
    method: "DELETE",
    path: `/api/itineraries/${jobRes.json.data.itineraryId}`,
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert.equal(delRes.status, 200);
});

test("worker recovers expired-lease jobs and failed jobs can be retried via API", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    AI_MAX_RETRIES: "2",
  });

  const sampleReq = makeSampleRequest();
  let failOnce = true;

  const flakyAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      if (failOnce) {
        failOnce = false;
        throw new GeminiAIError("AI_TIMEOUT", "Request timed out", true);
      }
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 150,
          outputTokens: 400,
          latencyMs: 60,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const crashedJob = await repository.createJob({
    jobId: "job-crashed-1",
    userId: "alice_roamai.com",
    requestHash: "hash-crashed",
    tripRequest: sampleReq,
    maxAttempts: 3,
  });
  const stored = repository.jobs.get(crashedJob.jobId)!;
  stored.status = "generating";
  stored.lockedBy = "dead-worker";
  stored.leaseExpiresAt = new Date(Date.now() - 5000);
  stored.attempt = 1;

  const recoveryWorker = new ItineraryJobWorker({
    repository,
    aiProvider: flakyAI,
    contextProviders: defaultTravelContextProviders,
    leaseDurationMs: 60000,
  });
  const recovered = await recoveryWorker.processNextJob();
  assert.equal(recovered, true);

  const afterFail = await repository.getJobById(crashedJob.jobId);
  assert.equal(afterFail?.status, "failed");
  assert.equal(afterFail?.error?.code, "AI_TIMEOUT");

  const { app } = createApp({
    repository,
    aiProvider: flakyAI,
    env,
    autoProcessJobs: false,
  });
  const aliceToken = await issueToken(app, "alice@roamai.com");

  const retryRes = await invokeExpressApp<{ data: { status: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/jobs/${crashedJob.jobId}/retry`,
    headers: { Authorization: `Bearer ${aliceToken}` },
  });
  assert.equal(retryRes.status, 202);
  assert.equal(retryRes.json.data.status, "queued");

  await recoveryWorker.processNextJob();
  const completedJob = await repository.getJobById(crashedJob.jobId);
  assert.equal(completedJob?.status, "completed");
  assert.ok(completedJob?.itineraryId);
});
