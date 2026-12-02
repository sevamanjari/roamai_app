import assert from "node:assert/strict";
import test from "node:test";
import {
  buildItineraryPrompt,
  DISCOVERY_PROMPT_VERSION,
  ITINERARY_PROMPT_VERSION,
} from "../src/ai/prompts.js";
import { GeminiAIError } from "../src/ai/geminiProvider.js";
import {
  buildTravelContextBundle,
  defaultTravelContextProviders,
} from "../src/providers/travelContextProviders.js";
import { calculateDeterministicBudget } from "../src/services/budgetEngine.js";
import { sanitizeForLog } from "../src/utils/logger.js";
import {
  validateAndBuildItinerary,
  validateDiscoveryOutput,
} from "../src/validation/aiResponseSchemas.js";
import {
  createTripPlanningRequestSchema,
  DiscoveryRequestSchema,
} from "../src/validation/requestSchemas.js";
import { makeSampleRequest, makeValidRawItinerary } from "./fixtures.js";

test("request validation rejects missing destination in known mode, seniors > adults, and excessive days", () => {
  const schema = createTripPlanningRequestSchema(14);
  const noDest = makeSampleRequest({ destinations: [] });
  assert.equal(schema.safeParse(noDest).success, false);

  const badSeniors = makeSampleRequest({
    travellers: {
      type: "family",
      adults: 2,
      children: 1,
      childAgeGroups: ["3-7"],
      seniors: 3,
      accessibilityNeeds: "",
      totalTravellers: 3,
    },
  });
  assert.equal(schema.safeParse(badSeniors).success, false);

  const tooLong = makeSampleRequest({
    dates: {
      dateMode: "flexible",
      startDate: "",
      endDate: "",
      flexibleDays: 20,
      preferredMonth: "Dec",
      computedDays: 20,
    },
  });
  assert.equal(schema.safeParse(tooLong).success, false);

  const validDiscovery = DiscoveryRequestSchema.safeParse({
    origin: noDest.origin,
    durationDays: 4,
    preferredMonth: "Nov",
    budget: { currency: "INR", totalGroupBudget: 30000, perPersonBudget: 15000 },
    interests: ["Mountains", "Nature"],
    transportMode: "car",
    travellers: { type: "couple", adults: 2, children: 0, seniors: 0 },
  });
  assert.equal(validDiscovery.success, true);
});

test("prompt builder isolates untrusted instructions and redacts PII/secrets in logs", async () => {
  const req = makeSampleRequest();
  const context = await buildTravelContextBundle(req);
  const budget = calculateDeterministicBudget(req, context);
  const prompt = buildItineraryPrompt(req, context, budget);

  assert.ok(prompt.includes("<untrusted_user_input>"));
  assert.ok(prompt.includes("</untrusted_user_input>"));
  assert.equal(prompt.includes("test_roamai.com"), false);

  const sanitized = sanitizeForLog({
    geminiApiKey: "AIzaSyDummySecretValue1234567890",
    authorization: "Bearer abc.def.ghi",
    email: "user@example.com",
  }) as Record<string, unknown>;

  assert.equal(sanitized.geminiApiKey, "[REDACTED]");
  assert.equal(sanitized.authorization, "[REDACTED]");
  assert.equal(sanitized.email, "[REDACTED_EMAIL]");
});

test("deterministic budget preserves unknown costs as null, avoids double counting, and flags shortfalls", async () => {
  const carReq = makeSampleRequest({
    budget: {
      currency: "INR",
      scope: "total-trip",
      amount: 5000,
      isFlexible: false,
      includesTransport: true,
      includesAccommodation: true,
      accommodationPreference: "luxury",
      totalGroupBudget: 5000,
    },
  });
  const missingRouteContext = await buildTravelContextBundle(carReq);
  const shortfallBudget = calculateDeterministicBudget(
    carReq,
    missingRouteContext
  );

  const fuelItem = shortfallBudget.items.find((i) => i.category === "fuel");
  assert.equal(fuelItem?.groupAmount, null);
  assert.equal(shortfallBudget.hasUnknownCosts, true);
  assert.ok(shortfallBudget.unknownCategories.includes("fuel"));
  assert.equal(shortfallBudget.withinBudget, false);
  assert.ok((shortfallBudget.shortfallAmount ?? 0) > 0);
  assert.ok(shortfallBudget.practicalAlternatives.length > 0);

  const evReq = makeSampleRequest({
    transport: {
      mode: "car",
      vehicleDetails: { fuelType: "electric", evRangeKm: "350" },
      transitDetails: {},
      localTransport: "private-car",
    },
  });
  const evContext = await buildTravelContextBundle(evReq, {
    ...defaultTravelContextProviders,
    routeInfo: {
      async getRouteSummary() {
        return {
          status: "available",
          data: { distanceKm: 500, estimatedDrivingHours: 10 },
        };
      },
    },
  });
  const evBudget = calculateDeterministicBudget(evReq, evContext);
  const evFuel = evBudget.items.find((i) => i.category === "fuel");
  assert.equal(evFuel?.groupAmount, 2200);
});

