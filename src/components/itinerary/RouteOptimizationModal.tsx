import React from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from "react-native";
import { X, ArrowRight, CheckCircle2, Info } from "lucide-react-native";
import AppButton from "../AppButton";
import type { RouteOptimizationProposal } from "../../types/aiItinerary";
import { useTheme } from "../../theme";

interface RouteOptimizationModalProps {
  visible: boolean;
  proposal: RouteOptimizationProposal | null;
  manualPreview?: {
    originalOrder: string[];
    proposedOrder: string[];
    feasible: boolean;
    warnings: string[];
  } | null;
  isApplying?: boolean;
  onClose: () => void;
  onApproveApply: () => Promise<void>;
}

function formatDeltaDistance(meters: number | null): string {
  if (meters === null) return "Unverified";
  if (meters === 0) return "No change";
  const km = (meters / 1000).toFixed(1);
  return meters < 0 ? `${km} km (saved)` : `+${km} km`;
}

function formatDeltaDuration(seconds: number | null): string {
  if (seconds === null) return "Unverified";
  if (seconds === 0) return "No change";
  const mins = Math.round(seconds / 60);
  return mins < 0 ? `${mins} min (saved)` : `+${mins} min`;
}

export default function RouteOptimizationModal({
  visible,
  proposal,
  manualPreview,
  isApplying = false,
  onClose,
  onApproveApply,
}: RouteOptimizationModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  if (!proposal && !manualPreview) return null;

  const isManual = Boolean(manualPreview);
  const originalNames = manualPreview
    ? manualPreview.originalOrder
    : proposal!.originalStops.map((s) => s.name);
  const proposedNames = manualPreview
    ? manualPreview.proposedOrder
    : proposal!.proposedStops.map((s) => s.name);

  const canApply = manualPreview
    ? manualPreview.proposedOrder.join("|") !==
      manualPreview.originalOrder.join("|")
    : Boolean(proposal && proposal.affectedDays.length > 0 && proposal.matrixVerified);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                paddingHorizontal: spacing.screenPadding,
                paddingVertical: spacing.md,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {isManual ? "Preview Manual Reorder" : "Route Optimization Preview"}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Approval is required before updating your itinerary
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close optimization preview"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: spacing.screenPadding,
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {proposal && (
              <View
                style={[
                  styles.metricsRow,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    padding: spacing.md,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Est. Distance Delta
                  </Text>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {formatDeltaDistance(proposal.estimatedDistanceDeltaMeters)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Est. Drive Time Delta
                  </Text>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {formatDeltaDuration(proposal.estimatedDurationDeltaSeconds)}
                  </Text>
                </View>
              </View>
            )}

            {/* Comparison Columns */}
            <View
              style={[
                styles.compareBox,
                {
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  gap: spacing.sm,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.textMuted }]}>
                Original Sequence
              </Text>
              <Text style={[typography.body, { color: colors.textSecondary }]}>
                {originalNames.join(" → ")}
              </Text>

              <View style={[styles.arrowRow, { gap: 6 }]}>
                <ArrowRight size={sizes.icon.xs + 2} color={colors.secondary} />
                <Text style={[typography.label, { color: colors.secondary }]}>
                  Proposed Sequence
                </Text>
              </View>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {proposedNames.join(" → ")}
              </Text>
            </View>

            {proposal && (
              <View style={{ gap: 6 }}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Constraints Respected
                </Text>
                {proposal.constraintsRespected.map((c, idx) => (
                  <View key={`c-${idx}`} style={[styles.bulletRow, { gap: 6 }]}>
                    <CheckCircle2 size={sizes.icon.xs} color={colors.success} />
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {c}
                    </Text>
                  </View>
                ))}
                <View style={[styles.bulletRow, { gap: 6, marginTop: 4 }]}>
                  <Info size={sizes.icon.xs} color={colors.info} />
                  <Text
                    style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}
                  >
                    {proposal.note}
                  </Text>
                </View>
              </View>
            )}

            {manualPreview && manualPreview.warnings.length > 0 && (
              <View style={{ gap: 4 }}>
                <Text style={[typography.label, { color: colors.warning }]}>
                  Validation Notes
                </Text>
                {manualPreview.warnings.map((w, idx) => (
                  <Text
                    key={`mw-${idx}`}
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    • {w}
                  </Text>
                ))}
              </View>
            )}

            <View style={[styles.actionsRow, { gap: spacing.xs }]}>
              <AppButton
                title="Keep Current"
                variant="secondary"
                disabled={isApplying}
                onPress={onClose}
                style={{ flex: 1 }}
              />
              {canApply && (
                <AppButton
                  title={isApplying ? "Applying..." : "Apply Route Order"}
                  variant="primary"
                  disabled={isApplying}
                  onPress={onApproveApply}
                  style={{ flex: 1 }}
                />
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "86%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  metricsRow: {
    flexDirection: "row",
    borderWidth: 1,
    gap: 12,
  },
  compareBox: {
    borderWidth: 1,
  },
  arrowRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  actionsRow: {
    flexDirection: "row",
    marginTop: 4,
  },
});
