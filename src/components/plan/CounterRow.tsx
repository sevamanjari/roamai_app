import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { useTheme } from "../../theme";

interface CounterRowProps {
  label: string;
  subtitle?: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (nextValue: number) => void;
}

/**
 * Accessible stepper row with >= 48 dp touch targets for numeric counts.
 */
export default function CounterRow({
  label,
  subtitle,
  value,
  min = 0,
  max = 30,
  onChange,
}: CounterRowProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const canDecrement = value > min;
  const canIncrement = value < max;

  return (
    <View
      style={[
        styles.row,
        {
          minHeight: sizes.touchTargetMin + 8,
          paddingVertical: spacing.xs,
        },
      ]}
    >
      <View style={styles.labelCol}>
        <Text style={[typography.label, { color: colors.textPrimary }]}>
          {label}
        </Text>
        {Boolean(subtitle) && (
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, marginTop: 2 },
            ]}
          >
            {subtitle}
          </Text>
        )}
      </View>

      <View style={[styles.controls, { gap: spacing.sm }]}>
        <TouchableOpacity
          onPress={() => canDecrement && onChange(value - 1)}
          disabled={!canDecrement}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          style={[
            styles.btn,
            {
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              borderRadius: radius.md,
              borderColor: colors.border,
              backgroundColor: colors.background,
              opacity: canDecrement ? 1 : 0.4,
            },
          ]}
        >
          <Minus size={sizes.icon.sm} color={colors.textPrimary} />
        </TouchableOpacity>

        <Text
          style={[
            typography.h3,
            styles.valueText,
            { color: colors.textPrimary },
          ]}
        >
          {value}
        </Text>

        <TouchableOpacity
          onPress={() => canIncrement && onChange(value + 1)}
          disabled={!canIncrement}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          style={[
            styles.btn,
            {
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              borderRadius: radius.md,
              borderColor: colors.border,
              backgroundColor: colors.background,
              opacity: canIncrement ? 1 : 0.4,
            },
          ]}
        >
          <Plus size={sizes.icon.sm} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  labelCol: {
    flex: 1,
    paddingRight: 12,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
  },
  btn: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  valueText: {
    minWidth: 28,
    textAlign: "center",
  },
});
