import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { CuratedGeoProvider } from "../src/providers/geo/curatedGeoProvider.js";
import {
  decodeEncodedPolyline,
  type GeoProvider,
  type MatrixRequest,
  type RouteSegmentRequest,
} from "../src/providers/geo/geoProvider.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import { calculateDeterministicBudget } from "../src/services/budgetEngine.js";
import { buildTravelContextBundle, defaultTravelContextProviders } from "../src/providers/travelContextProviders.js";
import { detectGeographicalBacktracking, evaluateRouteFeasibility } from "../src/services/routeFeasibilityService.js";
import type {
  ItineraryRouteRecord,
  ResolvedLocation,
  RouteOptimizationProposal,
} from "../src/types/shared.js";
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

function createMockRoutingGeoProvider(options: {
  cacheable?: boolean;
  onGeocodeCall?: () => void;
  onRouteCall?: () => void;
} = {}): GeoProvider {
  const base = new CuratedGeoProvider();
  const coordBook: Record<string, { lat: number; lng: number }> = {
    "new delhi": { lat: 28.6139, lng: 77.209 },
    jaipur: { lat: 26.9124, lng: 75.7873 },
    ajmer: { lat: 26.4499, lng: 74.6399 },
    udaipur: { lat: 24.5854, lng: 73.7125 },
    manali: { lat: 32.2432, lng: 77.1892 },
    shimla: { lat: 31.1048, lng: 77.1734 },
  };

  return {
    policy: {
      providerName: "MockRoutingProvider",
      cacheableByPolicy: options.cacheable ?? true,
      attributionText: "© OpenStreetMap contributors · Mock Provider",
      attributionRequired: true,
      supportsRoadRouting: true,
      supportsMatrix: true,
      supportsNearby: true,
      maxWaypoints: 12,
      supportedModes: ["car", "bike", "walk"],
    },
    autocomplete: async (params) => ({
      ...(await base.autocomplete(params)),
      creditsUsed: 1,
    }),
    async geocodeLocation(params) {
      options.onGeocodeCall?.();
      const key = params.query.trim().toLowerCase();
      if (key === "ambiguous town") {
        return {
          creditsUsed: 1,
          location: {
            internalId: "dest-ambiguous-town",
            externalPlaceId: null,
            displayName: params.query.trim(),
            latitude: null,
            longitude: null,
            category: params.category ?? "destination",
            dataSource: "MockRoutingProvider",
            verificationStatus: "ambiguous",
            lastVerifiedAt: null,
            isAmbiguous: true,
            candidates: [
              {
                externalPlaceId: "cand-1",
                displayName: "Springfield, Illinois, USA",
                latitude: 39.78,
                longitude: -89.65,
              },
              {
                externalPlaceId: "cand-2",
                displayName: "Springfield, Missouri, USA",
                latitude: 37.2,
                longitude: -93.29,
              },
            ],
          },
        };
      }
      const hit = coordBook[key];
      if (!hit) return base.geocodeLocation(params);
      return {
        creditsUsed: 1,
        location: {
          internalId: `dest-${key.replace(/\s+/g, "-")}`,
          externalPlaceId: `mock:${key}`,
          displayName: params.query.trim(),
          latitude: hit.lat,
          longitude: hit.lng,
          city: params.query.trim(),
          country: "India",
          category: params.category ?? "destination",
          dataSource: "MockRoutingProvider",
          verificationStatus: "verified",
          lastVerifiedAt: new Date().toISOString(),
        },
      };
    },
    getPlaceDetails: (id) => base.getPlaceDetails(id),
    findNearbyAttractions: async (p) => ({
      ...(await base.findNearbyAttractions(p)),
      creditsUsed: 1,
    }),
    async calculateRouteSegment(params: RouteSegmentRequest) {
      options.onRouteCall?.();
      const isTransit =
        params.mode === "train" ||
        params.mode === "flight" ||
        params.mode === "bus";
      if (isTransit) {
        return {
          creditsUsed: 0,
          segment: {
            id: `seg-${params.from.internalId}-to-${params.to.internalId}`,
            dayNumber: params.dayNumber,
            fromInternalId: params.from.internalId,
            toInternalId: params.to.internalId,
            fromLabel: params.from.displayName,
            toLabel: params.to.displayName,
            mode: params.mode,
            distanceMeters: null,
            durationSeconds: null,
            encodedPolyline: null,
            polylinePoints: [],
            tollEstimate: null,
            providerName: "MockRoutingProvider",
            calculatedAt: new Date().toISOString(),
            verificationStatus: "transit_schedule_unavailable",
            attributionText: "Mock",
            note: "Public transit schedules not provided.",
          },
        };
      }
      const dLat = Math.abs((params.from.latitude ?? 28) - (params.to.latitude ?? 28));
      const dLng = Math.abs((params.from.longitude ?? 77) - (params.to.longitude ?? 77));
      const distanceMeters = Math.round((dLat + dLng) * 111000);
      const durationSeconds = Math.round(distanceMeters / 14); // ~50 km/h
      return {
        creditsUsed: 1,
        segment: {
          id: `seg-${params.from.internalId}-to-${params.to.internalId}`,
          dayNumber: params.dayNumber,
          fromInternalId: params.from.internalId,
          toInternalId: params.to.internalId,
          fromLabel: params.from.displayName,
          toLabel: params.to.displayName,
          mode: params.mode,
          distanceMeters,
          durationSeconds,
          encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
          polylinePoints: [
            {
              latitude: params.from.latitude ?? 28,
              longitude: params.from.longitude ?? 77,
            },
            {
              latitude: params.to.latitude ?? 28,
              longitude: params.to.longitude ?? 77,
            },
          ],
          tollEstimate: null,
          providerName: "MockRoutingProvider",
          calculatedAt: new Date().toISOString(),
          verificationStatus: "provider_verified",
          attributionText: "Mock",
        },
      };
    },
    async calculateDistanceMatrix(params: MatrixRequest) {
      const n = params.locations.length;
      const dist = Array.from({ length: n }, () =>
        Array.from({ length: n }, () => 0)
      );
      const dur = Array.from({ length: n }, () =>
        Array.from({ length: n }, () => 0)
      );
      for (let i = 0; i < n; i += 1) {
        for (let j = 0; j < n; j += 1) {
          if (i === j) continue;
          const a = params.locations[i];
          const b = params.locations[j];
          const d = Math.round(
            Math.hypot(
              (a.latitude ?? 0) - (b.latitude ?? 0),
              (a.longitude ?? 0) - (b.longitude ?? 0)
            ) * 111000
          );
          dist[i][j] = d;
          dur[i][j] = Math.round(d / 14);
        }
      }
      return {
        distanceMeters: dist,
        durationSeconds: dur,
        providerName: "MockRoutingProvider",
        verified: true,
        creditsUsed: 1,
        attributionText: "Mock",
      };
    },
  };
}

