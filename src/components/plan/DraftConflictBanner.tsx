import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { AlertTriangle } from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import type { PlanAIRouteParams } from "../../types/navigation";
import { useTheme } from "../../theme";

interface DraftConflictBannerProps {
  pendingParams: PlanAIRouteParams;
  onKeepDraft: () => void;
  onApplyNew: () => void;
}

/**
 * Explicit prompt preventing silent overwrites when opening Plan AI with new route params
 * while an unfinished draft already exists.
 */
export default function DraftConflictBanner({
  pendingParams,
  onKeepDraft,
  onApplyNew,
}: DraftConflictBannerProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const incomingLabel =
    pendingParams.mode === "discovery"
      ? "Destination Discovery mode"
      : pendingParams.destinationName ||
        pendingParams.presetLabel ||
        "your new selection";

  return (
    <SurfaceCard
      style={{
        borderColor: colors.warning,
        backgroundColor: colors.warningSoft,
      }}
    >
      <View style={[styles.headerRow, { gap: spacing.xs }]}>
        <AlertTriangle size={sizes.icon.sm} color={colors.warning} />
        <Text style={[typography.label, { color: colors.warning }]}>
          Existing draft found
        </Text>
      </View>

      <Text
        style={[
          typography.bodySm,
          { color: colors.textPrimary, marginTop: spacing.xs },
        ]}
      >
        You have an unfinished trip draft saved. Switch to {incomingLabel} or continue where you left off?
      </Text>

      <View
        style={[
          styles.actionsRow,
          { marginTop: spacing.sm, gap: spacing.xs, borderRadius: radius.md },
        ]}
      >
        <AppButton
          title="Keep Draft"
          variant="outline"
          onPress={onKeepDraft}
          style={styles.btn}
        />
        <AppButton
          title="Apply New"
          variant="primary"
          onPress={onApplyNew}
          style={styles.btn}
        />
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  actionsRow: {
    flexDirection: "row",
  },
  btn: {
    flex: 1,
  },
});
