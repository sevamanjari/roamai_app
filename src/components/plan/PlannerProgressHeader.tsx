import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react-native";
import { useTheme } from "../../theme";

const STEP_TITLES = [
  "Destination",
  "Travel Dates",
  "Travellers",
  "Transportation",
  "Budget",
  "Preferences",
  "Review",
];

interface PlannerProgressHeaderProps {
  currentStep: number;
  hasSavedDraft: boolean;
  onBack: () => void;
  onStartNewPress: () => void;
  onDiscardPress: () => void;
}

/**
 * Compact header with step progress bar, back button, and draft management actions.
 */
export default function PlannerProgressHeader({
  currentStep,
  hasSavedDraft,
  onBack,
  onStartNewPress,
  onDiscardPress,
}: PlannerProgressHeaderProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const title = STEP_TITLES[currentStep - 1] || "Plan AI";
  const progressPct = `${Math.round((currentStep / 7) * 100)}%`;

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          paddingHorizontal: spacing.screenPadding,
          paddingTop: spacing.xs + 2,
          paddingBottom: spacing.sm,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.leftGroup}>
          {currentStep > 1 && (
            <TouchableOpacity
              onPress={onBack}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                marginLeft: -12,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          )}
          <View style={styles.titleCol}>
            <Text style={[typography.caption, { color: colors.ai }]}>
              Step {currentStep} of 7
            </Text>
            <Text
              style={[typography.h2, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {title}
            </Text>
          </View>
        </View>

        <View style={[styles.actionsRow, { gap: spacing.xxs }]}>
          <TouchableOpacity
            onPress={onStartNewPress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Start new trip"
            style={[
              styles.iconAction,
              {
                minWidth: sizes.touchTargetMin,
                minHeight: sizes.touchTargetMin,
                borderRadius: radius.sm,
              },
            ]}
          >
            <RotateCcw size={sizes.icon.sm} color={colors.textSecondary} />
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginLeft: 4 },
              ]}
            >
              New
            </Text>
          </TouchableOpacity>

          {hasSavedDraft && (
            <TouchableOpacity
              onPress={onDiscardPress}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Discard draft"
              style={[
                styles.iconAction,
                {
                  minWidth: sizes.touchTargetMin,
                  minHeight: sizes.touchTargetMin,
                  borderRadius: radius.sm,
                },
              ]}
            >
              <Trash2 size={sizes.icon.sm} color={colors.error} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View
        style={[
          styles.track,
          {
            backgroundColor: colors.surfaceMuted,
            borderRadius: radius.pill,
            marginTop: spacing.xs,
          },
        ]}
      >
        <View
          style={[
            styles.fill,
            {
              width: progressPct as `${number}%`,
              backgroundColor: colors.primary,
              borderRadius: radius.pill,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderBottomWidth: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  leftGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  titleCol: {
    flex: 1,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  track: {
    height: 6,
    width: "100%",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
  },
});
