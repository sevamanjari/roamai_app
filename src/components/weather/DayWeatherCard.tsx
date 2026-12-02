import React, { useMemo, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  RefreshCw,
  Sparkles,
  X,
  AlertTriangle,
  WifiOff,
  Mountain,
  Sun,
  CloudSun,
  Cloud,
  CloudRain,
  CloudLightning,
  CloudSnow,
  Wind,
  CloudOff,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type {
  DayWeatherBundleDTO,
  LocationDayWeatherEntry,
  TripWeatherSnapshotDTO,
  WeatherConditionCode,
} from "../../types/aiItinerary";
import { useTheme } from "../../theme";
import {
  buildObservationRainSummary,
  buildWeatherModifyPrompt,
  formatCentimeters,
  formatMillimeters,
  formatPercentage,
  formatShortClock,
  formatTempRange,
  formatTempValue,
  formatWindKmh,
  getHorizonBadgeMeta,
  getImpactBadgeMeta,
  isWeatherSnapshotStale,
} from "../../utils/weatherHelpers";

function WeatherConditionGlyph({
  code,
  size,
  color,
}: {
  code?: WeatherConditionCode | null;
  size: number;
  color: string;
}) {
  switch (code) {
    case "clear":
      return <Sun size={size} color={color} />;
    case "partly_cloudy":
      return <CloudSun size={size} color={color} />;
    case "cloudy":
    case "fog":
      return <Cloud size={size} color={color} />;
    case "drizzle":
    case "rain":
    case "heavy_rain":
      return <CloudRain size={size} color={color} />;
    case "thunderstorm":
      return <CloudLightning size={size} color={color} />;
    case "snow":
    case "heavy_snow":
    case "sleet":
      return <CloudSnow size={size} color={color} />;
    case "windy":
      return <Wind size={size} color={color} />;
    default:
      return <CloudOff size={size} color={color} />;
  }
}

interface DayWeatherCardProps {
  snapshot?: TripWeatherSnapshotDTO | null;
  dayBundle?: DayWeatherBundleDTO | null;
  isLoading?: boolean;
  isRefreshing?: boolean;
  isOffline?: boolean;
  onRefresh?: () => void;
  onModifyWithAI?: (suggestedPrompt: string) => void;
}

export default function DayWeatherCard({
  snapshot,
  dayBundle,
  isLoading = false,
  isRefreshing = false,
  isOffline = false,
  onRefresh,
  onModifyWithAI,
}: DayWeatherCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [sheetVisible, setSheetVisible] = useState(false);
  const [selectedLocIndex, setSelectedLocIndex] = useState(0);

  const isStale = useMemo(
    () => isWeatherSnapshotStale(snapshot),
    [snapshot]
  );

  const activeEntry: LocationDayWeatherEntry | null = useMemo(() => {
    if (!dayBundle?.locations?.length) return null;
    return (
      dayBundle.locations[selectedLocIndex] ??
      dayBundle.locations[0] ??
      null
    );
  }, [dayBundle, selectedLocIndex]);

  if (isLoading && !dayBundle) {
    return (
      <SurfaceCard style={{ padding: spacing.sm + 2 }}>
        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            <CloudSun size={18} color={colors.secondaryAccessibleText} />
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Checking destination weather...
            </Text>
          </View>
        </View>
      </SurfaceCard>
    );
  }

  if (!dayBundle || !activeEntry) {
    return null;
  }

  const obs = activeEntry.observation;
  const climate = activeEntry.historicalGuidance;
  const horizonMeta = getHorizonBadgeMeta(dayBundle.horizonKind);
  const impactMeta = getImpactBadgeMeta(dayBundle.overallImpactLevel);

  const horizonStyle =
    horizonMeta.tone === "teal"
      ? { bg: colors.secondarySoft, fg: colors.secondaryAccessibleText }
      : horizonMeta.tone === "amber"
      ? { bg: colors.warningSoft, fg: colors.warning }
      : { bg: colors.surfaceMuted, fg: colors.textSecondary };

  const impactStyle =
    impactMeta.tone === "alert"
      ? { bg: colors.errorSoft, fg: colors.error }
      : impactMeta.tone === "caution"
      ? { bg: colors.warningSoft, fg: colors.warning }
      : impactMeta.tone === "ok"
      ? { bg: colors.successSoft, fg: colors.success }
      : { bg: colors.surfaceMuted, fg: colors.textSecondary };

  const tempRangeText = obs
    ? formatTempRange(obs.tempMinC, obs.tempMaxC)
    : climate
    ? formatTempRange(climate.meanTempMinC, climate.meanTempMaxC)
    : "Temp unavailable";

  const conditionText = obs
    ? obs.conditionLabel
    : climate
    ? `Typical ${climate.monthLabel} climate`
    : "Forecast unavailable";

  const secondaryMetric = obs
    ? buildObservationRainSummary(obs)
    : climate?.avgMonthlyRainfallMm !== null &&
      climate?.avgMonthlyRainfallMm !== undefined
    ? `Typical ~${Math.round(climate.avgMonthlyRainfallMm)} mm/mo`
    : "Rainfall stats unavailable";

  const hasSnowHighlight =
    (obs?.snowfallCm ?? 0) > 0 || (obs?.snowDepthCm ?? 0) > 0;

  const hasDisruption =
    dayBundle.overallImpactLevel === "potential_disruption" ||
    dayBundle.overallImpactLevel === "significant_disruption";

  const hasOfficialAlerts = (activeEntry.officialAlerts?.length ?? 0) > 0;

  return (
    <>
      <SurfaceCard style={{ padding: spacing.sm + 2, gap: spacing.xs + 2 }}>
        <TouchableOpacity
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Weather summary for ${dayBundle.primaryLocationName}. Tap for details.`}
          onPress={() => {
            setSelectedLocIndex(0);
            setSheetVisible(true);
          }}
          style={{ gap: spacing.xs + 2 }}
        >
          {/* Top Compact Header */}
          <View style={styles.rowBetween}>
            <View style={[styles.rowGap, { flex: 1 }]}>
              <WeatherConditionGlyph
                code={obs?.conditionCode}
                size={20}
                color={colors.secondaryAccessibleText}
              />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={[typography.label, { color: colors.textPrimary }]}
                >
                  {dayBundle.primaryLocationName} · {tempRangeText}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  {conditionText} · {secondaryMetric}
                  {obs?.windSpeedKmh !== null && obs?.windSpeedKmh !== undefined
                    ? ` · Wind ${Math.round(obs.windSpeedKmh)} km/h`
                    : ""}
                </Text>
              </View>
            </View>

            <View style={[styles.badge, { backgroundColor: horizonStyle.bg }]}>
              <Text style={[typography.caption, { color: horizonStyle.fg, fontWeight: "700" }]}>
                {horizonMeta.label}
              </Text>
            </View>
          </View>

          {/* Compact Status Chips */}
          <View style={styles.chipRow}>
            <View style={[styles.badge, { backgroundColor: impactStyle.bg }]}>
              <Text style={[typography.caption, { color: impactStyle.fg, fontWeight: "700" }]}>
                {impactMeta.label}
              </Text>
            </View>

            {hasSnowHighlight && (
              <View style={[styles.badge, { backgroundColor: colors.infoSoft }]}>
                <Text style={[typography.caption, { color: colors.info, fontWeight: "700" }]}>
                  {(obs?.snowfallCm ?? 0) > 0
                    ? `Fresh Snow ${obs?.snowfallCm?.toFixed(1)} cm`
                    : `Snow Cover ${obs?.snowDepthCm?.toFixed(1)} cm`}
                </Text>
              </View>
            )}

            {hasOfficialAlerts && (
              <View style={[styles.badge, { backgroundColor: colors.errorSoft }]}>
                <Text style={[typography.caption, { color: colors.error, fontWeight: "700" }]}>
                  Official Advisory ({activeEntry.officialAlerts.length})
                </Text>
              </View>
            )}

            {(isOffline || isStale) && (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: colors.warningSoft, flexDirection: "row", alignItems: "center", gap: 4 },
                ]}
              >
                <WifiOff size={11} color={colors.warning} />
                <Text style={[typography.caption, { color: colors.warning, fontWeight: "600" }]}>
                  {isOffline ? "Cached offline" : "Cached · Refresh"}
                </Text>
              </View>
            )}

            <Text
              style={[
                typography.caption,
                { color: colors.secondaryAccessibleText, marginLeft: "auto", fontWeight: "600" },
              ]}
            >
              Details ›
            </Text>
          </View>
        </TouchableOpacity>

        {/* Subtle AI Weather Adjustment Trigger */}
        {hasDisruption && onModifyWithAI && (
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Ask AI to adjust this day for weather"
            onPress={() =>
              onModifyWithAI(
                buildWeatherModifyPrompt({
                  dayNumber: dayBundle.dayNumber,
                  locationName: dayBundle.primaryLocationName,
                  impactSummary: dayBundle.impactSummary,
                  conditionSummary: `${conditionText}, ${tempRangeText}`,
                })
              )
            }
            style={[
              styles.aiAdjustRow,
              {
                backgroundColor: colors.aiSoft,
                borderRadius: radius.sm,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs + 2,
              },
            ]}
          >
            <Sparkles size={14} color={colors.ai} />
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: colors.ai, fontWeight: "700", flex: 1 }]}
            >
              {dayBundle.impactSummary} · Adapt Day {dayBundle.dayNumber} with AI
            </Text>
          </TouchableOpacity>
        )}
      </SurfaceCard>

      {/* Expandable Weather Details Bottom Sheet */}
      <Modal
        visible={sheetVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSheetVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.background,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
              },
            ]}
          >
            {/* Header */}
            <View
              style={[
                styles.sheetHeader,
                {
                  borderBottomColor: colors.border,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm + 4,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[typography.caption, { color: colors.secondary }]}>
                  DAY {dayBundle.dayNumber} WEATHER
                  {dayBundle.dateLabel ? ` · ${dayBundle.dateLabel}` : ""}
                </Text>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  {activeEntry.locationName}
                </Text>
              </View>

              {!isOffline && onRefresh && (
                <TouchableOpacity
                  onPress={onRefresh}
                  disabled={isRefreshing}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh weather forecast"
                  style={[
                    styles.iconBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderRadius: radius.pill,
                      minWidth: sizes.touchTargetMin,
                      minHeight: sizes.touchTargetMin,
                    },
                  ]}
                >
                  <RefreshCw
                    size={16}
                    color={isRefreshing ? colors.textMuted : colors.primary}
                  />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => setSheetVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close weather details"
                style={[
                  styles.iconBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderRadius: radius.pill,
                    minWidth: sizes.touchTargetMin,
                    minHeight: sizes.touchTargetMin,
                  },
                ]}
              >
                <X size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={{
                padding: spacing.md,
                gap: spacing.md,
                paddingBottom: spacing.xl,
              }}
              showsVerticalScrollIndicator={false}
            >
              {/* Multi-location Day Switcher */}
              {dayBundle.locations.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing.xs + 2 }}
                >
                  {dayBundle.locations.map((loc, idx) => {
                    const selected = idx === selectedLocIndex;
                    return (
                      <TouchableOpacity
                        key={loc.locationKey}
                        onPress={() => setSelectedLocIndex(idx)}
                        style={[
                          styles.locPill,
                          {
                            backgroundColor: selected
                              ? colors.primary
                              : colors.surface,
                            borderColor: selected ? colors.primary : colors.border,
                            borderRadius: radius.pill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            {
                              color: selected ? colors.onPrimary : colors.textPrimary,
                              fontWeight: "600",
                            },
                          ]}
                        >
                          {loc.locationName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* Stale / Offline Banner */}
              {(isOffline || isStale) && (
                <View
                  style={[
                    styles.noticeBox,
                    { backgroundColor: colors.warningSoft, borderRadius: radius.md },
                  ]}
                >
                  <WifiOff size={16} color={colors.warning} />
                  <Text style={[typography.bodySm, { color: colors.warning, flex: 1 }]}>
                    {isOffline
                      ? "Showing cached offline weather snapshot. Connect to the internet to check updated conditions."
                      : "Cached forecast has passed its refresh window. Tap Refresh above for current data."}
                  </Text>
                </View>
              )}

              {/* Official Weather Advisories */}
              {activeEntry.officialAlerts.map((alert) => (
                <View
                  key={alert.id}
                  style={[
                    styles.noticeBox,
                    { backgroundColor: colors.errorSoft, borderRadius: radius.md },
                  ]}
                >
                  <AlertTriangle size={16} color={colors.error} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[typography.label, { color: colors.error }]}>
                      Official Warning: {alert.event}
                    </Text>
                    <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
                      {alert.description}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      Source: {alert.senderName}
                    </Text>
                  </View>
                </View>
              ))}

              {/* Main Metrics */}
              {obs ? (
                <SurfaceCard style={{ gap: spacing.sm }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.rowGap}>
                      <WeatherConditionGlyph
                        code={obs.conditionCode}
                        size={28}
                        color={colors.secondaryAccessibleText}
                      />
                      <View>
                        <Text style={[typography.h2, { color: colors.textPrimary }]}>
                          {obs.currentTempC !== null
                            ? formatTempValue(obs.currentTempC)
                            : formatTempRange(obs.tempMinC, obs.tempMaxC)}
                        </Text>
                        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                          {obs.conditionLabel} · Min/Max{" "}
                          {formatTempRange(obs.tempMinC, obs.tempMaxC)}
                        </Text>
                      </View>
                    </View>
                    {obs.elevationMeters !== null && (
                      <View style={[styles.rowGap, { gap: 4 }]}>
                        <Mountain size={14} color={colors.textMuted} />
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          {Math.round(obs.elevationMeters)} m
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.metricsGrid}>
                    <MetricTile
                      label="Rain Prob."
                      value={formatPercentage(obs.precipitationProbabilityPct)}
                    />
                    <MetricTile
                      label="Rainfall"
                      value={formatMillimeters(obs.rainfallMm)}
                    />
                    <MetricTile
                      label="Wind / Gust"
                      value={`${formatWindKmh(obs.windSpeedKmh)} / ${formatWindKmh(
                        obs.windGustKmh
                      )}`}
                    />
                    <MetricTile
                      label="Feels Like"
                      value={formatTempRange(
                        obs.apparentTempMinC,
                        obs.apparentTempMaxC
                      )}
                    />
                    <MetricTile
                      label="Sunrise"
                      value={formatShortClock(obs.sunriseIso)}
                    />
                    <MetricTile
                      label="Sunset"
                      value={formatShortClock(obs.sunsetIso)}
                    />
                  </View>

                  {obs.note && (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {obs.note}
                    </Text>
                  )}
                </SurfaceCard>
              ) : climate ? (
                <SurfaceCard style={{ gap: spacing.xs + 2 }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Historical Climate Guidance ({climate.monthLabel})
                  </Text>
                  <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                    Reference Period: {climate.referencePeriodLabel}. Daily forecasts
                    open closer to departure.
                  </Text>
                  <View style={styles.metricsGrid}>
                    <MetricTile
                      label="Typical Range"
                      value={formatTempRange(climate.meanTempMinC, climate.meanTempMaxC)}
                    />
                    <MetricTile
                      label="Avg Monthly Rain"
                      value={formatMillimeters(climate.avgMonthlyRainfallMm)}
                    />
                    <MetricTile
                      label="Avg Snowfall"
                      value={formatCentimeters(climate.avgSnowfallCm)}
                    />
                    <MetricTile
                      label="Avg Snow Depth"
                      value={formatCentimeters(climate.avgSnowDepthCm)}
                    />
                  </View>
                  <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
                    {climate.snowfallPatternNote}
                  </Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard>
                  <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                    Weather data for this stop is currently unavailable. Check local
                    conditions prior to departure.
                  </Text>
                </SurfaceCard>
              )}

              {/* Dedicated Snowfall vs Existing Snow Depth Card */}
              {(dayBundle.snowfallInsight ||
                (obs &&
                  ((obs.snowfallCm ?? 0) > 0 ||
                    (obs.snowDepthCm ?? 0) > 0 ||
                    (obs.tempMinC ?? 99) <= 2))) && (
                <SurfaceCard style={{ gap: spacing.xs + 2 }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Snowfall & Freezing Conditions
                  </Text>
                  <View style={styles.metricsGrid}>
                    <MetricTile
                      label="Fresh Snowfall"
                      value={formatCentimeters(obs?.snowfallCm)}
                    />
                    <MetricTile
                      label="Snow Depth (Ground)"
                      value={formatCentimeters(obs?.snowDepthCm)}
                    />
                    <MetricTile
                      label="Snowfall Prob."
                      value={
                        obs?.snowfallProbabilityPct !== null &&
                        obs?.snowfallProbabilityPct !== undefined
                          ? formatPercentage(obs.snowfallProbabilityPct)
                          : "Not separately reported"
                      }
                    />
                  </View>
                  {dayBundle.snowfallInsight && (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {dayBundle.snowfallInsight.summary}{" "}
                      {dayBundle.snowfallInsight.disclaimer}
                    </Text>
                  )}
                </SurfaceCard>
              )}

              {/* Hourly Forecast Strip */}
              {obs && obs.hourly.length > 0 && (
                <SurfaceCard style={{ gap: spacing.xs + 2 }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Hourly Forecast
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: spacing.sm }}
                  >
                    {obs.hourly.slice(0, 12).map((pt) => (
                      <View
                        key={pt.timeIso}
                        style={[
                          styles.hourTile,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderRadius: radius.md,
                          },
                        ]}
                      >
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          {formatShortClock(pt.timeIso)}
                        </Text>
                        <WeatherConditionGlyph
                          code={pt.conditionCode}
                          size={16}
                          color={colors.secondaryAccessibleText}
                        />
                        <Text style={[typography.label, { color: colors.textPrimary }]}>
                          {formatTempValue(pt.temperatureC)}
                        </Text>
                        <Text style={[typography.caption, { color: colors.info }]}>
                          {pt.precipitationProbabilityPct !== null
                            ? `${Math.round(pt.precipitationProbabilityPct)}%`
                            : "—"}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                </SurfaceCard>
              )}

              {/* Activity Impact Assessments */}
              {dayBundle.activityImpacts.length > 0 && (
                <SurfaceCard style={{ gap: spacing.sm }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Activity Weather Impacts
                  </Text>
                  {dayBundle.activityImpacts.map((imp) => {
                    const meta = getImpactBadgeMeta(imp.impactLevel);
                    return (
                      <View
                        key={imp.activityId}
                        style={[
                          styles.impactRow,
                          {
                            borderTopColor: colors.divider,
                            paddingTop: spacing.xs + 2,
                          },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text
                            style={[
                              typography.label,
                              { color: colors.textPrimary, flex: 1 },
                            ]}
                          >
                            {imp.activityName}
                          </Text>
                          <Text
                            style={[
                              typography.caption,
                              {
                                color:
                                  meta.tone === "alert"
                                    ? colors.error
                                    : meta.tone === "caution"
                                    ? colors.warning
                                    : meta.tone === "ok"
                                    ? colors.success
                                    : colors.textSecondary,
                                fontWeight: "700",
                              },
                            ]}
                          >
                            {meta.label}
                          </Text>
                        </View>
                        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                          {imp.headline}
                        </Text>
                        {imp.recommendations[0] && (
                          <Text style={[typography.caption, { color: colors.textPrimary }]}>
                            Tip: {imp.recommendations[0]}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </SurfaceCard>
              )}

              {/* Disclaimers & Attribution */}
              <View style={{ gap: 4 }}>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {snapshot?.attributionText ||
                    obs?.attributionText ||
                    "Weather data by Open-Meteo.com"}
                </Text>
                {(snapshot?.disclaimers ?? []).slice(0, 2).map((line, i) => (
                  <Text key={i} style={[typography.caption, { color: colors.textMuted }]}>
                    {line}
                  </Text>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  const { colors, typography, radius } = useTheme();
  return (
    <View
      style={[
        styles.metricTile,
        { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm },
      ]}
    >
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text style={[typography.label, { color: colors.textPrimary }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  aiAdjustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "88%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  locPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metricTile: {
    width: "48%",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  hourTile: {
    width: 68,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 4,
  },
  impactRow: {
    borderTopWidth: 1,
    gap: 3,
  },
});
