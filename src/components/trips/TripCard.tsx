import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  Bookmark,
  MoreVertical,
  Calendar,
  Users,
  Wallet,
  Compass,
  Play,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  Trash2,
  CheckCircle2,
  ChevronRight,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import DestinationImage from "../explore/DestinationImage";
import TripLifecycleBadge, {
  resolveSummaryBadgeKind,
} from "./TripLifecycleBadge";
import { CURATED_DESTINATIONS } from "../../data/destinations";
import type {
  GenerationJobDTO,
  ManagedTripSummaryDTO,
} from "../../types/aiItinerary";
import type { TripDraftRecord } from "../../types/tripPlanning";
import { deriveDraftDefaultTitle } from "../../services/tripDraftService";
import { formatMinorCurrency } from "../../utils/financeHelpers";
import { formatCurrencyAmount } from "../../utils/itineraryHelpers";
import { formatTripDateLabel } from "../../utils/tripLifecycleHelpers";
import { useTheme } from "../../theme";

function findCoverImageUri(destinations: string[]): string | undefined {
  for (const raw of destinations) {
    const lower = raw.trim().toLowerCase();
    const hit = CURATED_DESTINATIONS.find(
      (d) =>
        d.name.toLowerCase() === lower ||
        lower.includes(d.name.toLowerCase()) ||
        d.name.toLowerCase().includes(lower)
    );
    if (hit?.coverImage) return hit.coverImage;
  }
  return undefined;
}

interface ManagedTripCardProps {
  trip: ManagedTripSummaryDTO;
  isOfflineAvailable?: boolean;
  hasPendingSync?: boolean;
  onPressOpen: (trip: ManagedTripSummaryDTO, targetDay?: number) => void;
  onToggleSave: (trip: ManagedTripSummaryDTO) => void;
  onOpenMenu: (trip: ManagedTripSummaryDTO) => void;
  onConfirmStart?: (trip: ManagedTripSummaryDTO) => void;
  onConfirmComplete?: (trip: ManagedTripSummaryDTO) => void;
  onChangeDay?: (trip: ManagedTripSummaryDTO) => void;
}

