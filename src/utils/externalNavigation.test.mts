import assert from "node:assert/strict";
import test from "node:test";
import type { ResolvedLocation } from "../types/aiItinerary";
import { buildExternalNavigationLinks } from "./externalNavigation";

function makeWp(i: number): ResolvedLocation {
  return {
    internalId: `wp-${i}`,
    externalPlaceId: null,
    displayName: `Stop ${i}`,
    latitude: 28 + i * 0.1,
    longitude: 77 + i * 0.1,
    category: "destination",
    dataSource: "test",
    verificationStatus: "verified",
    lastVerifiedAt: null,
  };
}

test("buildExternalNavigationLinks builds a single universal link up to 10 stops", () => {
  const wps = [makeWp(1), makeWp(2), makeWp(3)];
  const links = buildExternalNavigationLinks(wps, "car");
  assert.equal(links.length, 1);
  assert.match(links[0].url, /google\.com\/maps\/dir/);
  assert.match(links[0].url, /travelmode=driving/);
  assert.match(links[0].url, /waypoints=/);
});

test("buildExternalNavigationLinks splits routes exceeding provider waypoint cap into segments", () => {
  const manyWps = Array.from({ length: 12 }, (_, idx) => makeWp(idx + 1));
  const links = buildExternalNavigationLinks(manyWps, "bike");
  assert.equal(links.length, 11);
  assert.match(links[0].url, /travelmode=two-wheeler/);
});
