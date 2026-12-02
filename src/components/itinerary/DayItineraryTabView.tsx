import React from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  BedDouble,
  Wallet,
  Lightbulb,
  Navigation,
  Sparkles,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import ActivityTimeline from "./ActivityTimeline";
import DayWeatherCard from "../weather/DayWeatherCard";
import type {
  AssistantModificationContext,
  ItineraryActivity,
  StoredItineraryDTO,
  TripWeatherSnapshotDTO,
} from "../../types/aiItinerary";
import {
  computeDayProgress,
  formatCurrencyAmount,
  formatDurationMinutes,
  getDayCalendarDate,
  getDayEstimatedTransit,
  getDayStartEndLocations,
  getEffectiveUserState,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface DayItineraryTabViewProps {
  record: StoredItineraryDTO;
  selectedDayNumber: number;
  weatherSnapshot?: TripWeatherSnapshotDTO | null;
  isWeatherLoading?: boolean;
  isWeatherRefreshing?: boolean;
  isOfflineMode?: boolean;
  onRefreshWeather?: () => void;
  onSelectDay: (dayNumber: number) => void;
  onSelectActivity: (activity: ItineraryActivity) => void;
  onOpenAssistant?: (
    context: AssistantModificationContext,
    prefillPrompt?: string
  ) => void;
}

export default function DayItineraryTabView({
  record,
  selectedDayNumber,
  weatherSnapshot = null,
  isWeatherLoading = false,
  isWeatherRefreshing = false,
  isOfflineMode = false,
  onRefreshWeather,
  onSelectDay,
  onSelectActivity,
  onOpenAssistant,
}: DayItineraryTabViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { itinerary } = record;
  const userState = getEffectiveUserState(record);
  const days = itinerary.days;

  if (days.length === 0) {
    return (
      <SurfaceCard>
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          No daily itinerary schedule is available for this trip.
        </Text>
      </SurfaceCard>
    );
  }

  const clampedIdx = Math.max(
    0,
    Math.min(
      days.length - 1,
      days.findIndex((d) => d.dayNumber === selectedDayNumber)
    )
  );
  const selectedIdx = clampedIdx >= 0 ? clampedIdx : 0;
  const day = days[selectedIdx];
  const dayDate = getDayCalendarDate(record, day.dayNumber);
  const dayProgress = computeDayProgress(day, userState.activityProgress);
  const { startLocation, endLocation } = getDayStartEndLocations(
    record,
    selectedIdx
  );
  const { transitMinutes, distanceLabel } = getDayEstimatedTransit(day);
  const transitDurationLabel = formatDurationMinutes(transitMinutes);

  const dayAlternatives = itinerary.alternativeActivities.filter(
    (alt) => alt.dayNumber === day.dayNumber
  );

  const dailyGroupExpense = formatCurrencyAmount(
    day.estimatedDailyExpenses.groupAmount,
    day.estimatedDailyExpenses.currency
  );
  const dailyPerPersonExpense = formatCurrencyAmount(
    day.estimatedDailyExpenses.perPersonAmount,
    day.estimatedDailyExpenses.currency
  );

  return (
    <View style={{ gap: spacing.md }}>
      {/* Horizontally Scrollable Day Selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs, paddingRight: spacing.xs }}
      >
        {days.map((item) => {
          const isSelected = item.dayNumber === day.dayNumber;
          const dateLabel = getDayCalendarDate(record, item.dayNumber);
          const itemProgress = computeDayProgress(
            item,
            userState.activityProgress
          );
          return (
            <TouchableOpacity
              key={item.dayNumber}
              onPress={() => onSelectDay(item.dayNumber)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Day ${item.dayNumber}${
                dateLabel ? `, ${dateLabel}` : ""
              }`}
              style={[
                styles.dayPill,
                {
                  minHeight: sizes.touchTargetMin,
                  backgroundColor: isSelected ? colors.primary : colors.surface,
                  borderColor: isSelected ? colors.primary : colors.border,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.sm + 4,
                  paddingVertical: spacing.xs,
                },
              ]}
            >
              <Text
                style={[
                  typography.label,
                  { color: isSelected ? colors.onPrimary : colors.textPrimary },
                ]}
              >
                Day {item.dayNumber}
              </Text>
              <Text
                style={[
                  typography.caption,
                  {
                    color: isSelected
                      ? colors.onPrimary
                      : colors.textSecondary,
                    opacity: isSelected ? 0.9 : 1,
                  },
                ]}
              >
                {dateLabel ||
                  `${itemProgress.completed}/${itemProgress.total} done`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Previous / Next Day Controls */}
      {days.length > 1 && (
        <View style={styles.prevNextRow}>
          <TouchableOpacity
            onPress={() => onSelectDay(days[Math.max(0, selectedIdx - 1)].dayNumber)}
            disabled={selectedIdx === 0}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
            style={[
              styles.navButton,
              {
                minHeight: sizes.touchTargetMin,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.button,
                opacity: selectedIdx === 0 ? 0.45 : 1,
              },
            ]}
          >
            <ChevronLeft size={sizes.icon.sm} color={colors.textPrimary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Previous Day
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              onSelectDay(days[Math.min(days.length - 1, selectedIdx + 1)].dayNumber)
            }
            disabled={selectedIdx === days.length - 1}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Next day"
            style={[
              styles.navButton,
              {
                minHeight: sizes.touchTargetMin,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.button,
                opacity: selectedIdx === days.length - 1 ? 0.45 : 1,
              },
            ]}
          >
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Next Day
            </Text>
            <ChevronRight size={sizes.icon.sm} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Selected Day Overview Card */}
      <SurfaceCard style={{ gap: spacing.sm }}>
        <View style={styles.dayTitleHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[typography.caption, { color: colors.secondary }]}>
              DAY {day.dayNumber}
              {dayDate ? ` · ${dayDate.toUpperCase()}` : ""} ·{" "}
              {day.primaryDestination.toUpperCase()}
            </Text>
            <Text
              style={[
                typography.h2,
                { color: colors.textPrimary, marginTop: 2 },
              ]}
            >
              {day.title}
            </Text>
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginTop: 4 },
              ]}
            >
              {day.theme}
            </Text>
          </View>
          {onOpenAssistant && (
            <TouchableOpacity
              onPress={() =>
                onOpenAssistant({
                  entrySource: "day",
                  selectedDayNumber: day.dayNumber,
                })
              }
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Ask AI about Day ${day.dayNumber}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                backgroundColor: colors.aiSoft,
                borderRadius: radius.pill,
                paddingHorizontal: 10,
                paddingVertical: 6,
                minHeight: 36,
              }}
            >
              <Sparkles size={sizes.icon.xs} color={colors.ai} />
              <Text style={[typography.label, { color: colors.ai }]}>
                Ask AI
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Start / End / Transit / Expense Facts */}
        <View
          style={[
            styles.infoBox,
            {
              backgroundColor: colors.background,
              borderColor: colors.divider,
              borderRadius: radius.md,
              padding: spacing.sm,
              gap: spacing.xs,
            },
          ]}
        >
          <View style={[styles.infoRow, { gap: spacing.xs }]}>
            <MapPin size={sizes.icon.xs + 2} color={colors.primary} />
            <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
              From <Text style={{ color: colors.textPrimary }}>{startLocation}</Text> to{" "}
              <Text style={{ color: colors.textPrimary }}>{endLocation}</Text>
            </Text>
          </View>

          <View style={[styles.infoRow, { gap: spacing.xs }]}>
            <Navigation size={sizes.icon.xs + 2} color={colors.secondary} />
            <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
              {transitDurationLabel
                ? `Est. scheduled transit: ${transitDurationLabel} · ${distanceLabel}`
                : distanceLabel}
            </Text>
          </View>

          <View style={[styles.infoRow, { gap: spacing.xs }]}>
            <Wallet size={sizes.icon.xs + 2} color={colors.warning} />
            <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
              Est. daily expense:{" "}
              {day.estimatedDailyExpenses.groupAmount !== null
                ? `${dailyGroupExpense} group (${dailyPerPersonExpense} / person)`
                : "Cost estimate unavailable"}
            </Text>
          </View>
        </View>

        {/* Day Progress */}
        <View style={{ gap: 6 }}>
          <View style={styles.progressHeader}>
            <Text style={[typography.caption, { color: colors.textPrimary }]}>
              Day {day.dayNumber} Progress: {dayProgress.completed} of{" "}
              {dayProgress.total} completed
              {dayProgress.skipped > 0 ? ` · ${dayProgress.skipped} skipped` : ""}
            </Text>
            <Text style={[typography.caption, { color: colors.primary }]}>
              {dayProgress.completedPercent}%
            </Text>
          </View>
          <View
            style={[
              styles.progressTrack,
              { backgroundColor: colors.surfaceMuted, borderRadius: radius.pill },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${dayProgress.completedPercent}%`,
                  backgroundColor: colors.secondary,
                  borderRadius: radius.pill,
                },
              ]}
            />
          </View>
        </View>
      </SurfaceCard>

      {/* Compact Day Weather Summary & Expandable Details Sheet */}
      <DayWeatherCard
        snapshot={weatherSnapshot}
        dayBundle={
          weatherSnapshot?.days?.find((d) => d.dayNumber === day.dayNumber) ??
          null
        }
        isLoading={isWeatherLoading}
        isRefreshing={isWeatherRefreshing}
        isOffline={isOfflineMode}
        onRefresh={onRefreshWeather}
        onModifyWithAI={
          !isOfflineMode && onOpenAssistant
            ? (suggestedPrompt) =>
                onOpenAssistant(
                  {
                    entrySource: "day",
                    selectedDayNumber: day.dayNumber,
                  },
                  suggestedPrompt
                )
            : undefined
        }
      />

      {/* Activity Timeline for Selected Day Only */}
      <View style={{ gap: spacing.xs }}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Schedule & Activities
        </Text>
        <ActivityTimeline
          activities={day.activities}
          activityProgress={userState.activityProgress}
          activityNotes={userState.activityNotes}
          onSelectActivity={onSelectActivity}
        />
      </View>

      {/* Overnight Accommodation Recommendation */}
      {day.overnightStay && (
        <SurfaceCard style={{ gap: spacing.xs }}>
          <View style={[styles.infoRow, { gap: spacing.xs }]}>
            <BedDouble size={sizes.icon.sm} color={colors.primary} />
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Overnight Recommendation
            </Text>
          </View>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {day.overnightStay.area} · {day.overnightStay.style}
          </Text>
          {day.overnightStay.estimatedCostPerNight !== undefined &&
            day.overnightStay.estimatedCostPerNight !== null && (
              <Text style={[typography.caption, { color: colors.warning }]}>
                Est.{" "}
                {formatCurrencyAmount(
                  day.overnightStay.estimatedCostPerNight,
                  day.estimatedDailyExpenses.currency
                )}{" "}
                / night (AI estimate)
              </Text>
            )}
          {day.overnightStay.note && (
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {day.overnightStay.note}
            </Text>
          )}
        </SurfaceCard>
      )}

      {/* Day-Specific Travel Tips & Backup Options */}
      {(day.estimatedDailyExpenses.breakdownNote || dayAlternatives.length > 0) && (
        <SurfaceCard style={{ gap: spacing.xs }}>
          <View style={[styles.infoRow, { gap: spacing.xs }]}>
            <Lightbulb size={sizes.icon.sm} color={colors.secondary} />
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Day {day.dayNumber} Tips & Alternatives
            </Text>
          </View>
          {day.estimatedDailyExpenses.breakdownNote ? (
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              • {day.estimatedDailyExpenses.breakdownNote}
            </Text>
          ) : null}
          {dayAlternatives.map((alt, idx) => (
            <Text
              key={`alt-${idx}`}
              style={[typography.body, { color: colors.textSecondary }]}
            >
              • Optional swap ({alt.category}): {alt.title} — {alt.reason}
            </Text>
          ))}
        </SurfaceCard>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dayPill: {
    borderWidth: 1,
    justifyContent: "center",
    minWidth: 96,
  },
  prevNextRow: {
    flexDirection: "row",
    gap: 10,
  },
  navButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    gap: 4,
    paddingHorizontal: 10,
  },
  dayTitleHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  infoBox: {
    borderWidth: 1,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressTrack: {
    height: 6,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
  },
});
