import React from "react";
import { View, StyleSheet } from "react-native";
import { useTheme } from "../theme";

/**
 * Standardized surface card with 16 dp corner radius, subtle border, and minimal elevation.
 *
 * @param {{
 *   children: React.ReactNode;
 *   style?: import("react-native").StyleProp<import("react-native").ViewStyle>;
 *   padded?: boolean;
 * }} props
 */
export default function SurfaceCard({ children, style = undefined, padded = true }) {
  const { colors, radius, spacing, shadows } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          borderColor: colors.border,
          padding: padded ? spacing.lg : 0,
        },
        shadows.sm,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: "hidden",
  },
});
