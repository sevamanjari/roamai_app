import assert from "node:assert/strict";
import test from "node:test";
import { pluralizeKey, translateKey } from "../i18n/index";
import { en } from "../i18n/translations/en";
import { hi } from "../i18n/translations/hi";
import type {
  PrivacyPreferencesDTO,
  UserTravelPreferencesDTO,
} from "../types/aiItinerary";
import { createInitialTripPlanningState } from "./planAIPresets";
import { buildPersonalizedPlanningState } from "./planPreferenceMerger";
import {
  formatAccountingCurrency,
  formatCalendarDatePreference,
  formatClockPreference,
  formatDistanceUnit,
  formatFuelEfficiencyUnit,
  formatTemperatureUnit,
} from "./unitFormatting";

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

test("Localization dictionaries have 100% key parity, pluralization, and fallback", () => {
  const enKeys = collectLeafKeys(en as unknown as Record<string, unknown>).sort();
  const hiKeys = collectLeafKeys(hi as unknown as Record<string, unknown>).sort();
  assert.deepEqual(
    hiKeys,
    enKeys,
    "Hindi translation dictionary must have complete key parity with English"
  );

  assert.equal(translateKey("hi", "profile.title"), "प्रोफ़ाइल");
  assert.equal(
    translateKey("hi", "profile.appVersionLabel", { version: "1.2.0" }),
    "RoamAI मोबाइल v1.2.0"
  );
  assert.equal(pluralizeKey("en", "plurals.tripsCount", 1), "1 trip");
  assert.equal(pluralizeKey("en", "plurals.tripsCount", 3), "3 trips");
  assert.equal(pluralizeKey("hi", "plurals.tripsCount", 2), "2 यात्राएं");
});

test("Deterministic unit formatting and no-fake-FX currency formatting", () => {
  assert.equal(formatTemperatureUnit(0, "C"), "0°C");
  assert.equal(formatTemperatureUnit(0, "F"), "32°F");
  assert.equal(formatTemperatureUnit(null, "F"), "Unavailable");

  assert.equal(formatDistanceUnit(100, "km"), "100 km");
  assert.equal(formatDistanceUnit(100, "mi"), "62 mi");
  assert.equal(formatDistanceUnit(null, "mi"), "Unavailable");

  assert.equal(formatFuelEfficiencyUnit(10, "km/L"), "10.0 km/L");
  assert.equal(formatFuelEfficiencyUnit(10, "L/100km"), "10.0 L/100km");
  assert.equal(formatFuelEfficiencyUnit(10, "mpg"), "23.5 mpg");

  assert.equal(formatClockPreference("14:30", "24h"), "14:30");
  assert.equal(formatClockPreference("14:30", "12h"), "2:30 PM");
  assert.equal(formatClockPreference("2026-12-02T00:05", "12h"), "12:05 AM");

  assert.equal(
    formatCalendarDatePreference("2026-12-20", "DD/MM/YYYY"),
    "20/12/2026"
  );
  assert.equal(
    formatCalendarDatePreference("2026-12-20", "MM/DD/YYYY"),
    "12/20/2026"
  );
  assert.equal(
    formatCalendarDatePreference("2026-12-20", "YYYY-MM-DD"),
    "2026-12-20"
  );

  // Currency preserves original accounting currency & never invents exchange rates
  const curRes = formatAccountingCurrency(250000, "INR", "USD");
  assert.match(curRes.formatted, /2,500/);
  assert.match(curRes.conversionNote || "", /FX conversion is disabled/i);
});

test("Plan AI preference prefilling honors priority order and AI personalization toggle", () => {
  const travelPrefs: UserTravelPreferencesDTO = {
    userId: "u1",
    schemaVersion: 1,
    defaultDepartureLocation: {
      id: "hub-mum",
      name: "Mumbai",
      country: "India",
      source: "curated",
      isMandatory: true,
    },
    preferredTravelStyle: "solo",
    preferredTransportMode: "car",
    vehicleType: "suv",
    fuelType: "diesel",
    vehicleEfficiencyKmPerUnit: "16",
    maxDailyDrivingHours: 6,
    accommodationCategory: "premium",
    preferredDailyBudgetPerPersonMinor: 500000, // 5000 INR/day
    preferredBudgetCurrency: "INR",
    travelInterests: ["Adventure", "Food"],
    travelPace: "explore-maximum",
    dietaryPreferences: "Vegan",
    accessibilityRequirements: "Wheelchair accessible",
    walkingPreference: "private-car",
    additionalTravelInstructions: "Early morning starts preferred",
    updatedAt: new Date().toISOString(),
  };

  const privacyOn: PrivacyPreferencesDTO = {
    userId: "u1",
    schemaVersion: 1,
    aiPersonalizationEnabled: true,
    analyticsOptIn: false,
    analyticsConsentUpdatedAt: null,
    updatedAt: new Date().toISOString(),
  };

  // Explicit preset/trip params override saved prefs where specified; rest uses saved prefs
  const merged = buildPersonalizedPlanningState({
    initialParams: { mode: "planner", preset: "family", recommendedDays: 5 },
    travelPrefs,
    privacyPrefs: privacyOn,
  });

  assert.equal(merged.origin?.name, "Mumbai");
  assert.equal(
    merged.travellers.type,
    "family",
    "Explicit trip preset must override saved solo preference"
  );
  assert.equal(merged.transport.mode, "car");
  assert.equal(merged.transport.vehicleDetails.vehicleType, "suv");
  assert.equal(merged.budget.accommodationPreference, "premium");
  assert.equal(merged.preferences.dietaryPreferences, "Vegan");
  assert.deepEqual(merged.preferences.interests, ["Adventure", "Food"]);

  // When AI personalization is disabled, saved preferences must NOT prefill Plan AI
  const privacyOff: PrivacyPreferencesDTO = {
    ...privacyOn,
    aiPersonalizationEnabled: false,
  };
  const unpersonalized = buildPersonalizedPlanningState({
    travelPrefs,
    privacyPrefs: privacyOff,
  });
  const defaults = createInitialTripPlanningState();
  assert.equal(unpersonalized.origin, null);
  assert.equal(unpersonalized.transport.mode, defaults.transport.mode);
  assert.equal(unpersonalized.preferences.dietaryPreferences, "");
});

