import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Car, Calendar, Users, User } from "lucide-react-native";
import { useTheme } from "../../theme";

export const QUICK_PLAN_OPTIONS = [
  { id: "road-trip", label: "Road Trip", icon: Car },
  { id: "weekend", label: "Weekend", icon: Calendar },
  { id: "family", label: "Family", icon: Users },
  { id: "solo", label: "Solo", icon: User },
];

/**
 * Single row of four minimal quick-planning shortcuts opening Plan AI with a preset.
 */
export default function QuickPlanRow({ onSelectOption }) {
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();

  return (
    <View>
      <Text
        style={[
          typography.label,
          { color: colors.textSecondary, marginBottom: spacing.xs + 2 },
        ]}
      >
        Quick start
      </Text>

      <View style={[styles.row, { gap: spacing.xs }]}>
        {QUICK_PLAN_OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <TouchableOpacity
              key={option.id}
              onPress={() => onSelectOption(option)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Plan a ${option.label} trip`}
              style={[
                styles.optionCard,
                {
                  minHeight: sizes.touchTargetMin + 24,
                  backgroundColor: colors.surface,
                  borderRadius: radius.card,
                  borderColor: colors.border,
                  paddingVertical: spacing.sm,
                  paddingHorizontal: spacing.xxs,
                  gap: spacing.xs,
                },
                shadows.sm,
              ]}
            >
              <View
                style={[
                  styles.iconCircle,
                  {
                    width: sizes.avatar.sm,
                    height: sizes.avatar.sm,
                    borderRadius: sizes.avatar.sm / 2,
                    backgroundColor: colors.secondarySoft,
                  },
                ]}
              >
                <Icon size={sizes.icon.md - 2} color={colors.secondary} />
              </View>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textPrimary, textAlign: "center" },
                ]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  optionCard: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  iconCircle: {
    alignItems: "center",
    justifyContent: "center",
  },
});
