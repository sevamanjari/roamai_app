import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import {
  X,
  PlusCircle,
  MinusCircle,
  RefreshCw,
  AlertTriangle,
  CheckSquare,
  Square,
  Sparkles,
} from "lucide-react-native";
import AppButton from "../AppButton";
import type { ItineraryModificationProposalDTO } from "../../types/aiItinerary";
import { formatMinorCurrency } from "../../utils/financeHelpers";
import { formatDurationMinutes } from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface ProposalReviewModalProps {
  visible: boolean;
  proposal: ItineraryModificationProposalDTO | null;
  isBusy?: boolean;
  onClose: () => void;
  onApply: (proposal: ItineraryModificationProposalDTO, confirmConflicts: boolean) => Promise<void>;
  onReject: (proposal: ItineraryModificationProposalDTO) => Promise<void>;
}

function formatDistanceLabel(meters: number | null): string {
  if (meters === null || meters === undefined) return "Unavailable";
  return `${(meters / 1000).toFixed(1)} km`;
}

export default function ProposalReviewModal({
  visible,
  proposal,
  isBusy = false,
  onClose,
  onApply,
  onReject,
}: ProposalReviewModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [confirmConflicts, setConfirmConflicts] = useState(false);

  if (!proposal) return null;

  const isPending = proposal.status === "pending";
  const canApply =
    isPending &&
    proposal.validationStatus !== "infeasible" &&
    (!proposal.requiresExplicitConfirmation || confirmConflicts);

  const hasBudgetComparison =
    proposal.budgetImpact.previousEstimatedGroupMinor !== null ||
    proposal.budgetImpact.revisedEstimatedGroupMinor !== null;
  const hasDurationComparison =
    proposal.durationImpact.previousDays !== proposal.durationImpact.revisedDays;
  const hasRouteComparison =
    proposal.routeImpact.previousDistanceMeters !== null ||
    proposal.routeImpact.revisedDistanceMeters !== null;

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
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.md,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
              <Sparkles size={sizes.icon.md} color={colors.ai} />
              <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                Review Proposed Changes
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close proposal review"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
            showsVerticalScrollIndicator={false}
          >
            {/* Summary */}
            <View
              style={{
                backgroundColor: colors.aiSoft,
                borderRadius: radius.md,
                padding: spacing.sm,
                gap: 4,
              }}
            >
              <Text style={[typography.label, { color: colors.ai }]}>
                {proposal.intent.replace(/_/g, " ").toUpperCase()} • TARGET v
                {proposal.originalItineraryVersion}
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {proposal.summary}
              </Text>
              {proposal.affectedDays.length > 0 && (
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Affected Days: {proposal.affectedDays.map((d) => `Day ${d}`).join(", ")}
                </Text>
              )}
            </View>

            {/* Conditional Before/After Impact Comparisons */}
            {(hasBudgetComparison || hasDurationComparison || hasRouteComparison) && (
              <View
                style={[
                  styles.impactBox,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    padding: spacing.sm,
                    gap: spacing.xs,
                  },
                ]}
              >
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Estimated Impact
                </Text>

                {hasBudgetComparison && (
                  <View style={styles.compareRow}>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      Est. Budget
                    </Text>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {formatMinorCurrency(
                        proposal.budgetImpact.previousEstimatedGroupMinor,
                        proposal.budgetImpact.currency
                      )}{" "}
                      →{" "}
                      {formatMinorCurrency(
                        proposal.budgetImpact.revisedEstimatedGroupMinor,
                        proposal.budgetImpact.currency
                      )}
                    </Text>
                  </View>
                )}

                {hasDurationComparison && (
                  <View style={styles.compareRow}>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      Trip Duration
                    </Text>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {proposal.durationImpact.previousDays} days →{" "}
                      {proposal.durationImpact.revisedDays} days
                    </Text>
                  </View>
                )}

                {hasRouteComparison && (
                  <View style={styles.compareRow}>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      Route Distance
                    </Text>
                    <Text style={[typography.label, { color: colors.textPrimary }]}>
                      {formatDistanceLabel(proposal.routeImpact.previousDistanceMeters)} →{" "}
                      {formatDistanceLabel(proposal.routeImpact.revisedDistanceMeters)}
                      {proposal.routeImpact.revisedDurationSeconds !== null
                        ? ` (${formatDurationMinutes(
                            Math.round(proposal.routeImpact.revisedDurationSeconds / 60)
                          )})`
                        : ""}
                    </Text>
                  </View>
                )}

                {proposal.budgetImpact.note ? (
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {proposal.budgetImpact.note}
                  </Text>
                ) : null}
              </View>
            )}

            {/* Added Activities */}
            {proposal.addedActivities.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <Text style={[typography.label, { color: colors.success }]}>
                  Added Activities ({proposal.addedActivities.length})
                </Text>
                {proposal.addedActivities.map((item, i) => (
                  <View
                    key={`add-${item.activityId}-${i}`}
                    style={[
                      styles.diffRow,
                      {
                        backgroundColor: colors.successSoft,
                        borderRadius: radius.sm,
                        padding: spacing.sm,
                      },
                    ]}
                  >
                    <PlusCircle size={sizes.icon.sm} color={colors.success} />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodySm, { color: colors.textPrimary, fontWeight: "600" }]}>
                        Day {item.dayNumber}: {item.name}
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {item.location}
                        {item.scheduleLabel ? ` • ${item.scheduleLabel}` : ""}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Modified Activities */}
            {proposal.modifiedActivities.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <Text style={[typography.label, { color: colors.ai }]}>
                  Modified Activities ({proposal.modifiedActivities.length})
                </Text>
                {proposal.modifiedActivities.map((item, i) => (
                  <View
                    key={`mod-${item.activityId}-${i}`}
                    style={[
                      styles.diffRow,
                      {
                        backgroundColor: colors.aiSoft,
                        borderRadius: radius.sm,
                        padding: spacing.sm,
                      },
                    ]}
                  >
                    <RefreshCw size={sizes.icon.sm} color={colors.ai} />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodySm, { color: colors.textPrimary, fontWeight: "600" }]}>
                        Day {item.dayNumber}: {item.name}
                      </Text>
                      {item.beforeSummary && item.afterSummary && (
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          {item.beforeSummary} → {item.afterSummary}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Removed Activities */}
            {proposal.removedActivities.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <Text style={[typography.label, { color: colors.error }]}>
                  Removed Activities ({proposal.removedActivities.length})
                </Text>
                {proposal.removedActivities.map((item, i) => (
                  <View
                    key={`rem-${item.activityId}-${i}`}
                    style={[
                      styles.diffRow,
                      {
                        backgroundColor: colors.errorSoft,
                        borderRadius: radius.sm,
                        padding: spacing.sm,
                      },
                    ]}
                  >
                    <MinusCircle size={sizes.icon.sm} color={colors.error} />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodySm, { color: colors.textPrimary, fontWeight: "600" }]}>
                        Day {item.dayNumber}: {item.name}
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {item.location}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Warnings */}
            {(proposal.warnings.length > 0 ||
              proposal.conflictsWithCompletedActivities.length > 0) && (
              <View
                style={{
                  backgroundColor: colors.warningSoft,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                  gap: spacing.xs,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <AlertTriangle size={sizes.icon.sm} color={colors.warning} />
                  <Text style={[typography.label, { color: colors.warning }]}>
                    Warnings & Conflicts
                  </Text>
                </View>
                {proposal.conflictsWithCompletedActivities.map((c, idx) => (
                  <Text key={`conf-${idx}`} style={[typography.caption, { color: colors.textPrimary }]}>
                    • Completed activity affected: {c}
                  </Text>
                ))}
                {proposal.warnings.map((w, idx) => (
                  <Text key={`warn-${idx}`} style={[typography.caption, { color: colors.textSecondary }]}>
                    • {w}
                  </Text>
                ))}
              </View>
            )}

            {/* Explicit Confirmation for Completed Activity Conflicts / Mandatory Removals */}
            {isPending &&
              proposal.validationStatus !== "infeasible" &&
              proposal.requiresExplicitConfirmation && (
                <TouchableOpacity
                  onPress={() => setConfirmConflicts((prev) => !prev)}
                  activeOpacity={0.75}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: confirmConflicts }}
                  style={[
                    styles.confirmRow,
                    {
                      borderColor: colors.warning,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  {confirmConflicts ? (
                    <CheckSquare size={sizes.icon.md} color={colors.primary} />
                  ) : (
                    <Square size={sizes.icon.md} color={colors.warning} />
                  )}
                  <Text style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}>
                    I confirm updating completed activities or mandatory destinations while preserving my recorded expenses and notes.
                  </Text>
                </TouchableOpacity>
              )}

            {/* Limitations */}
            {proposal.limitations.length > 0 && (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Note: {proposal.limitations.join(" ")}
              </Text>
            )}

            {/* Action Buttons */}
            {isPending && proposal.validationStatus !== "infeasible" ? (
              <View style={{ flexDirection: "row", gap: spacing.sm, paddingTop: spacing.xs }}>
                <AppButton
                  title="Reject Changes"
                  variant="secondary"
                  disabled={isBusy}
                  onPress={() => onReject(proposal)}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title={isBusy ? "Applying..." : "Apply Changes"}
                  variant="primary"
                  disabled={!canApply || isBusy}
                  onPress={() => onApply(proposal, confirmConflicts)}
                  style={{ flex: 1 }}
                />
              </View>
            ) : (
              <AppButton
                title="Close"
                variant="secondary"
                onPress={onClose}
              />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.52)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  impactBox: {
    borderWidth: 1,
  },
  compareRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  diffRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  confirmRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
  },
});
