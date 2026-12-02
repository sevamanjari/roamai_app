import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

test("mobile source files never contain GEMINI_API_KEY or backend AI secrets", () => {
  const mobileRoot = path.resolve(process.cwd(), "..", "src");
  const files: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
    }
  }
  walk(mobileRoot);

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(
      content.includes("GEMINI_API_KEY"),
      false,
      `Mobile file ${file} must never reference GEMINI_API_KEY`
    );
    assert.equal(
      /AIza[0-9A-Za-z\-_]{20,}/.test(content),
      false,
      `Mobile file ${file} must never contain an API key`
    );
  }
});

test("mobile API contract supports token exchange, job polling progression, and 404/error payloads", async () => {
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
          latencyMs: 40,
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

  const tokenRes = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "test@roamai.com", isGuest: false },
  });
  assert.equal(tokenRes.status, 200);
  const token = tokenRes.json.data.token;

  const jobRes = await invokeExpressApp<{
    data: { jobId: string; status: string };
  }>(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    headers: {
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": "mobile-test-idem-1",
    },
    body: sampleReq,
  });
  assert.equal(jobRes.status, 202);
  assert.equal(jobRes.json.data.status, "queued");

  await worker.processNextJob();

  const completedPoll = await invokeExpressApp<{
    data: { status: string; itineraryId: string };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/jobs/${jobRes.json.data.jobId}`,
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(completedPoll.json.data.status, "completed");

  const fetched = await invokeExpressApp<{
    data: { itinerary: { totalDurationDays: number } };
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${completedPoll.json.data.itineraryId}`,
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.json.data.itinerary.totalDurationDays, 3);

  const missing = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "GET",
    path: "/api/itineraries/nonexistent-id",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, "ITINERARY_NOT_FOUND");
});