test("mobile src never exposes GEOAPIFY_API_KEY or GOOGLE_MAPS_API_KEY and decodes polylines", () => {
  const mobileRoot = path.resolve(process.cwd(), "..", "src");
  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|js|jsx|mts)$/.test(entry.name)) out.push(full);
    }
    return out;
  }
  for (const file of walk(mobileRoot)) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text.includes("GEOAPIFY_API_KEY"), false, file);
    assert.equal(text.includes("GOOGLE_MAPS_API_KEY"), false, file);
  }

  const pts = decodeEncodedPolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.equal(pts.length, 3);
  assert.equal(pts[0].latitude, 38.5);
  assert.equal(pts[0].longitude, -120.2);
});

test("places search, ambiguous geocoding, and daily geo credit limit enforcement", async () => {
  const repository = new InMemoryPlannerRepository();
  let geoCalls = 0;
  const mockGeo = createMockRoutingGeoProvider({
    onGeocodeCall: () => {
      geoCalls += 1;
    },
  });
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    GEO_DAILY_CREDIT_LIMIT: "2",
    GEO_RATE_LIMIT_MAX_REQUESTS: "20",
  });

  const { app } = createApp({
    repository,
    geoProvider: mockGeo,
    env,
    autoProcessJobs: false,
  });

  const tok = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "geo@roamai.com" },
  });
  const token = tok.json.data.token;

  // Min query length (<2 chars returns requiresMinQueryLength)
  const shortRes = await invokeExpressApp<{
    data: { requiresMinQueryLength: boolean };
  }>(app, {
    method: "GET",
    path: "/api/places/search?q=m",
    token,
  });
  assert.equal(shortRes.status, 200);
  assert.equal(shortRes.json.data.requiresMinQueryLength, true);

  // Valid search consumes 1 credit and returns candidates
  const searchRes = await invokeExpressApp<{
    data: { candidates: { displayName: string }[] };
  }>(app, {
    method: "GET",
    path: "/api/places/search?q=Manali",
    token,
  });
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.json.data.candidates.length >= 1);

  // Ambiguous geocoding does not invent coordinates
  const ambig = await mockGeo.geocodeLocation({
    query: "Ambiguous Town",
    category: "destination",
  });
  assert.equal(ambig.location.verificationStatus, "ambiguous");
  assert.equal(ambig.location.latitude, null);
  assert.ok((ambig.location.candidates?.length ?? 0) >= 2);
  assert.ok(geoCalls >= 1);

  // Exhaust 2-credit daily cap on nearby discovery
  await invokeExpressApp(app, {
    method: "GET",
    path: "/api/places/nearby?lat=32.2432&lng=77.1892&interests=Mountains",
    token,
  });
  const blocked = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "GET",
    path: "/api/places/nearby?lat=32.2432&lng=77.1892",
    token,
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.error.code, "GEO_DAILY_LIMIT_EXCEEDED");
});

