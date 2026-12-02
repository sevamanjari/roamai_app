import React, { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { useTheme } from "../theme";

/**
 * Reusable labeled input field enforcing 52 dp input height, 48 dp action targets,
 * and centralized Ocean & Adventure theme tokens.
 */
export default function AuthTextField({
  label,
  icon: Icon,
  value,
  onChangeText,
  placeholder,
  isPassword = false,
  rightLabel,
  onRightLabelPress,
  ...inputProps
}) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  return (
    <View style={{ marginBottom: spacing.md }}>
      <View style={[styles.labelRow, { marginBottom: spacing.xs }]}>
        <Text style={[typography.label, { color: colors.textPrimary }]}>
          {label}
        </Text>
        {Boolean(rightLabel) && (
          <TouchableOpacity
            onPress={onRightLabelPress}
            activeOpacity={0.7}
            style={[
              styles.rightLabelTouch,
              { minHeight: sizes.touchTargetMin, minWidth: sizes.touchTargetMin },
            ]}
          >
            <Text style={[typography.caption, { color: colors.primary }]}>
              {rightLabel}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View
        style={[
          styles.inputWrapper,
          {
            height: sizes.inputHeight,
            borderRadius: radius.md,
            borderColor: isFocused ? colors.primary : colors.border,
            backgroundColor: isFocused ? colors.surface : colors.background,
            paddingLeft: spacing.md - 2,
            paddingRight: isPassword ? spacing.xxs : spacing.md - 2,
          },
        ]}
      >
        {Icon && (
          <Icon
            size={sizes.icon.md - 2}
            color={isFocused ? colors.primary : colors.textMuted}
          />
        )}
        <TextInput
          style={[
            styles.input,
            typography.body,
            { color: colors.textPrimary, fontSize: 15 },
          ]}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          secureTextEntry={isPassword && !isVisible}
          {...inputProps}
        />
        {isPassword && (
          <TouchableOpacity
            onPress={() => setIsVisible((prev) => !prev)}
            style={{
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityLabel={isVisible ? "Hide password" : "Show password"}
          >
            {isVisible ? (
              <EyeOff size={sizes.icon.md - 2} color={colors.textSecondary} />
            ) : (
              <Eye size={sizes.icon.md - 2} color={colors.textSecondary} />
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 24,
  },
  rightLabelTouch: {
    justifyContent: "center",
    alignItems: "flex-end",
    marginTop: -14,
    marginBottom: -4,
    paddingHorizontal: 4,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 10,
  },
  input: {
    flex: 1,
    height: "100%",
  },
});
