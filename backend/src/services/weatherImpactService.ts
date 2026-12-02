import type {
  ActivityWeatherImpactDTO,
  CustomPackingItem,
  DayWeatherBundleDTO,
  GeneratedItinerary,
  ItineraryActivity,
  ItineraryDay,
  NormalizedWeatherObservation,
  OfficialWeatherAlert,
  RoutingTransportMode,
  WeatherImpactActivityCategory,
  WeatherImpactLevel,
  WeatherPackingSuggestionDTO,
} from "../types/shared.js";

const OFFICIAL_DISCLAIMER =
  "Automated weather assessment only — verify official advisories, road conditions, and local operator instructions before travel.";

export interface ImpactRuleThresholdConfig {
  heavyRainMm: number;
  moderateRainMm: number;
  highPrecipProbPct: number;
  heavySnowCm: number;
  anySnowCm: number;
  existingSnowDepthSignificantCm: number;
  strongWindKmh: number;
  gustDangerKmh: number;
  freezingTempC: number;
  extremeHeatTempC: number;
  lowVisibilityKm: number;
}

export const DEFAULT_IMPACT_THRESHOLDS: ImpactRuleThresholdConfig = {
  heavyRainMm: 20,
  moderateRainMm: 6,
  highPrecipProbPct: 65,
  heavySnowCm: 5,
  anySnowCm: 1,
  existingSnowDepthSignificantCm: 15,
  strongWindKmh: 38,
  gustDangerKmh: 55,
  freezingTempC: 0,
  extremeHeatTempC: 38,
  lowVisibilityKm: 1.5,
};

export function classifyActivityWeatherCategory(
  activity: ItineraryActivity,
  transportMode?: RoutingTransportMode | string
): WeatherImpactActivityCategory {
  const hay =
    `${activity.category} ${activity.name} ${activity.description}`.toLowerCase();

  if (/\b(raft|kayak|snorkel|scuba|surf|jet ski|parasail|swim|water sport)\b/.test(hay)) {
    return "water_sports";
  }
  if (/\b(boat|ferry|cruise|shikara|houseboat|lake ride|backwater)\b/.test(hay)) {
    return "boating";
  }
  if (/\b(trek|hike|hiking|trail|summit|ridge|pass|glacier|valley walk)\b/.test(hay)) {
    return "trekking";
  }
  if (/\b(camp|camping|tent|glamping|bonfire)\b/.test(hay)) {
    return "camping";
  }
  if (/\b(paragliding|zipline|ski|snowboard|bungee|atv|climbing|adventure|safari)\b/.test(hay)) {
    return "adventure";
  }
  if (/\b(temple|monastery|mosque|church|gurudwara|shrine|spiritual|ghat|aarti)\b/.test(hay)) {
    return "spiritual_visit";
  }
  if (/\b(museum|gallery|mall|cinema|spa|cooking class|indoor|cafe hopping|palace interior)\b/.test(hay)) {
    return "indoor";
  }
  if (/\b(drive|driving|transfer|highway|road|depart|return|transit|tunnel|ghat road)\b/.test(hay)) {
    if (
      transportMode === "car" ||
      transportMode === "bike" ||
      /\b(mountain|pass|ridge|tunnel|ghat|hill|alpine|snow|ladakh|manali|shimla|spiti|munnar|darjeeling|sikkim|coorg)\b/.test(
        `${hay} ${activity.location.toLowerCase()}`
      )
    ) {
      return "mountain_driving";
    }
    return "long_distance_travel";
  }

  return "outdoor_sightseeing";
}

function elevateLevel(
  current: WeatherImpactLevel,
  next: WeatherImpactLevel
): WeatherImpactLevel {
  const rank: Record<WeatherImpactLevel, number> = {
    insufficient_data: 0,
    no_concern: 1,
    potential_disruption: 2,
    significant_disruption: 3,
  };
  return rank[next] > rank[current] ? next : current;
}