test("route caching avoids duplicate provider calls and non-cacheable provider skips cache", async () => {
  let routeCallsCacheable = 0;
  const repoA = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    GEO_DAILY_CREDIT_LIMIT: "100",
  });

  const sampleReq = makeSampleRequest();
  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      return {
        data: makeValidRawItinerary(sampleReq) as T,
        usage: {
          inputTokens: 50,
          outputTokens: 100,
          latencyMs: 20,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker } = createApp({
    repository: repoA,
    aiProvider: mockAI,
    geoProvider: createMockRoutingGeoProvider({
      cacheable: true,
      onRouteCall: () => {
        routeCallsCacheable += 1;
      },
    }),
    env,
    autoProcessJobs: false,
  });

  const tok = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "cache@roamai.com" },
  });
  const token = tok.json.data.token;

  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: sampleReq,
  });
  await worker.processNextJob();

  const callsAfterWorker = routeCallsCacheable;
  const listRes = await invokeExpressApp<{ data: { id: string }[] }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token,
  });
  const itinId = listRes.json.data[0].id;

  // Reopening route returns cached ItineraryRoute without repeating routing provider calls
  const routeRes1 = await invokeExpressApp<{ data: ItineraryRouteRecord }>(app, {
    method: "GET",
    path: `/api/itineraries/${itinId}/route`,
    token,
  });
  assert.equal(routeRes1.status, 200);
  assert.equal(routeCallsCacheable, callsAfterWorker);

  // Non-cacheable Google-policy provider does not persist segment cache entries
  const repoB = new InMemoryPlannerRepository();
  const nonCacheGeo = createMockRoutingGeoProvider({ cacheable: false });
  const { app: appB } = createApp({
    repository: repoB,
    geoProvider: nonCacheGeo,
    env,
    autoProcessJobs: false,
  });
  const tokB = await invokeExpressApp<{ data: { token: string } }>(appB, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "nocache@roamai.com" },
  });
  await invokeExpressApp(appB, {
    method: "POST",
    path: "/api/routes/calculate",
    token: tokB.json.data.token,
    body: {
      mode: "car",
      stops: [
        {
          internalId: "orig",
          displayName: "New Delhi",
          latitude: 28.6139,
          longitude: 77.209,
        },
        {
          internalId: "dest",
          displayName: "Jaipur",
          latitude: 26.9124,
          longitude: 75.7873,
        },
      ],
    },
  });
  assert.equal(repoB.segmentCache.size, 0);
});

