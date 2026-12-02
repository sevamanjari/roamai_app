import React from "react";
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  View,
} from "react-native";
import { useTheme } from "../theme";

/**
 * Standardized button component enforcing 52-56 dp height, 48 dp min touch target,
 * and Ocean & Adventure semantic variants.
 *
 * @param {{
 *   title: string;
 *   onPress?: () => void;
 *   variant?: "primary" | "secondary" | "accent" | "ai" | "outline" | "danger";
 *   size?: "md" | "lg";
 *   iconLeft?: React.ReactNode;
 *   iconRight?: React.ReactNode;
 *   loading?: boolean;
 *   disabled?: boolean;
 *   style?: import("react-native").StyleProp<import("react-native").ViewStyle>;
 * }} props
 */
export default function AppButton({
  title,
  onPress,
  variant = "primary", // 'primary' | 'secondary' | 'accent' | 'ai' | 'outline' | 'danger'
  size = "md", // 'md' (52 dp) | 'lg' (56 dp)
  iconLeft = undefined,
  iconRight = undefined,
  loading = false,
  disabled = false,
  style = undefined,
}) {
  const { colors, typography, radius, sizes } = useTheme();

  const variantStyles = {
    primary: {
      container: { backgroundColor: colors.primary },
      textColor: colors.onPrimary,
    },
    secondary: {
      container: {
        backgroundColor: colors.secondarySoft,
        borderWidth: 1,
        borderColor: colors.secondary,
      },
      textColor: colors.secondaryAccessibleText,
    },
    accent: {
      container: { backgroundColor: colors.accent },
      textColor: colors.onAccent,
    },
    ai: {
      container: { backgroundColor: colors.ai },
      textColor: colors.onAI,
    },
    outline: {
      container: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      },
      textColor: colors.textPrimary,
    },
    danger: {
      container: { backgroundColor: colors.errorSoft },
      textColor: colors.error,
    },
  };

  const activeVariant = variantStyles[variant] || variantStyles.primary;
  const buttonHeight =
    size === "lg" ? sizes.buttonHeightLg : sizes.buttonHeight;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[
        styles.base,
        {
          minHeight: buttonHeight,
          minWidth: sizes.touchTargetMin,
          borderRadius: radius.button,
          opacity: disabled ? 0.6 : 1,
        },
        activeVariant.container,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={activeVariant.textColor} />
      ) : (
        <View style={styles.contentRow}>
          {iconLeft}
          <Text
            style={[
              typography.button,
              { color: activeVariant.textColor },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {iconRight}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