export const WeatherImpactService = {
  assessActivityImpact(input: {
    activity: ItineraryActivity;
    observation: NormalizedWeatherObservation | null;
    officialAlerts?: OfficialWeatherAlert[];
    transportMode?: RoutingTransportMode | string;
    thresholds?: ImpactRuleThresholdConfig;
  }): ActivityWeatherImpactDTO {
    const t = input.thresholds ?? DEFAULT_IMPACT_THRESHOLDS;
    const category = classifyActivityWeatherCategory(
      input.activity,
      input.transportMode
    );
    const obs = input.observation;
    const alerts = input.officialAlerts ?? [];

    if (
      !obs ||
      obs.dataStatus === "unavailable" ||
      (obs.horizonKind !== "current" && obs.horizonKind !== "short_term_forecast")
    ) {
      return {
        activityId: input.activity.id,
        activityName: input.activity.name,
        locationName: input.activity.location,
        category,
        impactLevel: "insufficient_data",
        headline: "Live forecast unavailable for this date",
        reasons: [
          obs?.horizonKind === "historical_climate"
            ? "Date falls beyond the short-term forecast horizon; only historical climate guidance is shown."
            : "Date-specific weather metrics were not available for assessment.",
        ],
        recommendations: [
          "Re-check live forecasts within 16 days of departure before finalizing timings.",
        ],
        officialAdvisoryNotice: OFFICIAL_DISCLAIMER,
      };
    }

    let level: WeatherImpactLevel = "no_concern";
    const reasons: string[] = [];
    const recommendations: string[] = [];

    const windMax = Math.max(obs.windSpeedKmh ?? 0, obs.windGustKmh ?? 0);
    const isOutdoorSensitive = category !== "indoor";

    if (alerts.length > 0 && isOutdoorSensitive) {
      level = elevateLevel(level, "significant_disruption");
      reasons.push(`Official weather warning active: ${alerts[0].event}.`);
      recommendations.push("Follow local meteorological authority instructions.");
    }

    if (obs.conditionCode === "thunderstorm" && isOutdoorSensitive) {
      level = elevateLevel(level, "significant_disruption");
      reasons.push("Thunderstorm risk forecasted for this area.");
      recommendations.push(
        "Avoid exposed ridges, open water, and tall trees; keep an indoor backup."
      );
    }

    if (
      obs.rainfallMm !== null &&
      obs.rainfallMm >= t.heavyRainMm &&
      isOutdoorSensitive
    ) {
      level = elevateLevel(level, "significant_disruption");
      reasons.push(`Heavy rain expected (~${obs.rainfallMm} mm).`);
      recommendations.push("Carry waterproof outerwear or move outdoor slots indoors.");
    } else if (
      ((obs.rainfallMm !== null && obs.rainfallMm >= t.moderateRainMm) ||
        (obs.precipitationProbabilityPct !== null &&
          obs.precipitationProbabilityPct >= t.highPrecipProbPct)) &&
      isOutdoorSensitive
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(
        obs.precipitationProbabilityPct !== null
          ? `Rain likely (${obs.precipitationProbabilityPct}% precipitation chance).`
          : `Moderate rainfall expected (${obs.rainfallMm} mm).`
      );
      recommendations.push("Pack rain protection and allow buffer time.");
    }

    // Snowfall & freezing intelligence (strictly differentiates fresh snowfall vs snow depth)
    if (obs.snowfallCm !== null && obs.snowfallCm >= t.heavySnowCm) {
      if (
        category === "mountain_driving" ||
        category === "trekking" ||
        category === "camping" ||
        category === "adventure"
      ) {
        level = elevateLevel(level, "significant_disruption");
      } else if (isOutdoorSensitive) {
        level = elevateLevel(level, "potential_disruption");
      }
      reasons.push(`Fresh snowfall forecasted (~${obs.snowfallCm} cm).`);
      recommendations.push(
        "Verify local highway/pass advisories and carry traction/winter gear."
      );
    } else if (obs.snowfallCm !== null && obs.snowfallCm >= t.anySnowCm) {
      if (category === "mountain_driving" || category === "trekking" || category === "adventure") {
        level = elevateLevel(level, "potential_disruption");
        reasons.push(`Light snowfall forecasted (~${obs.snowfallCm} cm).`);
      }
    }

    if (
      obs.snowDepthCm !== null &&
      obs.snowDepthCm >= t.existingSnowDepthSignificantCm &&
      (category === "trekking" || category === "camping" || category === "mountain_driving")
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(
        `Existing snow accumulation noted (~${obs.snowDepthCm} cm on ground).`
      );
      recommendations.push("Confirm trail/pass conditions with local operators.");
    }

    if (
      obs.tempMinC !== null &&
      obs.tempMinC <= t.freezingTempC &&
      (category === "camping" ||
        category === "mountain_driving" ||
        category === "trekking" ||
        category === "water_sports")
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(`Freezing lows forecasted (down to ${obs.tempMinC}°C).`);
      recommendations.push("Prepare sub-zero layers and beware icy morning surfaces.");
    }

    if (
      obs.windGustKmh !== null &&
      obs.windGustKmh >= t.gustDangerKmh &&
      (category === "water_sports" ||
        category === "boating" ||
        category === "camping" ||
        category === "adventure" ||
        category === "trekking")
    ) {
      level = elevateLevel(level, "significant_disruption");
      reasons.push(`Strong wind gusts forecasted (up to ${obs.windGustKmh} km/h).`);
      recommendations.push("Confirm marine/cable-car/outdoor operator operations.");
    } else if (
      windMax >= t.strongWindKmh &&
      (category === "water_sports" || category === "boating" || category === "adventure")
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(`Breezy conditions forecasted (~${windMax} km/h).`);
    }

    if (
      obs.tempMaxC !== null &&
      obs.tempMaxC >= t.extremeHeatTempC &&
      isOutdoorSensitive
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(`High afternoon heat expected (up to ${obs.tempMaxC}°C).`);
      recommendations.push("Shift strenuous outdoor sightseeing before 10:30 or after 16:30.");
    }

    if (
      obs.visibilityKm !== null &&
      obs.visibilityKm <= t.lowVisibilityKm &&
      (category === "mountain_driving" ||
        category === "long_distance_travel" ||
        category === "boating")
    ) {
      level = elevateLevel(level, "potential_disruption");
      reasons.push(`Reduced visibility periods (~${obs.visibilityKm} km min).`);
      recommendations.push("Avoid late-night or pre-dawn driving in fog.");
    }

    if (category === "indoor" && reasons.length === 0) {
      reasons.push("Indoor venue is generally insulated from outdoor weather.");
    }

    const headline =
      level === "significant_disruption"
        ? "Significant weather disruption likely"
        : level === "potential_disruption"
          ? "Potential weather caution"
          : "No identified weather concern";

    return {
      activityId: input.activity.id,
      activityName: input.activity.name,
      locationName: input.activity.location,
      category,
      impactLevel: level,
      headline,
      reasons:
        reasons.length > 0
          ? reasons
          : ["Forecasted conditions align well with this activity type."],
      recommendations,
      officialAdvisoryNotice: OFFICIAL_DISCLAIMER,
    };
  },

  buildSnowfallInsight(
    obsList: NormalizedWeatherObservation[]
  ): DayWeatherBundleDTO["snowfallInsight"] {
    const valid = obsList.filter((o) => o.dataStatus !== "unavailable");
    if (valid.length === 0) return null;

    const snowfalls = valid
      .map((o) => o.snowfallCm)
      .filter((v): v is number => v !== null);
    const snowDepths = valid
      .map((o) => o.snowDepthCm)
      .filter((v): v is number => v !== null);
    const minTemps = valid
      .map((o) => o.tempMinC)
      .filter((v): v is number => v !== null);

    const maxSnowfall = snowfalls.length > 0 ? Math.max(...snowfalls) : null;
    const maxSnowDepth = snowDepths.length > 0 ? Math.max(...snowDepths) : null;
    const minTemp = minTemps.length > 0 ? Math.min(...minTemps) : null;

    const hasForecastSnowfall = maxSnowfall !== null && maxSnowfall > 0;
    const hasExistingSnowDepth = maxSnowDepth !== null && maxSnowDepth >= 1;
    const freezingRisk = minTemp !== null && minTemp <= 0;

    if (!hasForecastSnowfall && !hasExistingSnowDepth && !freezingRisk) {
      return null;
    }

    const parts: string[] = [];
    if (hasForecastSnowfall) {
      parts.push(`Fresh snowfall forecast: up to ${maxSnowfall} cm.`);
    }
    if (hasExistingSnowDepth) {
      parts.push(`Existing snowpack/depth model est.: ~${maxSnowDepth} cm.`);
    }
    if (freezingRisk) {
      parts.push(`Sub-zero low around ${minTemp}°C increases frost/black-ice risk.`);
    }

    return {
      hasForecastSnowfall,
      hasExistingSnowDepth,
      snowfallCm: maxSnowfall,
      snowDepthCm: maxSnowDepth,
      freezingRisk,
      summary: parts.join(" "),
      disclaimer:
        "Snowfall forecasts and model snow depths do not indicate official road status; confirm highway/pass accessibility locally.",
    };
  },

  generatePackingSuggestions(input: {
    days: DayWeatherBundleDTO[];
    itinerary: GeneratedItinerary;
    existingBuiltInItems?: { item: string }[];
    existingCustomItems?: CustomPackingItem[];
  }): WeatherPackingSuggestionDTO[] {
    const existingSet = new Set<string>([
      ...(input.existingBuiltInItems ?? input.itinerary.packingChecklist).map((p) =>
        p.item.trim().toLowerCase()
      ),
      ...(input.existingCustomItems ?? []).map((p) =>
        p.item.trim().toLowerCase()
      ),
    ]);

    const triggers = {
      cold: false,
      snowfall: false,
      rain: false,
      hot: false,
      sunlight: false,
      wind: false,
      outdoor: false,
    };

    for (const day of input.days) {
      for (const loc of day.locations) {
        const o = loc.observation;
        const h = loc.historicalGuidance;
        const tMin = o?.tempMinC ?? h?.meanTempMinC ?? null;
        const tMax = o?.tempMaxC ?? h?.meanTempMaxC ?? null;
        const precipProb = o?.precipitationProbabilityPct ?? null;
        const rainMm = o?.rainfallMm ?? null;
        const snowCm = o?.snowfallCm ?? h?.avgSnowfallCm ?? null;
        const snowDepth = o?.snowDepthCm ?? null;
        const wind = Math.max(o?.windSpeedKmh ?? 0, o?.windGustKmh ?? 0);

        if (tMin !== null && tMin <= 10) triggers.cold = true;
        if ((snowCm !== null && snowCm >= 0.5) || (snowDepth !== null && snowDepth >= 2)) {
          triggers.snowfall = true;
          triggers.cold = true;
        }
        if (
          (rainMm !== null && rainMm >= 3) ||
          (precipProb !== null && precipProb >= 50) ||
          (h?.avgMonthlyRainfallMm !== null && (h?.avgMonthlyRainfallMm ?? 0) >= 90)
        ) {
          triggers.rain = true;
        }
        if (tMax !== null && tMax >= 31) {
          triggers.hot = true;
          triggers.sunlight = true;
        }
        if (o?.conditionCode === "clear" || o?.conditionCode === "partly_cloudy") {
          triggers.sunlight = true;
        }
        if (wind >= 35) triggers.wind = true;
      }

      if (
        day.activityImpacts.some(
          (i) =>
            i.category === "trekking" ||
            i.category === "camping" ||
            i.category === "adventure"
        )
      ) {
        triggers.outdoor = true;
      }
    }

    const candidates: WeatherPackingSuggestionDTO[] = [];
    const pushIfNew = (item: WeatherPackingSuggestionDTO) => {
      const normalized = item.item.trim().toLowerCase();
      if (existingSet.has(normalized)) return;
      if (candidates.some((c) => c.item.trim().toLowerCase() === normalized)) return;
      candidates.push(item);
    };

    if (triggers.rain) {
      pushIfNew({
        suggestionId: "wp-rain-jacket",
        item: "Waterproof Rain Jacket or Poncho",
        category: "Clothing",
        essential: true,
        reason: "Forecast or seasonal data indicates rain showers.",
        trigger: "rain",
      });
      pushIfNew({
        suggestionId: "wp-dry-pouch",
        item: "Waterproof Phone & Electronics Pouch",
        category: "Gear",
        essential: false,
        reason: "Protects electronics during wet-weather sightseeing or transit.",
        trigger: "rain",
      });
    }
    if (triggers.cold) {
      pushIfNew({
        suggestionId: "wp-thermal-layers",
        item: "Insulated Thermal Base Layers",
        category: "Clothing",
        essential: true,
        reason: "Cool or freezing overnight lows expected (<= 10°C).",
        trigger: "cold",
      });
      pushIfNew({
        suggestionId: "wp-warm-beanie-gloves",
        item: "Warm Gloves & Wool Beanie",
        category: "Clothing",
        essential: true,
        reason: "Essential cold-weather protection for mornings and evenings.",
        trigger: "cold",
      });
    }
    if (triggers.snowfall) {
      pushIfNew({
        suggestionId: "wp-snow-boots",
        item: "Waterproof Grip Footwear / Snow Socks",
        category: "Clothing",
        essential: true,
        reason: "Snowfall or snowpack conditions detected.",
        trigger: "snowfall",
      });
    }
    if (triggers.wind) {
      pushIfNew({
        suggestionId: "wp-windbreaker",
        item: "Windproof Outer Shell",
        category: "Clothing",
        essential: false,
        reason: "Gusty or windy conditions forecasted (>= 35 km/h).",
        trigger: "wind",
      });
    }
    if (triggers.hot) {
      pushIfNew({
        suggestionId: "wp-electrolytes",
        item: "Reusable Insulated Water Bottle & Electrolytes",
        category: "Health",
        essential: true,
        reason: "Warm daytime highs (>= 31°C) require steady hydration.",
        trigger: "hot",
      });
    }
    if (triggers.sunlight) {
      pushIfNew({
        suggestionId: "wp-sunscreen-uv",
        item: "SPF 50+ Sunscreen & UV Sunglasses",
        category: "Health",
        essential: true,
        reason: "High sun exposure during clear or outdoor hours.",
        trigger: "sunlight",
      });
    }
    if (triggers.outdoor) {
      pushIfNew({
        suggestionId: "wp-trail-grip",
        item: "Sturdy Non-Slip Trail Shoes",
        category: "Gear",
        essential: true,
        reason: "Outdoor trekking, camping, or adventure activities scheduled.",
        trigger: "outdoor",
      });
    }

    return candidates;
  },
};

