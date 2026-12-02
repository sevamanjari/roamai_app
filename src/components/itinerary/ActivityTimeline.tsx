import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  Car,
  Camera,
  Utensils,
  BedDouble,
  Mountain,
  Sun,
  ShoppingBag,
  Coffee,
  Compass,
  Check,
  Minus,
  MapPin,
  Clock,
  FileText,
} from "lucide-react-native";
import type {
  ActivityCompletionStatus,
  ItineraryActivity,
  VerificationStatus,
} from "../../types/aiItinerary";
import {
  formatActivityScheduleLabel,
  formatCurrencyAmount,
  formatDurationMinutes,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface ActivityTimelineProps {
  activities: ItineraryActivity[];
  activityProgress: Record<string, ActivityCompletionStatus>;
  activityNotes: Record<string, string>;
  onSelectActivity: (activity: ItineraryActivity) => void;
}

export function getActivityCategoryMeta(category: string) {
  const key = category.trim().toLowerCase();
  if (key.includes("travel") || key.includes("transit") || key.includes("drive")) {
    return { Icon: Car, label: "Travel" };
  }
  if (key.includes("sight") || key.includes("heritage") || key.includes("museum")) {
    return { Icon: Camera, label: "Sightseeing" };
  }
  if (key.includes("food") || key.includes("dining") || key.includes("meal")) {
    return { Icon: Utensils, label: "Food" };
  }
  if (key.includes("accom") || key.includes("hotel") || key.includes("stay")) {
    return { Icon: BedDouble, label: "Accommodation" };
  }
  if (key.includes("advent") || key.includes("trek") || key.includes("hike")) {
    return { Icon: Mountain, label: "Adventure" };
  }
  if (key.includes("spirit") || key.includes("temple") || key.includes("pilgrim")) {
    return { Icon: Sun, label: "Spiritual" };
  }
  if (key.includes("shop") || key.includes("market")) {
    return { Icon: ShoppingBag, label: "Shopping" };
  }
  if (key.includes("rest") || key.includes("leisure") || key.includes("relax")) {
    return { Icon: Coffee, label: "Rest" };
  }
  return { Icon: Compass, label: category || "Activity" };
}

export function getVerificationBadgeText(status: VerificationStatus): string {
  switch (status) {
    case "curated_partial":
      return "Curated";
    case "external_provider_unavailable":
      return "Unverified";
    default:
      return "AI Estimate";
  }
}

export default function ActivityTimeline({
  activities,
  activityProgress,
  activityNotes,
  onSelectActivity,
}: ActivityTimelineProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  if (activities.length === 0) {
    return (
      <View
        style={[
          styles.emptyWrap,
          {
            backgroundColor: colors.surface,
            borderRadius: radius.card,
            borderColor: colors.border,
            padding: spacing.lg,
          },
        ]}
      >
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          No activities scheduled for this day.
        </Text>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {activities.map((activity, idx) => {
        const status: ActivityCompletionStatus =
          activityProgress[activity.id] ?? "pending";
        const note = activityNotes[activity.id];
        const hasNote = Boolean(note && note.trim().length > 0);
        const { Icon, label: categoryLabel } = getActivityCategoryMeta(
          activity.category
        );
        const scheduleLabel = formatActivityScheduleLabel(activity);
        const durationLabel = formatDurationMinutes(
          activity.estimatedDurationMinutes
        );
        const hasCost =
          activity.estimatedCost?.amount !== null &&
          activity.estimatedCost?.amount !== undefined;
        const costLabel = hasCost
          ? formatCurrencyAmount(
              activity.estimatedCost!.amount,
              activity.estimatedCost!.currency
            )
          : null;

        const isCompleted = status === "completed";
        const isSkipped = status === "skipped";
        const isLast = idx === activities.length - 1;

        const nodeBg = isCompleted
          ? colors.successSoft
          : isSkipped
            ? colors.surfaceMuted
            : colors.primarySoft;
        const nodeColor = isCompleted
          ? colors.success
          : isSkipped
            ? colors.textMuted
            : colors.primary;

        return (
          <View key={activity.id} style={styles.timelineRow}>
            {/* Vertical rail column */}
            <View style={styles.railCol}>
              <View
                style={[
                  styles.nodeCircle,
                  {
                    backgroundColor: nodeBg,
                    borderColor: isCompleted ? colors.success : colors.border,
                  },
                ]}
              >
                {isCompleted ? (
                  <Check size={sizes.icon.xs + 2} color={colors.success} />
                ) : isSkipped ? (
                  <Minus size={sizes.icon.xs + 2} color={colors.textMuted} />
                ) : (
                  <Icon size={sizes.icon.xs + 2} color={nodeColor} />
                )}
              </View>
              {!isLast && (
                <View
                  style={[styles.railLine, { backgroundColor: colors.border }]}
                />
              )}
            </View>

            {/* Activity Card */}
            <TouchableOpacity
              onPress={() => onSelectActivity(activity)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${activity.name}, ${categoryLabel}, status ${status}`}
              style={[
                styles.card,
                {
                  minHeight: sizes.touchTargetMin,
                  backgroundColor: isSkipped
                    ? colors.background
                    : colors.surface,
                  borderRadius: radius.card,
                  borderColor: isCompleted ? colors.successSoft : colors.border,
                  padding: spacing.md,
                  marginBottom: isLast ? 0 : spacing.xs,
                  opacity: isSkipped ? 0.72 : 1,
                },
              ]}
            >
              {/* Top Tag Row */}
              <View style={[styles.topMetaRow, { gap: spacing.xs }]}>
                {scheduleLabel && (
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.primary, fontWeight: "600" },
                    ]}
                  >
                    {scheduleLabel}
                  </Text>
                )}

                <View style={styles.chipRow}>
                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: activity.isMandatory
                          ? colors.secondarySoft
                          : colors.surfaceMuted,
                        borderRadius: radius.pill,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: activity.isMandatory
                            ? colors.secondary
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {activity.isMandatory ? "Mandatory" : "Optional"}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: colors.aiSoft,
                        borderRadius: radius.pill,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      },
                    ]}
                  >
                    <Text
                      style={[typography.caption, { color: colors.ai }]}
                    >
                      {getVerificationBadgeText(activity.verificationStatus)}
                    </Text>
                  </View>
                </View>
              </View>

              <Text
                style={[
                  typography.h3,
                  {
                    color: colors.textPrimary,
                    marginTop: 4,
                    textDecorationLine: isSkipped ? "line-through" : "none",
                  },
                ]}
              >
                {activity.name}
              </Text>

              <Text
                style={[
                  typography.body,
                  { color: colors.textSecondary, marginTop: 4 },
                ]}
                numberOfLines={2}
              >
                {activity.description}
              </Text>

              <View
                style={[styles.footerMetaRow, { marginTop: spacing.xs, gap: 10 }]}
              >
                <View style={styles.inlineMeta}>
                  <MapPin size={sizes.icon.xs} color={colors.textMuted} />
                  <Text
                    style={[typography.caption, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {activity.location}
                  </Text>
                </View>

                {durationLabel && (
                  <View style={styles.inlineMeta}>
                    <Clock size={sizes.icon.xs} color={colors.textMuted} />
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {durationLabel}
                    </Text>
                  </View>
                )}

                {costLabel && (
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.warning, fontWeight: "600" },
                    ]}
                  >
                    Est. {costLabel}
                  </Text>
                )}

                {hasNote && (
                  <View style={styles.inlineMeta}>
                    <FileText size={sizes.icon.xs} color={colors.info} />
                    <Text style={[typography.caption, { color: colors.info }]}>
                      Note
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    borderWidth: 1,
    alignItems: "center",
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  railCol: {
    width: 34,
    alignItems: "center",
    marginRight: 8,
  },
  nodeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  railLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
    marginBottom: -4,
  },
  card: {
    flex: 1,
    borderWidth: 1,
  },
  topMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pill: {},
  footerMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  inlineMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
  },
});
