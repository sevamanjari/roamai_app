import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import type { UserProfileDTO } from "../src/types/shared.js";
import { invokeExpressApp } from "./fixtures.js";

test("Real auth: register, login, change-password, and passwordHash privacy", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "auth-step1-test-secret",
  });
  const { app } = createApp({ repository, env, autoProcessJobs: false });

  // 1. Register password account
  const regRes = await invokeExpressApp<{
    success: boolean;
    data: {
      token: string;
      userId: string;
      user: { name: string; email: string; hasPassword: boolean };
    };
  }>(app, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Aarav Verma",
      email: "aarav@roamai.com",
      password: "StrongPass!123",
    },
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.json.data.user.hasPassword, true);
  assert.ok(regRes.json.data.token);

  // 2. Reject duplicate registration
  const dupRes = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Duplicate",
      email: "aarav@roamai.com",
      password: "AnotherPass!123",
    },
  });
  assert.equal(dupRes.status, 409);

  // 3. Profile response never leaks passwordHash
  const profileRes = await invokeExpressApp<{ data: UserProfileDTO }>(app, {
    method: "GET",
    path: "/api/profile",
    token: regRes.json.data.token,
  });
  assert.equal(profileRes.status, 200);
  assert.equal(profileRes.json.data.authMethod, "password");
  assert.equal(profileRes.json.data.hasPassword, true);
  assert.equal(
    "passwordHash" in (profileRes.json.data as unknown as Record<string, unknown>),
    false
  );

  // 4. Reject invalid password on login
  const badLogin = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/login",
    body: { email: "aarav@roamai.com", password: "wrong-password" },
  });
  assert.equal(badLogin.status, 401);

  // 5. Valid login succeeds
  const goodLogin = await invokeExpressApp<{
    data: { token: string; user: { email: string } };
  }>(app, {
    method: "POST",
    path: "/api/auth/login",
    body: { email: "aarav@roamai.com", password: "StrongPass!123" },
  });
  assert.equal(goodLogin.status, 200);
  assert.equal(goodLogin.json.data.user.email, "aarav@roamai.com");

  // 6. Change password rejects wrong currentPassword and accepts valid update
  const badChange = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/change-password",
    token: goodLogin.json.data.token,
    body: { currentPassword: "wrong", newPassword: "NewStrongPass!456" },
  });
  assert.equal(badChange.status, 401);

  const okChange = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/change-password",
    token: goodLogin.json.data.token,
    body: {
      currentPassword: "StrongPass!123",
      newPassword: "NewStrongPass!456",
    },
  });
  assert.equal(okChange.status, 200);

  const loginAfterChange = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/auth/login",
    body: { email: "aarav@roamai.com", password: "NewStrongPass!456" },
  });
  assert.equal(loginAfterChange.status, 200);
});

test("Password reset revokes prior sessions and production blocks direct non-guest token issuance", async () => {
  const repository = new InMemoryPlannerRepository();
  const devEnv = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "auth-step1-reset-secret",
  });
  const devApp = createApp({ repository, env: devEnv, autoProcessJobs: false }).app;

  const reg = await invokeExpressApp<{ data: { token: string } }>(devApp, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Meera Nair",
      email: "meera@roamai.com",
      password: "InitialPassword1!",
    },
  });
  const oldToken = reg.json.data.token;

  const resetReq = await invokeExpressApp<{
    data: { accepted: boolean; previewResetCode?: string };
  }>(devApp, {
    method: "POST",
    path: "/api/auth/password-reset/request",
    body: { email: "meera@roamai.com" },
  });
  assert.equal(resetReq.status, 200);
  assert.ok(resetReq.json.data.previewResetCode);

  const resetConfirm = await invokeExpressApp(devApp, {
    method: "POST",
    path: "/api/auth/password-reset/confirm",
    body: {
      email: "meera@roamai.com",
      resetCode: resetReq.json.data.previewResetCode,
      newPassword: "ResetPassword2@",
    },
  });
  assert.equal(resetConfirm.status, 200);

  // Old session must now be rejected
  const staleProfile = await invokeExpressApp(devApp, {
    method: "GET",
    path: "/api/profile",
    token: oldToken,
  });
  assert.equal(staleProfile.status, 401);

  // Production environment check
  const prodEnv = loadEnvConfig({
    NODE_ENV: "production",
    AUTH_TOKEN_SECRET: "prod-secret-min-32-chars-value-here",
  });
  const prodApp = createApp({
    repository,
    env: prodEnv,
    autoProcessJobs: false,
  }).app;

  const blockedToken = await invokeExpressApp(prodApp, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "meera@roamai.com", isGuest: false },
  });
  assert.equal(blockedToken.status, 403);

  const allowedGuest = await invokeExpressApp<{ data: { token: string } }>(
    prodApp,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "guest@roamai.local", isGuest: true },
    }
  );
  assert.equal(allowedGuest.status, 200);
  assert.ok(allowedGuest.json.data.token);
});

