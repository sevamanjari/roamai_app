import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { CheckCircle2, Calendar, Users, Wallet, Info } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import type { StoredItineraryDTO } from "../../types/aiItinerary";
import { useTheme } from "../../theme";

interface ItinerarySuccessViewProps {
  record: StoredItineraryDTO;
  onPlanAnother: () => void;
  onGoToTrips: () => void;
}

/**
 * Temporary itinerary completion screen showing core trip metrics before
 * the full Itinerary Details screen is implemented in the next phase.
 */
export default function ItinerarySuccessView({
  record,
  onPlanAnother,
  onGoToTrips,
}: ItinerarySuccessViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { itinerary } = record;
  const { budgetBreakdown } = itinerary;

  const budgetDisplay =
    budgetBreakdown.estimatedTotalGroupCost !== null
      ? `${budgetBreakdown.currency} ${budgetBreakdown.estimatedTotalGroupCost.toLocaleString(
          "en-IN"
        )}`
      : `${budgetBreakdown.currency} ${budgetBreakdown.requestedGroupBudget.toLocaleString(
          "en-IN"
        )} target (partial estimate)`;

  return (
    <SurfaceCard style={{ gap: spacing.md }}>
      <View
        style={[
          styles.successBadge,
          {
            backgroundColor: colors.successSoft,
            borderRadius: radius.pill,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xxs + 2,
          },
        ]}
      >
        <CheckCircle2 size={sizes.icon.xs} color={colors.success} />
        <Text style={[typography.caption, { color: colors.success }]}>
          Itinerary Generated
        </Text>
      </View>

      <View>
        <Text style={[typography.h1, { color: colors.textPrimary }]}>
          {itinerary.title}
        </Text>
        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, marginTop: spacing.xs - 2 },
          ]}
        >
          {itinerary.summary}
        </Text>
      </View>

      <View
        style={[
          styles.metricsBox,
          {
            backgroundColor: colors.background,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={[styles.metricRow, { gap: spacing.xs }]}>
          <Calendar size={sizes.icon.sm} color={colors.primary} />
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Duration: {itinerary.totalDurationDays}{" "}
            {itinerary.totalDurationDays === 1 ? "day" : "days"}
          </Text>
        </View>

        <View style={[styles.metricRow, { gap: spacing.xs }]}>
          <Users size={sizes.icon.sm} color={colors.secondary} />
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Travellers: {itinerary.travellerCount}
          </Text>
        </View>

        <View style={[styles.metricRow, { gap: spacing.xs }]}>
          <Wallet size={sizes.icon.sm} color={colors.warning} />
          <Text style={[typography.label, { color: colors.textPrimary, flex: 1 }]}>
            Estimated Budget: {budgetDisplay}
          </Text>
        </View>
      </View>

      {budgetBreakdown.shortfallExplanation && (
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: colors.warningSoft,
              borderRadius: radius.md,
              padding: spacing.sm,
              gap: spacing.xs,
            },
          ]}
        >
          <Info size={sizes.icon.sm} color={colors.warning} />
          <Text
            style={[typography.caption, { color: colors.warning, flex: 1 }]}
          >
            {budgetBreakdown.shortfallExplanation}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.noticeBox,
          {
            backgroundColor: colors.infoSoft,
            borderRadius: radius.md,
            padding: spacing.sm,
            gap: spacing.xs,
          },
        ]}
      >
        <Info size={sizes.icon.sm} color={colors.info} />
        <Text style={[typography.caption, { color: colors.info, flex: 1 }]}>
          {itinerary.factualVerification.note} Full itinerary day-by-day view will be implemented in the next component.
        </Text>
      </View>

      <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
        <AppButton
          title="View My Trips"
          variant="primary"
          onPress={onGoToTrips}
        />
        <AppButton
          title="Plan Another Trip"
          variant="outline"
          onPress={onPlanAnother}
        />
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  successBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
  metricsBox: {
    borderWidth: 1,
  },
  metricRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
});