export function summarizeDayOverallImpact(
  impacts: ActivityWeatherImpactDTO[]
): { level: WeatherImpactLevel; summary: string } {
  if (impacts.length === 0) {
    return {
      level: "insufficient_data",
      summary: "No activity weather assessments available.",
    };
  }
  let highest: WeatherImpactLevel = "insufficient_data";
  let significantCount = 0;
  let potentialCount = 0;
  let availableCount = 0;

  for (const item of impacts) {
    if (item.impactLevel !== "insufficient_data") availableCount += 1;
    if (item.impactLevel === "significant_disruption") significantCount += 1;
    if (item.impactLevel === "potential_disruption") potentialCount += 1;
    highest = elevateLevel(highest, item.impactLevel);
  }

  if (availableCount === 0) {
    return {
      level: "insufficient_data",
      summary: "Outside live forecast window — seasonal climate guidance only.",
    };
  }
  if (significantCount > 0) {
    return {
      level: "significant_disruption",
      summary: `${significantCount} activity spot(s) face significant weather disruption.`,
    };
  }
  if (potentialCount > 0) {
    return {
      level: "potential_disruption",
      summary: `${potentialCount} activity spot(s) need weather precautions.`,
    };
  }
  return {
    level: "no_concern",
    summary: "Forecast looks favorable for planned day activities.",
  };
}