test("route optimization preserves fixed/round-trip anchors, prevents stale overwrite, and preserves user state", async () => {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
  });

  // Deliberate zig-zag order: New Delhi (28.6, 77.2) -> Udaipur (24.5, 73.7) -> Jaipur (26.9, 75.7) -> New Delhi
  const baseReq = makeSampleRequest();
  const zigzagReq = {
    ...baseReq,
    dates: {
      ...baseReq.dates,
      startDate: "2026-06-01",
      endDate: "2026-06-03",
      computedDays: 3,
    },
    destinations: [
      {
        id: "d-udaipur",
        name: "Udaipur",
        coordinates: { latitude: 24.5854, longitude: 73.7125 },
        source: "curated" as const,
        isMandatory: true,
      },
      {
        id: "d-jaipur",
        name: "Jaipur",
        coordinates: { latitude: 26.9124, longitude: 75.7873 },
        source: "curated" as const,
        isMandatory: false,
      },
    ],
  };

  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>() {
      const raw = makeValidRawItinerary(zigzagReq);
      raw.days[0].primaryDestination = "Udaipur";
      raw.days[1].primaryDestination = "Jaipur";
      raw.days[2].primaryDestination = "Jaipur";
      raw.destinationSequence = ["Udaipur", "Jaipur"];
      return {
        data: raw as T,
        usage: {
          inputTokens: 40,
          outputTokens: 80,
          latencyMs: 15,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker } = createApp({
    repository,
    aiProvider: mockAI,
    geoProvider: createMockRoutingGeoProvider(),
    env,
    autoProcessJobs: false,
  });

  const tok = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "opt@roamai.com" },
  });
  const token = tok.json.data.token;

  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token,
    body: zigzagReq,
  });
  await worker.processNextJob();

  const listRes = await invokeExpressApp<{
    data: { id: string; itinerary: { days: { activities: { id: string }[] }[] } }[];
  }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token,
  });
  const itinId = listRes.json.data[0].id;
  const firstActId = listRes.json.data[0].itinerary.days[0].activities[0].id;

  // Add user progress before route update to ensure it is preserved
  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${itinId}/activities/${firstActId}`,
    token,
    body: { status: "completed", note: "Keep my note" },
  });

  const optRes = await invokeExpressApp<{ data: RouteOptimizationProposal }>(
    app,
    {
      method: "POST",
      path: "/api/routes/optimize",
      token,
      body: { itineraryId: itinId },
    }
  );
  assert.equal(optRes.status, 200);
  const prop1 = optRes.json.data;
  assert.equal(prop1.matrixVerified, true);
  assert.equal(prop1.originalStops[0].name, "New Delhi");
  assert.equal(prop1.proposedStops[0].name, "New Delhi");

  // Validate manual reorder works & invalid reorder fails
  const invalidManual = await invokeExpressApp<{
    data: { validReorder: boolean };
  }>(app, {
    method: "POST",
    path: "/api/routes/validate",
    token,
    body: { itineraryId: itinId, orderedDestinations: ["Only One"] },
  });
  assert.equal(invalidManual.json.data.validReorder, false);

  // Create a second proposal, apply first proposal (bumps itineraryVersion), then second must fail as stale!
  const optRes2 = await invokeExpressApp<{ data: RouteOptimizationProposal }>(
    app,
    {
      method: "POST",
      path: "/api/routes/optimize",
      token,
      body: { itineraryId: itinId },
    }
  );
  const prop2 = optRes2.json.data;

  const apply1 = await invokeExpressApp<{
    data: { itineraryRecord: { itineraryVersion: number } };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itinId}/route/apply`,
    token,
    body: { proposalId: prop1.proposalId },
  });
  assert.equal(apply1.status, 200);
  assert.ok(apply1.json.data.itineraryRecord.itineraryVersion >= 2);

  // Stale proposal must be rejected with 409 STALE_PROPOSAL
  const staleRes = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/${itinId}/route/apply`,
    token,
    body: { proposalId: prop2.proposalId },
  });
  assert.equal(staleRes.status, 409);
  assert.equal(staleRes.json.error.code, "STALE_PROPOSAL");

  // Confirm user progress & originalItinerary were preserved cleanly
  const stored = await repository.getItineraryById(itinId);
  assert.ok(stored?.originalItinerary);
  const userState = await repository.getItineraryUserState(
    stored!.userId,
    itinId
  );
  assert.equal(userState.activityProgress[firstActId], "completed");
  assert.equal(userState.activityNotes[firstActId], "Keep my note");

  // Cross-account route access is forbidden
  const otherTok = await invokeExpressApp<{ data: { token: string } }>(app, {
    method: "POST",
    path: "/api/auth/token",
    body: { email: "other@roamai.com" },
  });
  const forbiddenRoute = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itinId}/route`,
    token: otherTok.json.data.token,
  });
  assert.equal(forbiddenRoute.status, 403);
});