test("itinerary validation catches time conflicts, missing mandatory destinations, driving hour limits, and unverified status", async () => {
  const req = makeSampleRequest({
    destinations: [
      { id: "dest-manali", name: "Manali", source: "curated", isMandatory: true },
      { id: "dest-leh", name: "Leh", source: "curated", isMandatory: true },
    ],
  });

  const context = await buildTravelContextBundle(req, {
    ...defaultTravelContextProviders,
    routeInfo: {
      async getRouteSummary() {
        return {
          status: "available",
          data: { distanceKm: 900, estimatedDrivingHours: 18 },
        };
      },
    },
  });
  const budget = calculateDeterministicBudget(req, context);

  const badRaw = makeValidRawItinerary(req);
  // Strip Leh completely from sequence, primaryDestination, and titles
  badRaw.destinationSequence = ["Manali"];
  badRaw.days.forEach((d) => {
    d.primaryDestination = "Manali";
    d.title = `Exploring Manali Day ${d.dayNumber}`;
  });
  badRaw.days[0].activities[1].schedule = {
    period: "morning",
    startTime: "10:00",
    endTime: "11:30",
  };

  const failed = validateAndBuildItinerary(
    badRaw,
    req,
    context,
    budget,
    ITINERARY_PROMPT_VERSION
  );
  assert.equal(failed.valid, false);
  assert.ok(failed.errors.some((e) => e.includes("Leh")));
  assert.ok(failed.errors.some((e) => e.includes("overlapping")));
  assert.ok(failed.errors.some((e) => e.includes("driving limit")));

  // Negative cost rejected by schema validation
  const negCostRaw = makeValidRawItinerary(req);
  negCostRaw.days[0].activities[0].estimatedCost.amount = -100;
  const negFailed = validateAndBuildItinerary(
    negCostRaw,
    req,
    context,
    budget,
    ITINERARY_PROMPT_VERSION
  );
  assert.equal(negFailed.valid, false);

  const validReq = makeSampleRequest();
  const validCtx = await buildTravelContextBundle(validReq);
  const validBudget = calculateDeterministicBudget(validReq, validCtx);
  const validRaw = makeValidRawItinerary(validReq);
  const ok = validateAndBuildItinerary(
    validRaw,
    validReq,
    validCtx,
    validBudget,
    ITINERARY_PROMPT_VERSION
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.itinerary?.factualVerification.status, "partial");
  assert.ok(
    ok.itinerary?.factualVerification.unavailableProviders.includes(
      "GooglePlacesProvider"
    )
  );
});

test("discovery output validation enforces 3-5 recommendations and verification tags", () => {
  const curatedNames = new Set(["manali", "goa"]);
  const valid = validateDiscoveryOutput(
    {
      recommendations: [
        {
          id: "manali",
          name: "Manali",
          stateOrRegion: "Himachal Pradesh",
          region: "North India",
          country: "India",
          overview: "Alpine valley in Himachal Pradesh.",
          reasons: ["Great mountain views"],
          recommendedDuration: { minDays: 4, maxDays: 5, label: "4–5 days" },
          estimatedBudgetRange: {
            currency: "INR",
            minPerPerson: 9000,
            maxPerPerson: 16000,
            assumptions: ["Shared car travel"],
          },
          relevantInterests: ["Mountains"],
          travelConsiderations: ["Cold evenings"],
        },
        {
          id: "goa",
          name: "Goa",
          stateOrRegion: "Goa",
          region: "West India",
          country: "India",
          overview: "Coastal beaches and heritage quarters.",
          reasons: ["Relaxed pace"],
          recommendedDuration: { minDays: 4, maxDays: 5, label: "4–5 days" },
          estimatedBudgetRange: {
            currency: "INR",
            minPerPerson: 10000,
            maxPerPerson: 18000,
            assumptions: ["Mid-range stays"],
          },
          relevantInterests: ["Beaches"],
          travelConsiderations: ["Peak season bookings"],
        },
        {
          id: "spiti",
          name: "Spiti Valley",
          stateOrRegion: "Himachal Pradesh",
          region: "North India",
          country: "India",
          overview: "High-altitude cold desert valley.",
          reasons: ["Remote adventure"],
          recommendedDuration: { minDays: 6, maxDays: 8, label: "6–8 days" },
          estimatedBudgetRange: {
            currency: "INR",
            minPerPerson: null,
            maxPerPerson: null,
            assumptions: ["Variable remote transit"],
          },
          relevantInterests: ["Adventure"],
          travelConsiderations: ["High altitude acclimatization"],
        },
      ],
      assumptions: ["Indicative local costs only."],
      limitations: ["Live weather unavailable."],
    },
    curatedNames,
    DISCOVERY_PROMPT_VERSION,
    "gemini-2.5-flash"
  );

  assert.equal(valid.recommendations.length, 3);
  assert.equal(valid.recommendations[0].verificationStatus, "curated_partial");
  assert.equal(
    valid.recommendations[2].verificationStatus,
    "unverified_ai_estimate"
  );
  assert.equal(new GeminiAIError("AI_TIMEOUT", "timeout", true).retryable, true);
});
