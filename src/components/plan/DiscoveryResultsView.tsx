import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Sparkles, MapPin, Clock, Wallet, AlertCircle, ArrowLeft } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import type {
  DiscoveryRecommendation,
  DiscoveryResponse,
} from "../../types/aiItinerary";
import { useTheme } from "../../theme";

interface DiscoveryResultsViewProps {
  discovery: DiscoveryResponse;
  onSelectRecommendation: (rec: DiscoveryRecommendation) => void;
  onBackToPlanner: () => void;
}

/**
 * Minimal destination discovery selection screen allowing the user to pick
 * an AI-recommended destination before submitting full itinerary generation.
 */
export default function DiscoveryResultsView({
  discovery,
  onSelectRecommendation,
  onBackToPlanner,
}: DiscoveryResultsViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <View style={{ gap: spacing.md }}>
      <TouchableOpacity
        onPress={onBackToPlanner}
        activeOpacity={0.75}
        style={[styles.backLink, { minHeight: sizes.touchTargetMin }]}
      >
        <ArrowLeft size={sizes.icon.sm} color={colors.primary} />
        <Text style={[typography.label, { color: colors.primary }]}>
          Adjust preferences
        </Text>
      </TouchableOpacity>

      <View>
        <View
          style={[
            styles.aiBadge,
            {
              backgroundColor: colors.aiSoft,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xxs + 1,
              marginBottom: spacing.xs,
            },
          ]}
        >
          <Sparkles size={sizes.icon.xs} color={colors.ai} />
          <Text style={[typography.caption, { color: colors.ai }]}>
            AI Destination Recommendations
          </Text>
        </View>
        <Text style={[typography.h2, { color: colors.textPrimary }]}>
          Choose a destination to plan
        </Text>
        <Text
          style={[
            typography.bodySm,
            { color: colors.textSecondary, marginTop: 4 },
          ]}
        >
          Select one of these {discovery.recommendations.length} options to review and generate your full itinerary.
        </Text>
      </View>

      {discovery.recommendations.map((rec) => {
        const budgetText =
          rec.estimatedBudgetRange.minPerPerson !== null &&
          rec.estimatedBudgetRange.maxPerPerson !== null
            ? `${rec.estimatedBudgetRange.currency} ${rec.estimatedBudgetRange.minPerPerson.toLocaleString(
                "en-IN"
              )}–${rec.estimatedBudgetRange.maxPerPerson.toLocaleString("en-IN")} / person`
            : "Estimated budget varies";

        return (
          <SurfaceCard key={rec.id} style={{ gap: spacing.sm }}>
            <View style={styles.cardHeader}>
              <View style={styles.titleCol}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  {rec.name}
                </Text>
                <View style={[styles.locRow, { gap: 4, marginTop: 2 }]}>
                  <MapPin size={sizes.icon.xs} color={colors.secondary} />
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {rec.stateOrRegion}, {rec.country}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      rec.verificationStatus === "curated_partial"
                        ? colors.secondarySoft
                        : colors.infoSoft,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.xs + 2,
                    paddingVertical: 4,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color:
                        rec.verificationStatus === "curated_partial"
                          ? colors.secondaryAccessibleText
                          : colors.info,
                      fontSize: 10,
                    },
                  ]}
                >
                  {rec.verificationStatus === "curated_partial"
                    ? "Curated match"
                    : "AI estimate"}
                </Text>
              </View>
            </View>

            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {rec.overview}
            </Text>

            <View style={[styles.metaRow, { gap: spacing.md }]}>
              <View style={[styles.metaItem, { gap: 4 }]}>
                <Clock size={sizes.icon.xs} color={colors.primary} />
                <Text style={[typography.caption, { color: colors.textPrimary }]}>
                  {rec.recommendedDuration.label}
                </Text>
              </View>
              <View style={[styles.metaItem, { gap: 4 }]}>
                <Wallet size={sizes.icon.xs} color={colors.warning} />
                <Text style={[typography.caption, { color: colors.textPrimary }]}>
                  {budgetText}
                </Text>
              </View>
            </View>

            {rec.reasons.length > 0 && (
              <View style={{ gap: 4 }}>
                {rec.reasons.slice(0, 2).map((reason) => (
                  <Text
                    key={reason}
                    style={[typography.bodySm, { color: colors.textSecondary }]}
                  >
                    • {reason}
                  </Text>
                ))}
              </View>
            )}

            {rec.travelConsiderations.length > 0 && (
              <View
                style={[
                  styles.noteBox,
                  {
                    backgroundColor: colors.background,
                    borderRadius: radius.sm,
                    padding: spacing.xs,
                    gap: 6,
                  },
                ]}
              >
                <AlertCircle size={sizes.icon.xs} color={colors.textMuted} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, flex: 1 },
                  ]}
                >
                  {rec.travelConsiderations[0]}
                </Text>
              </View>
            )}

            <AppButton
              title={`Select ${rec.name}`}
              variant="primary"
              onPress={() => onSelectRecommendation(rec)}
            />
          </SurfaceCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  backLink: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  titleCol: {
    flex: 1,
  },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  statusBadge: {},
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  noteBox: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
});