test("feasibility detector, backtracking, transit honesty, and fuel formula behave deterministically", async () => {
  // 1. Transit mode does not pretend to be a driving schedule
  const curated = new CuratedGeoProvider();
  const trainSeg = await curated.calculateRouteSegment({
    from: {
      internalId: "a",
      externalPlaceId: null,
      displayName: "Delhi",
      latitude: 28.61,
      longitude: 77.2,
      category: "origin",
      dataSource: "test",
      verificationStatus: "verified",
      lastVerifiedAt: null,
    },
    to: {
      internalId: "b",
      externalPlaceId: null,
      displayName: "Manali",
      latitude: 32.24,
      longitude: 77.18,
      category: "destination",
      dataSource: "test",
      verificationStatus: "verified",
      lastVerifiedAt: null,
    },
    mode: "train",
  });
  assert.equal(
    trainSeg.segment.verificationStatus,
    "transit_schedule_unavailable"
  );
  assert.equal(trainSeg.segment.distanceMeters, null);

  // 2. Fuel calculation formula with manual fuel price & multiple vehicles
  const req = {
    ...makeSampleRequest(),
    transport: {
      ...makeSampleRequest().transport,
      vehicleDetails: {
        ...makeSampleRequest().transport.vehicleDetails,
        mileageKmPerUnit: "15",
      },
    },
  };
  const ctx = await buildTravelContextBundle(req, defaultTravelContextProviders);
  const budget = calculateDeterministicBudget(req, ctx, {
    roadDistanceKm: 450,
    manualFuelPricePerUnit: 100,
    vehicleCount: 2,
  });
  const fuelItem = budget.items.find((i) => i.category === "fuel");
  // 450 km / 15 kmpl = 30 L * 100 * 2 vehicles = 6000
  assert.equal(fuelItem?.groupAmount, 6000);
  assert.match(fuelItem?.basis || "", /user-supplied/);

  // 3. Geographical backtracking & driving hour overload detection
  const zig: ResolvedLocation[] = [
    {
      internalId: "1",
      externalPlaceId: null,
      displayName: "South",
      latitude: 10,
      longitude: 77,
      category: "origin",
      dataSource: "test",
      verificationStatus: "verified",
      lastVerifiedAt: null,
    },
    {
      internalId: "2",
      externalPlaceId: null,
      displayName: "North",
      latitude: 28,
      longitude: 77,
      category: "destination",
      dataSource: "test",
      verificationStatus: "verified",
      lastVerifiedAt: null,
    },
    {
      internalId: "3",
      externalPlaceId: null,
      displayName: "SouthAgain",
      latitude: 11,
      longitude: 77,
      category: "destination",
      dataSource: "test",
      verificationStatus: "verified",
      lastVerifiedAt: null,
    },
  ];
  assert.equal(detectGeographicalBacktracking(zig), true);

  const itin = makeValidRawItinerary(req);
  const feasibility = evaluateRouteFeasibility({
    request: req,
    itinerary: {
      ...itin,
      days: itin.days.map((d) => ({
        ...d,
        activities: d.activities.map((a) => ({
          ...a,
          verificationStatus: "unverified_ai_estimate" as const,
        })),
        estimatedDailyExpenses: {
          groupAmount: 4000,
          perPersonAmount: 2000,
          currency: "INR",
          breakdownNote: "Test",
        },
      })),
      estimatedDailyExpensesSummary: {
        currency: "INR",
        averagePerPersonPerDay: 2000,
        averageGroupPerDay: 4000,
        note: "Test",
      },
      budgetBreakdown: budget,
      structuralValidation: { valid: true, checkedAt: new Date().toISOString() },
      factualVerification: {
        status: "partial",
        unavailableProviders: [],
        note: "Test",
      },
      schemaVersion: "v1",
      promptVersion: "v1",
    },
    daySummaries: [
      {
        dayNumber: 1,
        waypointIds: ["1"],
        segmentIds: ["s1"],
        totalDistanceMeters: 500000,
        drivingDurationSeconds: 11 * 3600, // Exceeds 8h limit!
        activityAndRestDurationSeconds: 7200,
        totalJourneyDurationSeconds: 13 * 3600,
        verificationStatus: "provider_verified",
        warnings: [],
      },
    ],
    waypoints: zig,
  });
  assert.equal(feasibility.feasible, false);
  assert.ok(feasibility.unrealisticDays.includes(1));
  assert.ok(feasibility.issues.some((i) => i.code === "MAX_DRIVING_HOURS_EXCEEDED"));
});
