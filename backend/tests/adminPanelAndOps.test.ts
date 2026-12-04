import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryAdminRepository } from "../src/repositories/adminRepository.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import { hashPassword } from "../src/utils/crypto.js";
import { invokeExpressApp, makeSampleRequest } from "./fixtures.js";

async function setupAdminHarness() {
  const repository = new InMemoryPlannerRepository();
  const adminRepository = new InMemoryAdminRepository(repository);
  await adminRepository.ensureDefaultSeedData();

  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "mobile-test-secret",
    ADMIN_TOKEN_SECRET: "admin-test-secret-0123456789abcdef",
  });

  // Seed initial Super Admin via repository provisioning (no hardcoded credentials in app code)
  const superAdminPass = "SuperAdmin#Test123!";
  await adminRepository.createAdminAccount({
    adminId: "admin-super-1",
    email: "super@roamai-ops.test",
    name: "Chief Operator",
    passwordHash: await hashPassword(superAdminPass),
    roleSlug: "super_admin",
    extraPermissions: [],
  });

  // Seed Read-only Analyst
  const analystPass = "Analyst#Test123!";
  await adminRepository.createAdminAccount({
    adminId: "admin-analyst-1",
    email: "analyst@roamai-ops.test",
    name: "Read Only Analyst",
    passwordHash: await hashPassword(analystPass),
    roleSlug: "readonly_analyst",
    extraPermissions: [],
  });

  let pushSendCalls = 0;
  const lastEmailOtpByRecipient = new Map<string, string>();
  const { app } = createApp({
    repository,
    adminRepository,
    env,
    autoProcessJobs: false,
    pushSender: async (msgs) => {
      pushSendCalls += msgs.length;
      return { invalidTokens: [] };
    },
    emailSender: async (payload) => {
      lastEmailOtpByRecipient.set(payload.toEmail.toLowerCase(), payload.code);
    },
  });

  return {
    app,
    repository,
    adminRepository,
    superAdminPass,
    analystPass,
    getPushSendCalls: () => pushSendCalls,
    getLastEmailOtp: (email: string) =>
      lastEmailOtpByRecipient.get(email.toLowerCase()) || "",
  };
}

async function loginAdminWithMfa(
  app: ReturnType<typeof createApp>["app"],
  email: string,
  password: string,
  getLastEmailOtp: (email: string) => string
): Promise<{ token: string; sessionId: string }> {
  const loginRes = await invokeExpressApp<{
    success: boolean;
    data: {
      mfaRequired: boolean;
      mfaMethod: string;
      maskedEmail: string;
      token: string;
      sessionId: string;
    };
  }>(app, {
    method: "POST",
    path: "/api/admin/auth/login",
    body: { email, password, deviceLabel: "Test Runner" },
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.json.data.mfaRequired, true);
  assert.equal(loginRes.json.data.mfaMethod, "email");
  assert.ok(loginRes.json.data.maskedEmail.includes("@"));

  const firstCode = getLastEmailOtp(email);
  assert.match(firstCode, /^\d{6}$/);

  // MFA-pending token must not grant full admin access yet
  const unverifiedAccess = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/admin/dashboard",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
  });
  assert.equal(unverifiedAccess.status, 403);

  // Wrong code is rejected
  const badVerify = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/verify",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
    body: { code: firstCode === "000000" ? "111111" : "000000" },
  });
  assert.equal(badVerify.status, 401);

  // Resend issues a fresh OTP email
  const resendRes = await invokeExpressApp<{
    success: boolean;
    data: { sent: boolean; maskedEmail: string };
  }>(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/resend",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
  });
  assert.equal(resendRes.status, 200);
  assert.equal(resendRes.json.data.sent, true);

  const freshCode = getLastEmailOtp(email);
  assert.match(freshCode, /^\d{6}$/);

  const verifyRes = await invokeExpressApp<{
    success: boolean;
    data: { token: string; sessionId: string };
  }>(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/verify",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
    body: { code: freshCode },
  });
  assert.equal(verifyRes.status, 200);

  return {
    token: verifyRes.json.data.token,
    sessionId: verifyRes.json.data.sessionId,
  };
}

