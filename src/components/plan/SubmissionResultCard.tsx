import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { CheckCircle2, Sparkles } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import type { AIGenerationSubmissionResult } from "../../types/tripPlanning";
import { useTheme } from "../../theme";

interface SubmissionResultCardProps {
  result: AIGenerationSubmissionResult;
  onPlanAnother: () => void;
  onGoHome: () => void;
}

/**
 * Explicit development placeholder shown after TripPlanningRequest validation & persistence.
 */
export default function SubmissionResultCard({
  result,
  onPlanAnother,
  onGoHome,
}: SubmissionResultCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { request } = result;

  return (
    <View style={{ gap: spacing.md }}>
      <SurfaceCard>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: colors.aiSoft,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xxs + 2,
              marginBottom: spacing.sm,
            },
          ]}
        >
          <Sparkles size={sizes.icon.xs} color={colors.ai} />
          <Text style={[typography.caption, { color: colors.ai }]}>
            AI Generation Integration Pending
          </Text>
        </View>

        <View style={[styles.titleRow, { gap: spacing.xs }]}>
          <CheckCircle2 size={sizes.icon.md} color={colors.success} />
          <Text style={[typography.h2, { color: colors.textPrimary, flex: 1 }]}>
            Trip Request Validated & Saved
          </Text>
        </View>

        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, marginTop: spacing.xs },
          ]}
        >
          {result.message}
        </Text>

        <View
          style={[
            styles.metaBox,
            {
              marginTop: spacing.md,
              padding: spacing.md,
              borderRadius: radius.md,
              backgroundColor: colors.background,
              borderColor: colors.border,
              gap: spacing.xxs + 2,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Request ID: {result.requestId}
          </Text>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Mode:{" "}
            {request.mode === "discovery"
              ? "Destination Discovery"
              : request.destinations.map((d) => d.name).join(" → ")}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {request.dates.computedDays} days •{" "}
            {request.travellers.totalTravellers} travellers •{" "}
            {request.budget.currency}{" "}
            {request.budget.totalGroupBudget.toLocaleString("en-IN")} total
          </Text>
        </View>

        <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <AppButton
            title="Start Another Trip Plan"
            variant="primary"
            onPress={onPlanAnother}
          />
          <AppButton
            title="Return to Home"
            variant="outline"
            onPress={onGoHome}
          />
        </View>
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaBox: {
    borderWidth: 1,
  },
});