export function ManagedTripCard({
  trip,
  isOfflineAvailable = false,
  hasPendingSync = false,
  onPressOpen,
  onToggleSave,
  onOpenMenu,
  onConfirmStart,
  onConfirmComplete,
  onChangeDay,
}: ManagedTripCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const isOngoing = trip.lifecycleStatus === "ongoing";
  const isCompleted = trip.lifecycleStatus === "completed";
  const coverUri = findCoverImageUri(trip.destinations);
  const badgeKind = resolveSummaryBadgeKind(trip);
  const ongoing = trip.ongoingSummary;
  const completed = trip.completedSummary;

  const estBudgetLabel =
    trip.estimatedGroupBudget !== null
      ? formatCurrencyAmount(trip.estimatedGroupBudget, trip.currency)
      : "Cost unavailable";

  const progressPct =
    trip.activityProgress.total > 0
      ? Math.round(
          (trip.activityProgress.completed / trip.activityProgress.total) * 100
        )
      : 0;

  return (
    <SurfaceCard
      style={{
        gap: spacing.sm,
        borderColor: isOngoing ? colors.secondary : colors.border,
        borderWidth: isOngoing ? 1.5 : 1,
      }}
    >
      {/* Top Row: Thumbnail + Header Metadata + Bookmark + 3-Dot */}
      <View style={[styles.topRow, { gap: spacing.sm }]}>
        <DestinationImage
          uri={coverUri}
          containerStyle={[
            styles.thumb,
            { borderRadius: radius.md },
          ]}
          accessibilityLabel={`${trip.title} destination image`}
        />

        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.badgeRow}>
            <TripLifecycleBadge
              kind={badgeKind}
              startsInDays={trip.startsInDays}
            />
            {isOfflineAvailable && (
              <Text
                style={[
                  typography.caption,
                  {
                    color: hasPendingSync
                      ? colors.warning
                      : colors.secondaryAccessibleText,
                    fontWeight: "600",
                  },
                ]}
              >
                · {hasPendingSync ? "Sync Pending" : "Offline"}
              </Text>
            )}
            {trip.isArchived && (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Archived
              </Text>
            )}
          </View>

          <Text
            style={[typography.h3, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {trip.title}
          </Text>

          <Text
            style={[typography.caption, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {trip.destinations.join(" → ") || "Custom Route"}
          </Text>
        </View>

        <View style={styles.iconActions}>
          <TouchableOpacity
            onPress={() => onToggleSave(trip)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={trip.isSaved ? "Unsave trip" : "Save trip"}
            style={styles.smallTouch}
          >
            <Bookmark
              size={sizes.icon.sm}
              color={trip.isSaved ? colors.primary : colors.textMuted}
              fill={trip.isSaved ? colors.primary : "transparent"}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onOpenMenu(trip)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Manage ${trip.title}`}
            style={styles.smallTouch}
          >
            <MoreVertical size={sizes.icon.sm} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Core Metadata Row */}
      <View style={[styles.metaStrip, { gap: spacing.md }]}>
        <View style={styles.metaItem}>
          <Calendar size={13} color={colors.textMuted} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {formatTripDateLabel(trip)}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <Users size={13} color={colors.textMuted} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {trip.travellerCount}
          </Text>
        </View>
        {!isCompleted && (
          <View style={styles.metaItem}>
            <Wallet size={13} color={colors.textMuted} />
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {estBudgetLabel}
            </Text>
          </View>
        )}
      </View>

      {/* Revalidation Warning after manual date edit or duplication */}
      {trip.dateRevalidationWarnings.length > 0 && (
        <View
          style={{
            backgroundColor: colors.warningSoft,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 6,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          }}
        >
          <AlertTriangle size={13} color={colors.warning} />
          <Text
            style={[typography.caption, { color: colors.warning, flex: 1 }]}
            numberOfLines={2}
          >
            {trip.dateRevalidationWarnings[0]}
          </Text>
        </View>
      )}

      {/* Lifecycle Confirmation Suggestion (never silently mutates) */}
      {trip.suggestedTransition === "confirm_start" && onConfirmStart && (
        <TouchableOpacity
          onPress={() => onConfirmStart(trip)}
          style={{
            backgroundColor: colors.secondarySoft,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={[
              typography.caption,
              { color: colors.secondaryAccessibleText, fontWeight: "600", flex: 1 },
            ]}
          >
            Scheduled dates have arrived — ready to start?
          </Text>
          <Text
            style={[
              typography.label,
              { color: colors.secondaryAccessibleText, marginLeft: 8 },
            ]}
          >
            Start
          </Text>
        </TouchableOpacity>
      )}

      {trip.suggestedTransition === "confirm_complete" && onConfirmComplete && (
        <TouchableOpacity
          onPress={() => onConfirmComplete(trip)}
          style={{
            backgroundColor: colors.primarySoft,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={[
              typography.caption,
              { color: colors.primary, fontWeight: "600", flex: 1 },
            ]}
          >
            Trip end date has passed — mark journey completed?
          </Text>
          <Text style={[typography.label, { color: colors.primary, marginLeft: 8 }]}>
            Confirm
          </Text>
        </TouchableOpacity>
      )}

      {/* Ongoing Journey Summary Section */}
      {isOngoing && ongoing && (
        <View
          style={{
            backgroundColor: colors.secondarySoft,
            borderRadius: radius.md,
            padding: spacing.sm,
            gap: 6,
          }}
        >
          <View style={styles.betweenRow}>
            <Text
              style={[
                typography.label,
                { color: colors.secondaryAccessibleText },
              ]}
            >
              Day {ongoing.currentDayNumber} of {trip.totalDurationDays} ·{" "}
              {ongoing.currentDestination}
            </Text>
            {onChangeDay && (
              <TouchableOpacity onPress={() => onChangeDay(trip)}>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.primary, fontWeight: "600" },
                  ]}
                >
                  Change day
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {ongoing.nextPendingActivity ? (
            <Text
              style={[typography.caption, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              Next: {ongoing.nextPendingActivity.name}
              {ongoing.nextPendingActivity.scheduleLabel
                ? ` (${ongoing.nextPendingActivity.scheduleLabel})`
                : ""}
            </Text>
          ) : (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              All scheduled activities completed
            </Text>
          )}

          <View style={styles.betweenRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Progress: {ongoing.completedActivities}/{ongoing.totalActivities} ({progressPct}%)
            </Text>
            {ongoing.remainingBudgetMinor !== null && (
              <Text style={[typography.caption, { color: colors.textPrimary, fontWeight: "600" }]}>
                Left:{" "}
                {formatMinorCurrency(
                  ongoing.remainingBudgetMinor,
                  ongoing.currency
                )}
              </Text>
            )}
          </View>
        </View>
      )}

      {/* Completed Trip Compact Summary */}
      {isCompleted && completed && (
        <View
          style={{
            backgroundColor: colors.background,
            borderColor: colors.divider,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.sm,
            gap: 4,
          }}
        >
          <View style={styles.betweenRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Completed activities: {completed.completedActivities}/{completed.totalActivities}
            </Text>
            {completed.completedAt && (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {new Date(completed.completedAt).toLocaleDateString()}
              </Text>
            )}
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
            Visited:{" "}
            {completed.visitedDestinations.length > 0
              ? completed.visitedDestinations.join(", ")
              : "None explicitly recorded"}
          </Text>
          <View style={styles.betweenRow}>
            <Text style={[typography.caption, { color: colors.textPrimary }]}>
              Actual Spent:{" "}
              {formatMinorCurrency(
                completed.actualExpensesMinor,
                completed.currency
              )}
            </Text>
            <Text
              style={[
                typography.caption,
                {
                  color:
                    completed.surplusOrShortfallMinor >= 0
                      ? colors.success
                      : colors.error,
                  fontWeight: "600",
                },
              ]}
            >
              {completed.surplusOrShortfallMinor >= 0 ? "Surplus " : "Over "}
              {formatMinorCurrency(
                Math.abs(completed.surplusOrShortfallMinor),
                completed.currency
              )}
            </Text>
          </View>
        </View>
      )}

      {/* Contextual Primary CTA */}
      <TouchableOpacity
        onPress={() =>
          onPressOpen(
            trip,
            isOngoing ? ongoing?.currentDayNumber ?? 1 : undefined
          )
        }
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel={
          isOngoing
            ? `Continue ${trip.title} journey`
            : isCompleted
              ? `Reopen ${trip.title} records`
              : `View ${trip.title} itinerary`
        }
        style={[
          styles.primaryBtn,
          {
            minHeight: sizes.touchTargetMin - 4,
            backgroundColor: isOngoing
              ? colors.secondary
              : isCompleted
                ? colors.surfaceMuted
                : colors.primary,
            borderRadius: radius.button,
          },
        ]}
      >
        {isOngoing ? (
          <Play size={15} color={colors.onSecondary} />
        ) : isCompleted ? (
          <CheckCircle2 size={15} color={colors.primary} />
        ) : (
          <Compass size={15} color={colors.onPrimary} />
        )}
        <Text
          style={[
            typography.label,
            {
              color: isCompleted ? colors.primary : colors.onPrimary,
            },
          ]}
        >
          {isOngoing
            ? `Continue Journey (Day ${ongoing?.currentDayNumber ?? 1})`
            : isCompleted
              ? "Reopen Itinerary & Financial Records"
              : "View Itinerary"}
        </Text>
        <ChevronRight
          size={15}
          color={isCompleted ? colors.primary : colors.onPrimary}
        />
      </TouchableOpacity>
    </SurfaceCard>
  );
}

interface DraftTripCardProps {
  draft: TripDraftRecord;
  onResume: (draft: TripDraftRecord) => void;
  onOpenMenu: (draft: TripDraftRecord) => void;
}

export function DraftTripCard({
  draft,
  onResume,
  onOpenMenu,
}: DraftTripCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const title = deriveDraftDefaultTitle(draft);
  const pct = Math.round((Math.min(7, Math.max(1, draft.currentStep)) / 7) * 100);

  return (
    <SurfaceCard style={{ gap: spacing.xs }}>
      <View style={styles.betweenRow}>
        <View style={{ flex: 1, gap: 4 }}>
          <TripLifecycleBadge kind="draft" />
          <Text style={[typography.h3, { color: colors.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Step {draft.currentStep} of 7 ({pct}% planned) · Updated{" "}
            {new Date(draft.updatedAt).toLocaleDateString()}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => onOpenMenu(draft)}
          accessibilityRole="button"
          accessibilityLabel={`Manage draft ${title}`}
          style={styles.smallTouch}
        >
          <MoreVertical size={sizes.icon.sm} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View
        style={[
          styles.track,
          { backgroundColor: colors.surfaceMuted, borderRadius: radius.pill },
        ]}
      >
        <View
          style={{
            width: `${pct}%`,
            height: 6,
            backgroundColor: colors.warning,
            borderRadius: radius.pill,
          }}
        />
      </View>

      <TouchableOpacity
        onPress={() => onResume(draft)}
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel={`Resume draft ${title}`}
        style={[
          styles.primaryBtn,
          {
            minHeight: sizes.touchTargetMin - 4,
            backgroundColor: colors.primary,
            borderRadius: radius.button,
            marginTop: 4,
          },
        ]}
      >
        <Play size={14} color={colors.onPrimary} />
        <Text style={[typography.label, { color: colors.onPrimary }]}>
          Resume Planning (Step {draft.currentStep})
        </Text>
      </TouchableOpacity>
    </SurfaceCard>
  );
}

interface GenerationJobCardProps {
  job: GenerationJobDTO;
  isBusy?: boolean;
  onTrack: (job: GenerationJobDTO) => void;
  onRetry: (job: GenerationJobDTO) => void;
  onCancelOrDismiss: (job: GenerationJobDTO) => void;
}

export function GenerationJobCard({
  job,
  isBusy = false,
  onTrack,
  onRetry,
  onCancelOrDismiss,
}: GenerationJobCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const isFailed = job.status === "failed";

  return (
    <SurfaceCard
      style={{
        gap: spacing.xs,
        borderColor: isFailed ? colors.error : colors.ai,
      }}
    >
      <View style={styles.betweenRow}>
        <TripLifecycleBadge kind={isFailed ? "failed" : "generating"} />
        <TouchableOpacity
          onPress={() => onCancelOrDismiss(job)}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityLabel={isFailed ? "Dismiss failed job" : "Cancel generation"}
          style={styles.smallTouch}
        >
          <Trash2 size={16} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {!isFailed && <ActivityIndicator size="small" color={colors.ai} />}
        <Text style={[typography.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>
          {isFailed
            ? job.error?.message || "Itinerary generation failed."
            : job.stageLabel || "Generating your itinerary..."}
        </Text>
      </View>

      <TouchableOpacity
        onPress={() => (isFailed ? onRetry(job) : onTrack(job))}
        disabled={isBusy}
        activeOpacity={0.82}
        style={[
          styles.primaryBtn,
          {
            minHeight: sizes.touchTargetMin - 4,
            backgroundColor: isFailed ? colors.error : colors.ai,
            borderRadius: radius.button,
            marginTop: 4,
          },
        ]}
      >
        {isFailed ? (
          <RefreshCw size={14} color={colors.onPrimary} />
        ) : (
          <Sparkles size={14} color={colors.onAI} />
        )}
        <Text style={[typography.label, { color: colors.onPrimary }]}>
          {isFailed ? "Retry Generation" : "View Live Progress"}
        </Text>
      </TouchableOpacity>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  thumb: {
    width: 72,
    height: 72,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  smallTouch: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  metaStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  betweenRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  track: {
    height: 6,
    overflow: "hidden",
  },
});