test("Component 14: Admin Auth, MFA, Mobile Token Isolation, RBAC, Privilege Escalation & Last Super Admin Guard", async () => {
  const { app, getLastEmailOtp } = await setupAdminHarness();

  // 1. Public admin signup does not exist
  const signupRes = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/admin/auth/register",
    body: { email: "attacker@example.com", password: "Password123!" },
  });
  assert.equal(signupRes.status, 404);

  // 2. Mobile user JWT is strictly rejected on admin endpoints
  const mobileReg = await invokeExpressApp<{
    data: { token: string; userId: string };
  }>(app, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Mobile User",
      email: "traveler@roamai.com",
      password: "UserPass!123",
    },
  });
  assert.equal(mobileReg.status, 201);
  const mobileToken = mobileReg.json.data.token;

  const mobileOnAdmin = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/admin/dashboard",
    headers: { Authorization: `Bearer ${mobileToken}` },
  });
  assert.equal(mobileOnAdmin.status, 401);

  // 3. Super Admin Email 2FA verify
  const superAuth = await loginAdminWithMfa(
    app,
    "super@roamai-ops.test",
    "SuperAdmin#Test123!",
    getLastEmailOtp
  );

  // 4. Last active Super Admin cannot be demoted or deactivated
  const demoteLastSuper = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: "/api/admin/accounts/admin-super-1",
      headers: { Authorization: `Bearer ${superAuth.token}` },
      body: {
        roleSlug: "operations_manager",
        isActive: false,
        reason: "Attempt to demote last super admin",
      },
    }
  );
  assert.equal(demoteLastSuper.status, 409);
  assert.equal(demoteLastSuper.json.error.code, "LAST_SUPER_ADMIN_PROTECTED");

  // 5. Read-only Analyst can read dashboard, cannot mutate config or roles, and cannot escalate privileges
  const analystAuth = await loginAdminWithMfa(
    app,
    "analyst@roamai-ops.test",
    "Analyst#Test123!",
    getLastEmailOtp
  );
  const analystDash = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/admin/dashboard?rangeDays=30",
    headers: { Authorization: `Bearer ${analystAuth.token}` },
  });
  assert.equal(analystDash.status, 200);

  const analystConfigWrite = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: "/api/admin/config",
      headers: { Authorization: `Bearer ${analystAuth.token}` },
      body: { maintenanceMode: true, changeNote: "Unauthorized write" },
    }
  );
  assert.equal(analystConfigWrite.status, 403);
  assert.equal(analystConfigWrite.json.error.code, "ADMIN_FORBIDDEN");

  // Even if given admin:roles:manage, escalation beyond own permissions is blocked on role update
  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/admin/accounts",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      email: "submanager@roamai-ops.test",
      name: "Sub Manager",
      password: "SubManager#123!",
      roleSlug: "support_executive",
      extraPermissions: ["admin:roles:manage"],
    },
  });
  const subAuth = await loginAdminWithMfa(
    app,
    "submanager@roamai-ops.test",
    "SubManager#123!",
    getLastEmailOtp
  );
  const escalateAttempt = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "PATCH",
      path: "/api/admin/roles/support_executive/permissions",
      headers: { Authorization: `Bearer ${subAuth.token}` },
      body: {
        permissions: ["admin:config:write"],
        reason: "Attempt privilege escalation",
      },
    }
  );
  assert.equal(escalateAttempt.status, 403);
  assert.equal(escalateAttempt.json.error.code, "PRIVILEGE_ESCALATION_DENIED");
});

