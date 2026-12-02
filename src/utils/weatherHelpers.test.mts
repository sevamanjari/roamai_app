import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWeatherModifyPrompt,
  formatCentimeters,
  formatMillimeters,
  formatPercentage,
  formatTempRange,
  formatTempValue,
  formatWindKmh,
  getAlertSourceBadgeLabel,
  getHorizonBadgeMeta,
  getImpactBadgeMeta,
  isWeatherSnapshotStale,
} from "./weatherHelpers";
import type { TripWeatherSnapshotDTO } from "../types/aiItinerary";

test("Weather formatters never substitute null/undefined with zero", () => {
  assert.equal(formatTempValue(null), "Unavailable");
  assert.equal(formatTempValue(undefined), "Unavailable");
  assert.equal(formatTempValue(0), "0°C");

  assert.equal(formatTempRange(null, null), "Temp unavailable");
  assert.equal(formatTempRange(0, 12.6), "0°–13°C");

  assert.equal(formatPercentage(null), "Unavailable");
  assert.equal(formatPercentage(0), "0%");

  assert.equal(formatMillimeters(null), "Unavailable");
  assert.equal(formatMillimeters(0), "0 mm");
  assert.equal(formatMillimeters(14.25), "14.3 mm");

  assert.equal(formatCentimeters(null), "Unavailable");
  assert.equal(formatCentimeters(0), "0 cm");
  assert.equal(formatCentimeters(4.5), "4.5 cm");

  assert.equal(formatWindKmh(null), "Unavailable");
  assert.equal(formatWindKmh(22.4), "22 km/h");
});

test("Alert source badges distinguish official warnings from app impact assessments", () => {
  const official = getAlertSourceBadgeLabel("official_warning");
  assert.equal(official.isOfficial, true);
  assert.match(official.label, /Official/);

  const impact = getAlertSourceBadgeLabel("application_impact_assessment");
  assert.equal(impact.isOfficial, false);
  assert.match(impact.label, /Impact/);
});

test("Horizon, impact badges, stale detection, and AI prompt builder", () => {
  assert.equal(getHorizonBadgeMeta("historical_climate").label, "Historical Climate");
  assert.equal(getImpactBadgeMeta("significant_disruption").tone, "alert");

  const staleSnap = {
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
  } as TripWeatherSnapshotDTO;
  const freshSnap = {
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  } as TripWeatherSnapshotDTO;

  assert.equal(isWeatherSnapshotStale(staleSnap), true);
  assert.equal(isWeatherSnapshotStale(freshSnap), false);
  assert.equal(isWeatherSnapshotStale(null), false);

  const prompt = buildWeatherModifyPrompt({
    dayNumber: 2,
    locationName: "Manali",
    impactSummary: "Heavy rain may disrupt trekking",
    conditionSummary: "Rain, 8°–14°C",
  });
  assert.match(prompt, /Day 2/);
  assert.match(prompt, /Manali/);
});

