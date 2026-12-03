import test from "node:test";
import assert from "node:assert/strict";
import { CURATED_DESTINATIONS } from "../data/destinations";
import type { PublicAppConfigDTO, RemoteDestinationItemDTO } from "../types/aiItinerary";
import {
  compareSemver,
  evaluateAppConfigNotice,
  mergeRemoteDestinations,
  shouldSendAnalytics,
} from "./platformHelpers";

const SAMPLE_CONFIG: PublicAppConfigDTO = {
  configVersion: 2,
  maintenanceMode: false,
  maintenanceMessage: "Maintenance in progress.",
  minSupportedAppVersion: "1.0.0",
  recommendedAppVersion: "1.2.0",
  maxTripDays: 14,
  defaultCurrency: "INR",
  defaultLanguage: "en",
  featureFlags: {
    aiGenerationEnabled: true,
    aiAssistantEnabled: true,
    aiDiscoveryEnabled: true,
    exploreRemoteCatalogueEnabled: true,
    weatherMonitoringEnabled: true,
    tripSharingEnabled: true,
    offlineSyncEnabled: true,
    analyticsCollectionEnabled: true,
  },
};

test("mergeRemoteDestinations falls back to curated when remote disabled or empty", () => {
  const resDisabled = mergeRemoteDestinations([], false, CURATED_DESTINATIONS);
  assert.equal(resDisabled.length, CURATED_DESTINATIONS.length);
  assert.equal(resDisabled[0].id, CURATED_DESTINATIONS[0].id);

  const resEmpty = mergeRemoteDestinations([], true, CURATED_DESTINATIONS);
  assert.equal(resEmpty.length, CURATED_DESTINATIONS.length);
});

test("mergeRemoteDestinations keeps curated image fallback & filters published status", () => {
  const first = CURATED_DESTINATIONS[0];
  const remote: RemoteDestinationItemDTO[] = [
    {
      id: first.id,
      name: `${first.name} Updated`,
      cities: first.cities,
      stateOrRegion: first.stateOrRegion,
      region: first.region,
      country: first.country,
      coverImage: "",
      shortDescription: first.shortDescription,
      categories: first.categories,
      recommendedMonths: first.recommendedMonths,
      recommendedDuration: first.recommendedDuration,
      coordinates: first.coordinates,
      majorAttractions: first.majorAttractions,
      status: "published",
      isFeatured: true,
      displayPriority: 1,
    },
    {
      id: "draft-dest",
      name: "Unpublished Spot",
      cities: ["Test"],
      stateOrRegion: "Kerala",
      region: "South India",
      country: "India",
      coverImage: "",
      shortDescription: "Draft description",
      categories: ["Beaches"],
      recommendedMonths: ["Jan"],
      recommendedDuration: { minDays: 2, maxDays: 3, label: "2-3 Days" },
      coordinates: { latitude: 10, longitude: 76 },
      majorAttractions: ["Beach"],
      status: "draft",
      isFeatured: false,
      displayPriority: 2,
    },
  ];

  const merged = mergeRemoteDestinations(remote, true, CURATED_DESTINATIONS);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, `${first.name} Updated`);
  assert.equal(merged[0].coverImage, first.coverImage);
});

test("evaluateAppConfigNotice and shouldSendAnalytics enforce maintenance, semver, and opt-in", () => {
  assert.equal(compareSemver("1.0.0", "1.2.0"), -1);
  assert.equal(compareSemver("1.2.0", "1.2.0"), 0);

  const notice = evaluateAppConfigNotice(
    { ...SAMPLE_CONFIG, maintenanceMode: true },
    "1.1.0"
  );
  assert.equal(notice.isMaintenance, true);
  assert.equal(notice.belowMinSupported, false);
  assert.equal(notice.updateRecommended, true);

  assert.equal(shouldSendAnalytics(false, SAMPLE_CONFIG), false);
  assert.equal(shouldSendAnalytics(undefined, SAMPLE_CONFIG), false);
  assert.equal(shouldSendAnalytics(true, SAMPLE_CONFIG), true);
  assert.equal(
    shouldSendAnalytics(true, {
      ...SAMPLE_CONFIG,
      featureFlags: {
        ...SAMPLE_CONFIG.featureFlags,
        analyticsCollectionEnabled: false,
      },
    }),
    false
  );
});