test("Component 14: User Suspension, Usage Limit Overrides, Job Retry & Support Note Isolation", async () => {
  const { app, repository, getLastEmailOtp } = await setupAdminHarness();
  const superAuth = await loginAdminWithMfa(
    app,
    "super@roamai-ops.test",
    "SuperAdmin#Test123!",
    getLastEmailOtp
  );

  // Register mobile user & submit support ticket
  const reg = await invokeExpressApp<{
    data: { token: string; userId: string };
  }>(app, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Priya Nair",
      email: "priya@roamai.com",
      password: "PriyaPass!123",
    },
  });
  assert.equal(reg.status, 201);
  const userToken = reg.json.data.token;
  const userId = reg.json.data.userId;

  const ticketRes = await invokeExpressApp<{ data: { ticketId: string } }>(app, {
    method: "POST",
    path: "/api/support/tickets",
    headers: { Authorization: `Bearer ${userToken}` },
    body: {
      category: "trip_issue",
      subject: "Need itinerary help",
      description: "Unable to adjust day 2 transport mode.",
    },
  });
  assert.equal(ticketRes.status, 201);
  const ticketId = ticketRes.json.data.ticketId;

  // Admin updates ticket with public reply AND private internal note
  const adminTicketUpdate = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/admin/support/tickets/${ticketId}`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      status: "in_review",
      priority: "high",
      replyMessage: "We are reviewing your route constraints now.",
      internalNote: "PRIVATE: User hit geo fallback limit twice.",
    },
  });
  assert.equal(adminTicketUpdate.status, 200);

  // Mobile user sees public reply, NEVER sees internalNotes
  const userTicketList = await invokeExpressApp<{
    data: { ticketId: string; replies?: { body: string }[]; internalNotes?: unknown }[];
  }>(app, {
    method: "GET",
    path: "/api/support/tickets",
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(userTicketList.status, 200);
  assert.equal(userTicketList.json.data[0].replies?.length, 1);
  assert.equal(
    userTicketList.json.data[0].replies?.[0].body,
    "We are reviewing your route constraints now."
  );
  assert.equal(userTicketList.json.data[0].internalNotes, undefined);

  // Override per-user daily generation limit to 0 -> blocked immediately
  const limitRes = await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/admin/users/${userId}/limits`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      dailyGenerationLimit: 0,
      dailyAssistantLimit: 5,
      reason: "Throttle abusive generation retries",
    },
  });
  assert.equal(limitRes.status, 200);

  const blockedAi = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: "/api/ai/discover",
    headers: { Authorization: `Bearer ${userToken}` },
    body: {
      origin: makeSampleRequest().origin,
      durationDays: 3,
      preferredMonth: "Nov",
      budget: { currency: "INR", totalGroupBudget: 30000, perPersonBudget: 15000 },
      interests: ["Mountains"],
      transportMode: "car",
      travellers: { type: "couple", adults: 2, children: 0, seniors: 0 },
    },
  });
  assert.equal(blockedAi.status, 429);
  assert.equal(blockedAi.json.error.code, "DAILY_LIMIT_EXCEEDED");

  // Failed generation job retry via admin endpoint
  const job = await repository.createJob({
    jobId: "job-failed-admin-retry-1",
    userId,
    requestHash: "hash-failed-job-1",
    tripRequest: makeSampleRequest(),
    maxAttempts: 3,
  });
  const claimed = await repository.claimNextAvailableJob("test-w", 10000);
  if (claimed) {
    await repository.updateJobProgress(claimed.jobId, "test-w", {
      status: "failed",
      stageLabel: "AI timed out",
      error: { code: "AI_TIMEOUT", message: "Timed out", retryable: true },
    });
  }
  const retryRes = await invokeExpressApp<{ data: { status: string } }>(app, {
    method: "POST",
    path: `/api/admin/jobs/${job.jobId}/retry`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });
  assert.equal(retryRes.status, 202);
  assert.equal(retryRes.json.data.status, "queued");

  // Suspend user -> revokes mobile sessions & blocks protected calls
  const suspendRes = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/admin/users/${userId}/suspend`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: { reason: "Repeated policy violation during testing" },
  });
  assert.equal(suspendRes.status, 200);

  const suspendedCall = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/profile",
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(suspendedCall.status, 401);

  const suspendedLogin = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/login",
      body: { email: "priya@roamai.com", password: "PriyaPass!123" },
    }
  );
  assert.equal(suspendedLogin.status, 403);
  assert.equal(suspendedLogin.json.error.code, "ACCOUNT_SUSPENDED");

  // Restore user -> account active again
  const restoreRes = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/admin/users/${userId}/restore`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: { reason: "Issue resolved with user" },
  });
  assert.equal(restoreRes.status, 200);
});

