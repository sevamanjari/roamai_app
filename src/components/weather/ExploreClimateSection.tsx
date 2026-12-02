import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Calendar } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type { HistoricalClimatePeriod } from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import { WeatherApiService } from "../../services/weatherService";
import { formatCentimeters, formatMillimeters, formatTempRange } from "../../utils/weatherHelpers";
import { useTheme } from "../../theme";

const MONTHS = [
  { num: 1, short: "Jan" },
  { num: 2, short: "Feb" },
  { num: 3, short: "Mar" },
  { num: 4, short: "Apr" },
  { num: 5, short: "May" },
  { num: 6, short: "Jun" },
  { num: 7, short: "Jul" },
  { num: 8, short: "Aug" },
  { num: 9, short: "Sep" },
  { num: 10, short: "Oct" },
  { num: 11, short: "Nov" },
  { num: 12, short: "Dec" },
];

interface ExploreClimateSectionProps {
  locationName: string;
  latitude?: number | null;
  longitude?: number | null;
  user?: AuthUser | null;
}

export default function ExploreClimateSection({
  locationName,
  latitude,
  longitude,
  user,
}: ExploreClimateSectionProps) {
  const { colors, typography, spacing, radius } = useTheme();
  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => new Date().getMonth() + 1
  );
  const [climate, setClimate] = useState<HistoricalClimatePeriod | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const hasCoords =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    typeof longitude === "number" &&
    Number.isFinite(longitude);

  useEffect(() => {
    if (!hasCoords) return;
    let cancelled = false;
    WeatherApiService.getHistoricalClimate(
      {
        lat: latitude!,
        lon: longitude!,
        month: selectedMonth,
        locationName,
      },
      user
    )
      .then((res) => {
        if (cancelled) return;
        setClimate(res);
        setErrorText(null);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorText("Historical climate summary unavailable offline.");
      });
    return () => {
      cancelled = true;
    };
  }, [hasCoords, latitude, longitude, selectedMonth, locationName, user]);

  if (!hasCoords) {
    return null;
  }

  return (
    <SurfaceCard style={{ gap: spacing.sm }}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Calendar size={18} color={colors.secondaryAccessibleText} />
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Seasonal Climate Guidance
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            { backgroundColor: colors.surfaceMuted, borderRadius: radius.pill },
          ]}
        >
          <Text style={[typography.caption, { color: colors.textSecondary, fontWeight: "600" }]}>
            Historical
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {MONTHS.map((m) => {
          const active = m.num === selectedMonth;
          return (
            <TouchableOpacity
              key={m.num}
              onPress={() => setSelectedMonth(m.num)}
              accessibilityRole="button"
              accessibilityLabel={`Show climate for ${m.short}`}
              style={[
                styles.monthPill,
                {
                  backgroundColor: active ? colors.primary : colors.surfaceMuted,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  {
                    color: active ? colors.onPrimary : colors.textSecondary,
                    fontWeight: active ? "700" : "500",
                  },
                ]}
              >
                {m.short}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {errorText && !climate ? (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          {errorText}
        </Text>
      ) : climate ? (
        <View style={{ gap: spacing.xs + 2 }}>
          <View style={styles.metricsRow}>
            <View
              style={[
                styles.metricBox,
                { backgroundColor: colors.surfaceMuted, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Typical Temp
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {formatTempRange(climate.meanTempMinC, climate.meanTempMaxC)}
              </Text>
            </View>
            <View
              style={[
                styles.metricBox,
                { backgroundColor: colors.surfaceMuted, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Avg Rainfall
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {formatMillimeters(climate.avgMonthlyRainfallMm)}
                {climate.rainyDaysEstimate !== null
                  ? ` (~${climate.rainyDaysEstimate}d)`
                  : ""}
              </Text>
            </View>
            <View
              style={[
                styles.metricBox,
                { backgroundColor: colors.surfaceMuted, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Avg Snowfall
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {formatCentimeters(climate.avgSnowfallCm)}
              </Text>
            </View>
          </View>

          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {climate.snowfallPatternNote}
          </Text>

          {climate.travelConsiderations.slice(0, 2).map((note, idx) => (
            <Text
              key={idx}
              style={[typography.caption, { color: colors.textPrimary }]}
            >
              • {note}
            </Text>
          ))}

          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Reference: {climate.referencePeriodLabel} · {climate.attributionText}.
            Not a live daily forecast.
          </Text>
        </View>
      ) : (
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          Loading typical {MONTHS[selectedMonth - 1]?.short} weather patterns...
        </Text>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  monthPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 8,
  },
  metricBox: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
  },
});
