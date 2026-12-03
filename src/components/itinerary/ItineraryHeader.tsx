import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  ArrowLeft,
  Bookmark,
  MoreVertical,
  Calendar,
  Users,
  Compass,
  Wallet,
  CheckCircle2,
  Clock,
  Share2,
  Bell,
} from "lucide-react-native";
import DestinationImage from "../explore/DestinationImage";
import SurfaceCard from "../SurfaceCard";
import type { StoredItineraryDTO } from "../../types/aiItinerary";
import {
  computeTripProgress,
  formatCurrencyAmount,
  formatItineraryDateSummary,
  formatTransportModeLabel,
  formatTravellerSummary,
  getEffectiveTripTitle,
  getEffectiveUserState,
  resolveItineraryCoverImage,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface ItineraryHeaderBarProps {
  title: string;
  isSaved: boolean;
  isSavingBookmark?: boolean;
  unreadAlertsCount?: number;
  onBack: () => void;
  onToggleSave: () => void;
  onSharePress?: () => void;
  onAlertsPress?: () => void;
  onOpenMenu: () => void;
}

export function ItineraryTopBar({
  title,
  isSaved,
  isSavingBookmark = false,
  unreadAlertsCount = 0,
  onBack,
  onToggleSave,
  onSharePress,
  onAlertsPress,
  onOpenMenu,
}: ItineraryHeaderBarProps) {
  const { colors, typography, spacing, sizes } = useTheme();

  return (
    <View
      style={[
        styles.topBar,
        {
          minHeight: sizes.headerMinHeight,
          paddingHorizontal: spacing.sm,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <TouchableOpacity
        onPress={onBack}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={[
          styles.iconButton,
          { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
        ]}
      >
        <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
      </TouchableOpacity>

      <Text
        style={[
          typography.h3,
          styles.topBarTitle,
          { color: colors.textPrimary, paddingHorizontal: spacing.xs },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>

      <View style={styles.rightActions}>
        {onAlertsPress && (
          <TouchableOpacity
            onPress={onAlertsPress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Weather alerts and notification settings"
            style={[
              styles.iconButton,
              { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
            ]}
          >
            <Bell
              size={sizes.icon.md - 1}
              color={unreadAlertsCount > 0 ? colors.warning : colors.textPrimary}
            />
            {unreadAlertsCount > 0 && (
              <View
                style={{
                  position: "absolute",
                  top: 9,
                  right: 9,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: colors.error,
                }}
              />
            )}
          </TouchableOpacity>
        )}

        {onSharePress && (
          <TouchableOpacity
            onPress={onSharePress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Share trip"
            style={[
              styles.iconButton,
              { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
            ]}
          >
            <Share2 size={sizes.icon.md - 1} color={colors.textPrimary} />
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={onToggleSave}
          disabled={isSavingBookmark}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={isSaved ? "Unsave trip" : "Save trip"}
          accessibilityState={{ selected: isSaved }}
          style={[
            styles.iconButton,
            { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
          ]}
        >
          <Bookmark
            size={sizes.icon.md}
            color={isSaved ? colors.primary : colors.textPrimary}
            fill={isSaved ? colors.accent : "transparent"}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onOpenMenu}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open trip actions menu"
          style={[
            styles.iconButton,
            { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
          ]}
        >
          <MoreVertical size={sizes.icon.md} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

interface ItineraryHeroSummaryProps {
  record: StoredItineraryDTO;
}

export function ItineraryHeroAndSummary({ record }: ItineraryHeroSummaryProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { itinerary } = record;
  const userState = getEffectiveUserState(record);
  const title = getEffectiveTripTitle(record);
  const cover = resolveItineraryCoverImage(record);
  const progress = computeTripProgress(itinerary, userState);

  const budget = itinerary.budgetBreakdown;
  const knownSubtotal = budget.items.reduce(
    (sum, item) =>
      sum +
      (item.includedInBudget && typeof item.groupAmount === "number"
        ? item.groupAmount
        : 0),
    0
  );
  const budgetText =
    budget.estimatedTotalGroupCost !== null
      ? formatCurrencyAmount(budget.estimatedTotalGroupCost, budget.currency)
      : knownSubtotal > 0
        ? `${formatCurrencyAmount(knownSubtotal, budget.currency)}+`
        : "Unavailable";

  const budgetSublabel =
    budget.estimatedTotalGroupCost !== null
      ? budget.hasUnknownCosts
        ? "Partial AI est."
        : "AI estimate"
      : knownSubtotal > 0
        ? "Partial est."
        : "No confirmed prices";

  return (
    <View style={{ gap: spacing.sm }}>
      <SurfaceCard padded={false}>
        {cover.imageUrl ? (
          <DestinationImage
            uri={cover.imageUrl}
            containerStyle={styles.heroImage}
            accessibilityLabel={`${cover.matchedName || title} cover image`}
          />
        ) : (
          <View
            style={[
              styles.heroFallbackBanner,
              {
                backgroundColor: colors.primarySoft,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 2,
                gap: spacing.xs,
              },
            ]}
          >
            <Compass size={sizes.icon.md} color={colors.primary} />
            <Text style={[typography.caption, { color: colors.primary }]}>
              Personalized AI Travel Plan · Curated cover photo unavailable
            </Text>
          </View>
        )}

        <View style={{ padding: spacing.md, gap: spacing.xs + 2 }}>
          <View style={[styles.badgeRow, { gap: spacing.xs }]}>
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: colors.secondarySoft,
                  borderRadius: radius.pill,
                  paddingHorizontal: spacing.xs + 4,
                  paddingVertical: 3,
                },
              ]}
            >
              <Text style={[typography.caption, { color: colors.secondary }]}>
                {formatTransportModeLabel(record)}
              </Text>
            </View>
            {userState.isSaved && (
              <View
                style={[
                  styles.chip,
                  {
                    backgroundColor: colors.accentSoft,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.xs + 4,
                    paddingVertical: 3,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.onAccent }]}>
                  Saved
                </Text>
              </View>
            )}
          </View>

          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            {title}
          </Text>

          <View style={[styles.metaRow, { gap: spacing.sm }]}>
            <View style={[styles.metaItem, { gap: 4 }]}>
              <Calendar size={sizes.icon.xs} color={colors.textSecondary} />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {formatItineraryDateSummary(record)}
              </Text>
            </View>
            <View style={[styles.metaItem, { gap: 4 }]}>
              <Users size={sizes.icon.xs} color={colors.textSecondary} />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {formatTravellerSummary(record)}
              </Text>
            </View>
          </View>

          {progress.total > 0 && (
            <View
              style={[
                styles.progressWrap,
                {
                  marginTop: spacing.xxs,
                  paddingTop: spacing.xs,
                  borderTopColor: colors.divider,
                  gap: 6,
                },
              ]}
            >
              <View style={styles.progressLabelRow}>
                <View style={[styles.metaItem, { gap: 4 }]}>
                  <CheckCircle2 size={sizes.icon.xs} color={colors.success} />
                  <Text style={[typography.caption, { color: colors.textPrimary }]}>
                    {progress.completed} of {progress.total} completed
                    {progress.skipped > 0 ? ` · ${progress.skipped} skipped` : ""}
                  </Text>
                </View>
                <Text style={[typography.caption, { color: colors.primary }]}>
                  {progress.completedPercent}%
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
                      width: `${progress.completedPercent}%`,
                      backgroundColor: colors.secondary,
                      borderRadius: radius.pill,
                    },
                  ]}
                />
              </View>
            </View>
          )}
        </View>
      </SurfaceCard>

      {/* Compact 3-item summary strip */}
      <View style={[styles.summaryGrid, { gap: spacing.xs }]}>
        <SurfaceCard style={styles.summaryTile}>
          <View style={[styles.tileHeader, { gap: 4 }]}>
            <Clock size={sizes.icon.xs} color={colors.primary} />
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Duration
            </Text>
          </View>
          <Text
            style={[typography.label, { color: colors.textPrimary, marginTop: 4 }]}
            numberOfLines={1}
          >
            {itinerary.totalDurationDays}{" "}
            {itinerary.totalDurationDays === 1 ? "Day" : "Days"}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Confirmed
          </Text>
        </SurfaceCard>

        <SurfaceCard style={styles.summaryTile}>
          <View style={[styles.tileHeader, { gap: 4 }]}>
            <Wallet size={sizes.icon.xs} color={colors.warning} />
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Est. Total
            </Text>
          </View>
          <Text
            style={[typography.label, { color: colors.textPrimary, marginTop: 4 }]}
            numberOfLines={1}
          >
            {budgetText}
          </Text>
          <Text
            style={[typography.caption, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {budgetSublabel}
          </Text>
        </SurfaceCard>

        <SurfaceCard style={styles.summaryTile}>
          <View style={[styles.tileHeader, { gap: 4 }]}>
            <Users size={sizes.icon.xs} color={colors.secondary} />
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Travellers
            </Text>
          </View>
          <Text
            style={[typography.label, { color: colors.textPrimary, marginTop: 4 }]}
            numberOfLines={1}
          >
            {itinerary.travellerCount}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {itinerary.travellerCount === 1 ? "Person" : "People"}
          </Text>
        </SurfaceCard>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  iconButton: {
    alignItems: "center",
    justifyContent: "center",
  },
  topBarTitle: {
    flex: 1,
    textAlign: "center",
  },
  rightActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroImage: {
    width: "100%",
    height: 152,
  },
  heroFallbackBanner: {
    flexDirection: "row",
    alignItems: "center",
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    alignSelf: "flex-start",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  progressWrap: {
    borderTopWidth: 1,
  },
  progressLabelRow: {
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
  summaryGrid: {
    flexDirection: "row",
  },
  summaryTile: {
    flex: 1,
    padding: 12,
  },
  tileHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
});