test("Component 14: Destination CMS, Prompt Versioning/Rollback, Cost Controls, Config Rollback, Analytics & Notifications", async () => {
  const { app, adminRepository, getPushSendCalls, getLastEmailOtp } =
    await setupAdminHarness();
  const superAuth = await loginAdminWithMfa(
    app,
    "super@roamai-ops.test",
    "SuperAdmin#Test123!",
    getLastEmailOtp
  );

  // 1. Destination CMS draft -> publish -> public Explore endpoint
  const createDest = await invokeExpressApp<{ data: { id: string; status: string } }>(
    app,
    {
      method: "POST",
      path: "/api/admin/destinations",
      headers: { Authorization: `Bearer ${superAuth.token}` },
      body: {
        id: "spiti-valley",
        name: "Spiti Valley",
        cities: ["Kaza", "Key"],
        stateOrRegion: "Himachal Pradesh",
        region: "North India",
        country: "India",
        shortDescription:
          "High-altitude cold desert mountain valley known for monasteries and dramatic passes.",
        categories: ["Mountains", "Adventure"],
        recommendedMonths: ["Jun", "Jul", "Aug", "Sep"],
        recommendedDuration: { minDays: 6, maxDays: 9, label: "6-9 Days" },
        coordinates: { latitude: 32.2266, longitude: 78.0349 },
        majorAttractions: ["Key Monastery", "Chandratal Lake"],
        isFeatured: true,
        displayPriority: 5,
      },
    }
  );
  assert.equal(createDest.status, 201);
  assert.equal(createDest.json.data.status, "draft");

  // Draft should NOT appear in public /api/destinations
  const exploreBefore = await invokeExpressApp<{
    data: { items: { id: string }[] };
  }>(app, { method: "GET", path: "/api/destinations" });
  assert.equal(
    exploreBefore.json.data.items.some((d) => d.id === "spiti-valley"),
    false
  );

  // Publish destination -> appears in /api/destinations
  const pubDest = await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/admin/destinations/spiti-valley/status",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: { status: "published", reason: "Verified coordinates and attractions" },
  });
  assert.equal(pubDest.status, 200);

  const exploreAfter = await invokeExpressApp<{
    data: { items: { id: string }[] };
  }>(app, { method: "GET", path: "/api/destinations" });
  assert.equal(
    exploreAfter.json.data.items.some((d) => d.id === "spiti-valley"),
    true
  );

  // 2. Prompt versioning, dry-run test, publish & rollback
  const initialPrompts = await invokeExpressApp<{
    data: { promptId: string; feature: string; status: string }[];
  }>(app, {
    method: "GET",
    path: "/api/admin/prompts?feature=itinerary",
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });
  const basePromptId = initialPrompts.json.data[0].promptId;

  const draftPrompt = await invokeExpressApp<{
    data: { promptId: string; immutableSecurityNotice: string };
  }>(app, {
    method: "POST",
    path: "/api/admin/prompts",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      feature: "itinerary",
      version: "v2.5.0",
      title: "Pacing Refined",
      editableGuidance:
        "Prefer realistic mid-day buffer breaks on mountain highways.",
      changeNote: "Add mountain highway buffer guidance",
    },
  });
  assert.equal(draftPrompt.status, 201);
  assert.ok(draftPrompt.json.data.immutableSecurityNotice.length > 10);

  const testPrompt = await invokeExpressApp<{ data: { schemaValid: boolean; dryRunOnly: boolean } }>(
    app,
    {
      method: "POST",
      path: `/api/admin/prompts/${draftPrompt.json.data.promptId}/test`,
      headers: { Authorization: `Bearer ${superAuth.token}` },
    }
  );
  assert.equal(testPrompt.status, 200);
  assert.equal(testPrompt.json.data.schemaValid, true);
  assert.equal(testPrompt.json.data.dryRunOnly, true);

  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/admin/prompts/${draftPrompt.json.data.promptId}/publish`,
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });

  const rollbackPromptRes = await invokeExpressApp<{
    data: { promptId: string };
  }>(app, {
    method: "POST",
    path: "/api/admin/prompts/itinerary/rollback",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: { targetPromptId: basePromptId },
  });
  assert.equal(rollbackPromptRes.status, 200);
  assert.equal(rollbackPromptRes.json.data.promptId, basePromptId);

  // 3. Usage calculation, Invoice reconciliation & Emergency AI disable switch
  await adminRepository.recordProviderUsage({
    provider: "gemini",
    service: "ai",
    feature: "generate",
    userId: "user-1",
    inputTokens: 1_000_000,
    outputTokens: 500_000,
    status: "success",
    latencyMs: 920,
  });

  const usageRes = await invokeExpressApp<{
    data: { spendTotals: { dailySpendUsd: number } };
  }>(app, {
    method: "GET",
    path: "/api/admin/usage",
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });
  assert.equal(usageRes.status, 200);
  assert.ok(usageRes.json.data.spendTotals.dailySpendUsd > 0);

  const invoiceRes = await invokeExpressApp<{
    data: { varianceUsd: number | null };
  }>(app, {
    method: "POST",
    path: "/api/admin/invoices",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      provider: "gemini",
      billingPeriod: new Date().toISOString().slice(0, 7),
      actualBilledUsd: 1.5,
      invoiceReference: "INV-2026-01",
      notes: "Monthly check",
    },
  });
  assert.equal(invoiceRes.status, 201);
  assert.equal(typeof invoiceRes.json.data.varianceUsd, "number");

  // Emergency AI kill switch blocks new AI calls while /api/itineraries read still works
  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/admin/cost-controls",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      emergencyAiDisabled: true,
      emergencyDisableReason: "Emergency spend cap triggered",
      reason: "Verify kill switch blocks AI cleanly",
    },
  });

  const userReg = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      name: "Kabir Sen",
      email: "kabir@roamai.com",
      password: "KabirPass!123",
    },
  });
  const userToken = userReg.json.data.token;

  const killedDiscover = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "POST",
      path: "/api/ai/discover",
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        origin: makeSampleRequest().origin,
        durationDays: 3,
        preferredMonth: "Nov",
        budget: { currency: "INR", totalGroupBudget: 30000, perPersonBudget: 15000 },
        interests: ["Mountains"],
        transportMode: "car",
        travellers: { type: "couple", adults: 2, children: 0, seniors: 0 },
      },
    }
  );
  assert.equal(killedDiscover.status, 503);
  assert.equal(killedDiscover.json.error.code, "AI_TEMPORARILY_DISABLED");

  const existingTripsRead = await invokeExpressApp(app, {
    method: "GET",
    path: "/api/itineraries",
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(existingTripsRead.status, 200);

  // 4. Privacy-safe consent-gated analytics
  const optedOutAnalytics = await invokeExpressApp<{
    data: { recorded: boolean; reason: string };
  }>(app, {
    method: "POST",
    path: "/api/analytics/events",
    headers: { Authorization: `Bearer ${userToken}` },
    body: { eventName: "trip_saved", metadata: { source: "test" } },
  });
  assert.equal(optedOutAnalytics.status, 200);
  assert.equal(optedOutAnalytics.json.data.recorded, false);

  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/preferences/privacy",
    headers: { Authorization: `Bearer ${userToken}` },
    body: { analyticsOptIn: true },
  });
  const optedInAnalytics = await invokeExpressApp<{
    data: { recorded: boolean };
  }>(app, {
    method: "POST",
    path: "/api/analytics/events",
    headers: { Authorization: `Bearer ${userToken}` },
    body: { eventName: "trip_saved", metadata: { source: "test" } },
  });
  assert.equal(optedInAnalytics.status, 201);
  assert.equal(optedInAnalytics.json.data.recorded, true);

  // 5. Public config safety + rollback
  await invokeExpressApp(app, {
    method: "PATCH",
    path: "/api/admin/config",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      maintenanceMode: true,
      maintenanceMessage: "Planned database maintenance.",
      changeNote: "Test maintenance mode",
    },
  });
  const publicCfg = await invokeExpressApp<{
    data: { maintenanceMode: boolean; adminTokenSecret?: unknown };
  }>(app, { method: "GET", path: "/api/config/public" });
  assert.equal(publicCfg.status, 200);
  assert.equal(publicCfg.json.data.maintenanceMode, true);
  assert.equal(publicCfg.json.data.adminTokenSecret, undefined);

  const rollbackCfg = await invokeExpressApp<{
    data: { maintenanceMode: boolean };
  }>(app, {
    method: "POST",
    path: "/api/admin/config/rollback",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: { targetVersion: 1, reason: "Restore baseline config" },
  });
  assert.equal(rollbackCfg.status, 200);
  assert.equal(rollbackCfg.json.data.maintenanceMode, false);

  // 6. Notification campaign does NOT fire live push in test env
  const annCreate = await invokeExpressApp<{
    data: { announcementId: string; testModeOnly: boolean };
  }>(app, {
    method: "POST",
    path: "/api/admin/notifications",
    headers: { Authorization: `Bearer ${superAuth.token}` },
    body: {
      title: "Monsoon Travel Advisory",
      body: "Verify highway updates before departing.",
      audience: "all_opted_in",
      testModeOnly: false,
    },
  });
  assert.equal(annCreate.status, 201);
  assert.equal(annCreate.json.data.testModeOnly, true);

  const annSend = await invokeExpressApp<{ data: { deliveredCount: number; status: string } }>(
    app,
    {
      method: "POST",
      path: `/api/admin/notifications/${annCreate.json.data.announcementId}/send`,
      headers: { Authorization: `Bearer ${superAuth.token}` },
      body: { confirmMassDelivery: true },
    }
  );
  assert.equal(annSend.status, 200);
  assert.equal(annSend.json.data.status, "sent");
  assert.equal(annSend.json.data.deliveredCount, 0);
  assert.equal(getPushSendCalls(), 0);

  // 7. System health & Append-only Audit logs
  const healthRes = await invokeExpressApp<{
    data: { serviceKey: string }[];
  }>(app, {
    method: "GET",
    path: "/api/admin/health",
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.json.data.length >= 6);

  const auditRes = await invokeExpressApp<{
    data: { items: { action: string }[]; total: number };
  }>(app, {
    method: "GET",
    path: "/api/admin/audit-logs",
    headers: { Authorization: `Bearer ${superAuth.token}` },
  });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.json.data.total >= 5);
});

test("Component 14: Email 2FA enforces attempt lockout, resend recovery, and SMTP configuration checks", async () => {
  const { app, adminRepository, getLastEmailOtp } = await setupAdminHarness();

  const loginRes = await invokeExpressApp<{
    data: { token: string };
  }>(app, {
    method: "POST",
    path: "/api/admin/auth/login",
    body: {
      email: "super@roamai-ops.test",
      password: "SuperAdmin#Test123!",
    },
  });
  assert.equal(loginRes.status, 200);
  const firstOtp = getLastEmailOtp("super@roamai-ops.test");
  const wrongOtp = firstOtp === "999999" ? "888888" : "999999";

  for (let i = 0; i < 4; i += 1) {
    const failRes = await invokeExpressApp<{ error: { code: string } }>(app, {
      method: "POST",
      path: "/api/admin/auth/mfa/verify",
      headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
      body: { code: wrongOtp },
    });
    assert.equal(failRes.status, 401);
    assert.equal(failRes.json.error.code, "INVALID_MFA_CODE");
  }

  const fifthFail = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/verify",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
    body: { code: wrongOtp },
  });
  assert.equal(fifthFail.status, 429);
  assert.equal(fifthFail.json.error.code, "MFA_CODE_LOCKED");

  // Resending resets attempts and delivers a new OTP
  const resendRes = await invokeExpressApp(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/resend",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
  });
  assert.equal(resendRes.status, 200);
  const freshOtp = getLastEmailOtp("super@roamai-ops.test");

  const okVerify = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/admin/auth/mfa/verify",
    headers: { Authorization: `Bearer ${loginRes.json.data.token}` },
    body: { code: freshOtp },
  });
  assert.equal(okVerify.status, 200);

  // Missing SMTP credentials fail clearly without leaving active pending sessions
  const unconfiguredRepo = new InMemoryAdminRepository();
  await unconfiguredRepo.ensureDefaultSeedData();
  await unconfiguredRepo.createAdminAccount({
    adminId: "admin-smtp-1",
    email: "ops@roamai-ops.test",
    name: "Ops",
    passwordHash: await hashPassword("OpsPass!12345"),
    roleSlug: "super_admin",
    extraPermissions: [],
  });
  const { app: unconfiguredApp } = createApp({
    repository: new InMemoryPlannerRepository(),
    adminRepository: unconfiguredRepo,
    env: loadEnvConfig({
      NODE_ENV: "test",
      AUTH_TOKEN_SECRET: "mobile-test-secret",
      ADMIN_TOKEN_SECRET: "admin-test-secret-0123456789abcdef",
      SMTP_HOST: "smtpout.secureserver.net",
      SMTP_PORT: "465",
      SMTP_USER: "info@sevamanjarilabs.in",
      SMTP_PASS: "",
    }),
    autoProcessJobs: false,
  });

  const smtpErrLogin = await invokeExpressApp<{ error: { code: string } }>(
    unconfiguredApp,
    {
      method: "POST",
      path: "/api/admin/auth/login",
      body: { email: "ops@roamai-ops.test", password: "OpsPass!12345" },
    }
  );
  assert.equal(smtpErrLogin.status, 503);
  assert.equal(smtpErrLogin.json.error.code, "SMTP_NOT_CONFIGURED");
  assert.equal(
    (await unconfiguredRepo.listAdminSessions("admin-smtp-1")).length,
    0
  );
  void adminRepository;
});

test("Component 14: Admin /auth/me payload, cookie session auth, session listing & revocation", async () => {
  const { app, getLastEmailOtp } = await setupAdminHarness();

  const s1 = await loginAdminWithMfa(
    app,
    "super@roamai-ops.test",
    "SuperAdmin#Test123!",
    getLastEmailOtp
  );
  const s2 = await loginAdminWithMfa(
    app,
    "super@roamai-ops.test",
    "SuperAdmin#Test123!",
    getLastEmailOtp
  );

  // /auth/me returns { admin, sessionId } and accepts cookie fallback as well as Bearer
  const meBearer = await invokeExpressApp<{
    data: { admin: { email: string }; sessionId: string };
  }>(app, {
    method: "GET",
    path: "/api/admin/auth/me",
    headers: { Authorization: `Bearer ${s2.token}` },
  });
  assert.equal(meBearer.status, 200);
  assert.equal(meBearer.json.data.admin.email, "super@roamai-ops.test");
  assert.equal(meBearer.json.data.sessionId, s2.sessionId);

  const meCookie = await invokeExpressApp<{
    data: { admin: { email: string }; sessionId: string };
  }>(app, {
    method: "GET",
    path: "/api/admin/auth/me",
    headers: { Cookie: `roamai_admin_session=${encodeURIComponent(s1.token)}` },
  });
  assert.equal(meCookie.status, 200);
  assert.equal(meCookie.json.data.sessionId, s1.sessionId);

  // List sessions marks only caller's session as isCurrent
  const sessionsRes = await invokeExpressApp<{
    data: { sessionId: string; isCurrent: boolean }[];
  }>(app, {
    method: "GET",
    path: "/api/admin/auth/sessions",
    headers: { Authorization: `Bearer ${s2.token}` },
  });
  assert.equal(sessionsRes.status, 200);
  assert.equal(sessionsRes.json.data.length, 2);
  const currentRow = sessionsRes.json.data.find((s) => s.sessionId === s2.sessionId);
  const otherRow = sessionsRes.json.data.find((s) => s.sessionId === s1.sessionId);
  assert.equal(currentRow?.isCurrent, true);
  assert.equal(otherRow?.isCurrent, false);

  // Revoke s1 cleanly while keeping s2 active
  const revokeRes = await invokeExpressApp<{ data: { revoked: boolean } }>(app, {
    method: "DELETE",
    path: `/api/admin/auth/sessions/${s1.sessionId}`,
    headers: { Authorization: `Bearer ${s2.token}` },
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.json.data.revoked, true);

  const revokedMe = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "GET",
    path: "/api/admin/auth/me",
    headers: { Authorization: `Bearer ${s1.token}` },
  });
  assert.equal(revokedMe.status, 401);
  assert.equal(revokedMe.json.error.code, "ADMIN_SESSION_REVOKED");

  // logout-all revokes remaining sessions
  const logoutAllRes = await invokeExpressApp<{ data: { revokedCount: number } }>(
    app,
    {
      method: "POST",
      path: "/api/admin/auth/logout-all",
      headers: { Authorization: `Bearer ${s2.token}` },
    }
  );
  assert.equal(logoutAllRes.status, 200);
  assert.equal(logoutAllRes.json.data.revokedCount, 1);

  const afterLogoutAll = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "GET",
    path: "/api/admin/auth/me",
    headers: { Authorization: `Bearer ${s2.token}` },
  });
  assert.equal(afterLogoutAll.status, 401);
});
