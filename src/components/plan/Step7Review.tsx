import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Pencil, Sparkles } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import {
  calculateTotalGroupBudget,
  getComputedTripDays,
  getTotalTravellers,
} from "../../services/tripPlannerValidation";
import type { TripPlanningState } from "../../types/tripPlanning";
import { useTheme } from "../../theme";

interface Step7ReviewProps {
  state: TripPlanningState;
  isSubmitting: boolean;
  onEditStep: (step: number) => void;
  onGenerate: () => void;
}

export default function Step7Review({
  state,
  isSubmitting,
  onEditStep,
  onGenerate,
}: Step7ReviewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const totalTravellers = getTotalTravellers(state);
  const totalDays = getComputedTripDays(state);
  const totalGroupBudget = calculateTotalGroupBudget(
    state.budget.amount,
    state.budget.scope,
    totalTravellers
  );

  const sections: { step: number; title: string; summary: string }[] = [
    {
      step: 1,
      title: "Destination & Route",
      summary:
        state.mode === "discovery"
          ? `From ${state.origin?.name || "—"} • AI Destination Discovery`
          : `${state.origin?.name || "—"} → ${
              state.destinations
                .map((d) => `${d.name}${d.isMandatory ? "" : " (optional)"}`)
                .join(", ") || "None"
            } (${state.journeyType})`,
    },
    {
      step: 2,
      title: "Travel Dates",
      summary:
        state.dates.dateMode === "fixed"
          ? `${state.dates.startDate} to ${state.dates.endDate} (${totalDays} days)`
          : `Flexible ${totalDays} days${
              state.dates.preferredMonth
                ? ` • Preferred: ${state.dates.preferredMonth}`
                : ""
            }`,
    },
    {
      step: 3,
      title: "Travellers",
      summary: `${totalTravellers} total (${state.travellers.adults} adults${
        state.travellers.children > 0
          ? `, ${state.travellers.children} children`
          : ""
      }${
        state.travellers.seniors > 0
          ? `, ${state.travellers.seniors} seniors`
          : ""
      }) • ${state.travellers.type}`,
    },
    {
      step: 4,
      title: "Transportation",
      summary: `${state.transport.mode.toUpperCase()} • Local: ${
        state.transport.localTransport
      }${
        state.transport.vehicleDetails.fuelType
          ? ` • ${state.transport.vehicleDetails.fuelType}`
          : ""
      }`,
    },
    {
      step: 5,
      title: "Budget & Stay",
      summary: `${state.budget.currency} ${totalGroupBudget.toLocaleString(
        "en-IN"
      )} total (${state.budget.scope}) • Stay: ${
        state.budget.accommodationPreference
      }`,
    },
    {
      step: 6,
      title: "Preferences",
      summary: `${state.preferences.interests.join(", ")} • Pace: ${
        state.preferences.pace
      }`,
    },
  ];

  return (
    <View style={{ gap: spacing.md }}>
      {/* Key Metrics Strip */}
      <SurfaceCard
        style={{ backgroundColor: colors.primary, borderColor: colors.primary }}
      >
        <Text style={[typography.caption, { color: colors.primarySoft }]}>
          Trip summary
        </Text>
        <View style={[styles.metricsRow, { marginTop: spacing.xs, gap: spacing.sm }]}>
          <View style={styles.metricCell}>
            <Text style={[typography.h2, { color: colors.onPrimary }]}>
              {totalTravellers}
            </Text>
            <Text style={[typography.caption, { color: colors.primarySoft }]}>
              Travellers
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text style={[typography.h2, { color: colors.onPrimary }]}>
              {totalDays}d
            </Text>
            <Text style={[typography.caption, { color: colors.primarySoft }]}>
              Duration
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text
              style={[typography.h2, { color: colors.onPrimary }]}
              numberOfLines={1}
            >
              {state.budget.currency} {totalGroupBudget.toLocaleString("en-IN")}
            </Text>
            <Text style={[typography.caption, { color: colors.primarySoft }]}>
              Total Budget
            </Text>
          </View>
        </View>
      </SurfaceCard>

      {/* Editable Review Sections */}
      <SurfaceCard style={{ gap: spacing.sm }}>
        {sections.map((section, idx) => (
          <View
            key={section.step}
            style={[
              styles.reviewRow,
              {
                paddingVertical: spacing.xs,
                borderBottomWidth: idx < sections.length - 1 ? 1 : 0,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={styles.reviewTextCol}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {section.title}
              </Text>
              <Text
                style={[
                  typography.bodySm,
                  { color: colors.textSecondary, marginTop: 2 },
                ]}
              >
                {section.summary}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => onEditStep(section.step)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${section.title}`}
              style={[
                styles.editBtn,
                {
                  minWidth: sizes.touchTargetMin,
                  minHeight: sizes.touchTargetMin,
                  borderRadius: radius.sm,
                  paddingHorizontal: spacing.xs,
                },
              ]}
            >
              <Pencil size={sizes.icon.xs} color={colors.primary} />
              <Text
                style={[
                  typography.caption,
                  { color: colors.primary, marginLeft: 4 },
                ]}
              >
                Edit
              </Text>
            </TouchableOpacity>
          </View>
        ))}
      </SurfaceCard>

      <AppButton
        title={
          state.mode === "discovery"
            ? "Find Ideal Destinations"
            : "Generate My Itinerary"
        }
        variant={state.mode === "discovery" ? "ai" : "accent"}
        size="lg"
        loading={isSubmitting}
        onPress={onGenerate}
        iconLeft={
          <Sparkles
            size={sizes.icon.md - 2}
            color={state.mode === "discovery" ? colors.onAI : colors.onAccent}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  metricsRow: {
    flexDirection: "row",
  },
  metricCell: {
    flex: 1,
  },
  reviewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reviewTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
});
