import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  Sparkles,
  MapPin,
  CheckCircle2,
  Luggage,
  ShieldAlert,
  Info,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowRight,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type { StoredItineraryDTO } from "../../types/aiItinerary";
import {
  computePackingProgress,
  extractTripHighlights,
  getEffectiveUserState,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface OverviewTabViewProps {
  record: StoredItineraryDTO;
  onOpenPackingChecklist: () => void;
  onOpenTravelConsiderations: () => void;
}

export default function OverviewTabView({
  record,
  onOpenPackingChecklist,
  onOpenTravelConsiderations,
}: OverviewTabViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [assumptionsExpanded, setAssumptionsExpanded] = useState(false);

  const { itinerary, tripRequest } = record;
  const userState = getEffectiveUserState(record);
  const packingProgress = computePackingProgress(itinerary, userState);
  const highlights = extractTripHighlights(itinerary);
  const considerationsCount =
    itinerary.travelAdvisories.length + itinerary.limitations.length;

  const verificationLabel =
    itinerary.factualVerification.status === "partial"
      ? "Partially Grounded · Verify live details"
      : "AI-Generated Draft · Unverified live info";

  return (
    <View style={{ gap: spacing.md }}>
      {/* Short Trip Summary & Verification Distinction */}
      <SurfaceCard style={{ gap: spacing.sm }}>
        <View
          style={[
            styles.aiBadge,
            {
              backgroundColor: colors.aiSoft,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm,
              paddingVertical: 4,
              gap: 6,
            },
          ]}
        >
          <Sparkles size={sizes.icon.xs} color={colors.ai} />
          <Text style={[typography.caption, { color: colors.ai }]}>
            {verificationLabel}
          </Text>
        </View>

        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Trip Summary
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          {itinerary.summary}
        </Text>
      </SurfaceCard>

      {/* Destination Sequence */}
      <SurfaceCard style={{ gap: spacing.sm }}>
        <View style={[styles.sectionHeader, { gap: spacing.xs }]}>
          <MapPin size={sizes.icon.sm} color={colors.secondary} />
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Destination Sequence
          </Text>
        </View>

        <View style={[styles.sequenceRow, { gap: spacing.xs }]}>
          {tripRequest?.origin?.name && (
            <>
              <View
                style={[
                  styles.seqPill,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 6,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Start: {tripRequest.origin.name}
                </Text>
              </View>
              <ArrowRight size={sizes.icon.xs} color={colors.textMuted} />
            </>
          )}
          {itinerary.destinationSequence.map((dest, idx) => (
            <React.Fragment key={`${dest}-${idx}`}>
              <View
                style={[
                  styles.seqPill,
                  {
                    backgroundColor: colors.secondarySoft,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 6,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.secondary }]}>
                  {dest}
                </Text>
              </View>
              {idx < itinerary.destinationSequence.length - 1 && (
                <ArrowRight size={sizes.icon.xs} color={colors.textMuted} />
              )}
            </React.Fragment>
          ))}
        </View>
      </SurfaceCard>

      {/* Trip Highlights */}
      {highlights.length > 0 && (
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Trip Highlights
          </Text>
          {highlights.map((item, idx) => (
            <View key={`hl-${idx}`} style={[styles.bulletRow, { gap: spacing.xs }]}>
              <CheckCircle2
                size={sizes.icon.xs + 2}
                color={colors.secondary}
                style={{ marginTop: 2 }}
              />
              <Text style={[typography.body, { color: colors.textSecondary, flex: 1 }]}>
                {item}
              </Text>
            </View>
          ))}
        </SurfaceCard>
      )}

      {/* Important Recommendations */}
      {itinerary.recommendations.length > 0 && (
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Important Recommendations
          </Text>
          {itinerary.recommendations.map((rec, idx) => (
            <View key={`rec-${idx}`} style={[styles.bulletRow, { gap: spacing.xs }]}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: colors.primary, marginTop: 7 },
                ]}
              />
              <Text style={[typography.body, { color: colors.textSecondary, flex: 1 }]}>
                {rec}
              </Text>
            </View>
          ))}
        </SurfaceCard>
      )}

      {/* Decision Entries: Packing Checklist, Travel Considerations, Estimates & Assumptions */}
      <SurfaceCard padded={false}>
        <TouchableOpacity
          onPress={onOpenPackingChecklist}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open packing checklist"
          style={[
            styles.entryRow,
            {
              minHeight: sizes.touchTargetMin + 8,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              borderBottomColor: colors.divider,
              borderBottomWidth: 1,
            },
          ]}
        >
          <View
            style={[
              styles.entryIcon,
              {
                backgroundColor: colors.secondarySoft,
                borderRadius: radius.md,
              },
            ]}
          >
            <Luggage size={sizes.icon.sm} color={colors.secondary} />
          </View>
          <View style={styles.entryText}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Packing Checklist
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {packingProgress.total > 0
                ? `${packingProgress.packed} of ${packingProgress.total} packed`
                : "No AI packing items · Add your own"}
            </Text>
          </View>
          <ChevronRight size={sizes.icon.sm} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onOpenTravelConsiderations}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open travel considerations and advisories"
          style={[
            styles.entryRow,
            {
              minHeight: sizes.touchTargetMin + 8,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              borderBottomColor: colors.divider,
              borderBottomWidth: 1,
            },
          ]}
        >
          <View
            style={[
              styles.entryIcon,
              {
                backgroundColor: colors.warningSoft,
                borderRadius: radius.md,
              },
            ]}
          >
            <ShieldAlert size={sizes.icon.sm} color={colors.warning} />
          </View>
          <View style={styles.entryText}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Travel Considerations
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {considerationsCount} advisories & verification checks
            </Text>
          </View>
          <ChevronRight size={sizes.icon.sm} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setAssumptionsExpanded((v) => !v)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Toggle estimates and assumptions"
          accessibilityState={{ expanded: assumptionsExpanded }}
          style={[
            styles.entryRow,
            {
              minHeight: sizes.touchTargetMin + 8,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
            },
          ]}
        >
          <View
            style={[
              styles.entryIcon,
              {
                backgroundColor: colors.infoSoft,
                borderRadius: radius.md,
              },
            ]}
          >
            <Info size={sizes.icon.sm} color={colors.info} />
          </View>
          <View style={styles.entryText}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Estimates & Assumptions
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Cost basis, limitations & verification status
            </Text>
          </View>
          {assumptionsExpanded ? (
            <ChevronUp size={sizes.icon.sm} color={colors.textMuted} />
          ) : (
            <ChevronDown size={sizes.icon.sm} color={colors.textMuted} />
          )}
        </TouchableOpacity>

        {assumptionsExpanded && (
          <View
            style={[
              styles.expandedBody,
              {
                backgroundColor: colors.background,
                padding: spacing.md,
                borderTopColor: colors.divider,
                gap: spacing.xs,
              },
            ]}
          >
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Planning Assumptions
            </Text>
            {itinerary.assumptions.map((item, idx) => (
              <Text
                key={`assump-${idx}`}
                style={[typography.caption, { color: colors.textSecondary }]}
              >
                • {item}
              </Text>
            ))}

            {itinerary.limitations.length > 0 && (
              <>
                <Text
                  style={[
                    typography.label,
                    { color: colors.textPrimary, marginTop: spacing.xs },
                  ]}
                >
                  Data Limitations
                </Text>
                {itinerary.limitations.map((item, idx) => (
                  <Text
                    key={`lim-${idx}`}
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    • {item}
                  </Text>
                ))}
              </>
            )}

            <Text
              style={[
                typography.caption,
                { color: colors.textMuted, marginTop: spacing.xs },
              ]}
            >
              {itinerary.factualVerification.note}
            </Text>
          </View>
        )}
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  sequenceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  seqPill: {
    alignSelf: "flex-start",
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  entryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  entryIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  entryText: {
    flex: 1,
    gap: 2,
  },
  expandedBody: {
    borderTopWidth: 1,
  },
});
