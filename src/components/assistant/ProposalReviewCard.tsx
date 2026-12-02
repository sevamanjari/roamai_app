import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  Sparkles,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
} from "lucide-react-native";
import type { ItineraryModificationProposalDTO } from "../../types/aiItinerary";
import { formatMinorCurrency } from "../../utils/financeHelpers";
import { useTheme } from "../../theme";

interface ProposalReviewCardProps {
  proposal: ItineraryModificationProposalDTO;
  isBusy?: boolean;
  onReview: (proposal: ItineraryModificationProposalDTO) => void;
  onApply: (proposal: ItineraryModificationProposalDTO) => void;
  onReject: (proposal: ItineraryModificationProposalDTO) => void;
}

export default function ProposalReviewCard({
  proposal,
  isBusy = false,
  onReview,
  onApply,
  onReject,
}: ProposalReviewCardProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  const isPending = proposal.status === "pending";
  const isApproved = proposal.status === "approved";
  const isInfeasible =
    proposal.status === "infeasible" ||
    proposal.validationStatus === "infeasible";

  const statusColor = isApproved
    ? colors.success
    : isInfeasible
      ? colors.error
      : proposal.status === "rejected" || proposal.status === "superseded"
        ? colors.textMuted
        : colors.ai;

  const statusBg = isApproved
    ? colors.successSoft
    : isInfeasible
      ? colors.errorSoft
      : proposal.status === "rejected" || proposal.status === "superseded"
        ? colors.surfaceMuted
        : colors.aiSoft;

  const statusLabel = isApproved
    ? `Applied (v${proposal.appliedItineraryVersion ?? ""})`
    : isInfeasible
      ? "Validation Conflict"
      : proposal.status === "rejected"
        ? "Rejected"
        : proposal.status === "superseded"
          ? "Outdated"
          : "Pending Review";

  const totalDiffCount =
    proposal.addedActivities.length +
    proposal.modifiedActivities.length +
    proposal.removedActivities.length;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: isPending && !isInfeasible ? colors.ai : colors.border,
          borderRadius: radius.md,
          padding: spacing.sm,
          gap: spacing.xs,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <Sparkles size={sizes.icon.xs} color={colors.ai} />
          <Text
            style={[typography.label, { color: colors.textPrimary, flex: 1 }]}
            numberOfLines={2}
          >
            {proposal.summary}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: statusBg,
            borderRadius: radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Text style={[typography.caption, { color: statusColor, fontWeight: "600" }]}>
            {statusLabel}
          </Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        {proposal.affectedDays.length > 0 && (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Days {proposal.affectedDays.join(", ")}
          </Text>
        )}
        {totalDiffCount > 0 && (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            • {totalDiffCount} activity change{totalDiffCount === 1 ? "" : "s"}
          </Text>
        )}
        {proposal.budgetImpact.revisedEstimatedGroupMinor !== null && (
          <Text style={[typography.label, { color: colors.primary }]}>
            • Est.{" "}
            {formatMinorCurrency(
              proposal.budgetImpact.revisedEstimatedGroupMinor,
              proposal.budgetImpact.currency
            )}
          </Text>
        )}
      </View>

      {proposal.warnings.length > 0 && (
        <View style={styles.warnRow}>
          <AlertTriangle size={sizes.icon.xs} color={colors.warning} />
          <Text
            style={[typography.caption, { color: colors.warning, flex: 1 }]}
            numberOfLines={2}
          >
            {proposal.warnings[0]}
          </Text>
        </View>
      )}

      <View style={[styles.actionsRow, { paddingTop: 4 }]}>
        <TouchableOpacity
          onPress={() => onReview(proposal)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Review proposed changes"
          style={[
            styles.btnSecondary,
            {
              borderColor: colors.border,
              borderRadius: radius.sm,
              minHeight: 36,
            },
          ]}
        >
          <Eye size={sizes.icon.xs} color={colors.textPrimary} />
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Review Changes
          </Text>
        </TouchableOpacity>

        {isPending && !isInfeasible && !proposal.requiresExplicitConfirmation && (
          <>
            <TouchableOpacity
              onPress={() => onReject(proposal)}
              disabled={isBusy}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Reject changes"
              style={[
                styles.btnSecondary,
                {
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  minHeight: 36,
                },
              ]}
            >
              <XCircle size={sizes.icon.xs} color={colors.error} />
              <Text style={[typography.label, { color: colors.error }]}>
                Reject
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => onApply(proposal)}
              disabled={isBusy}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Apply changes"
              style={[
                styles.btnPrimary,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radius.sm,
                  minHeight: 36,
                },
              ]}
            >
              <CheckCircle2 size={sizes.icon.xs} color={colors.onPrimary} />
              <Text style={[typography.label, { color: colors.onPrimary }]}>
                Apply
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  warnRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  btnSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  btnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
  },
});
