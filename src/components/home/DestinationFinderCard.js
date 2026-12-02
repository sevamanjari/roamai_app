import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Compass, ChevronRight } from "lucide-react-native";
import { useTheme } from "../../theme";

/**
 * Compact horizontal card launching Plan AI in destination discovery mode.
 */
export default function DestinationFinderCard({ onPress }) {
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel="Not sure where to go? Let AI find your ideal destination."
      style={[
        styles.card,
        {
          minHeight: sizes.touchTargetMin,
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          borderColor: colors.border,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm + 2,
          gap: spacing.sm,
        },
        shadows.sm,
      ]}
    >
      <View
        style={[
          styles.iconBox,
          {
            width: sizes.avatar.md - 4,
            height: sizes.avatar.md - 4,
            borderRadius: radius.md,
            backgroundColor: colors.aiSoft,
          },
        ]}
      >
        <Compass size={sizes.icon.md} color={colors.ai} />
      </View>

      <View style={styles.textCol}>
        <Text
          style={[typography.h3, { color: colors.textPrimary, fontSize: 15 }]}
          numberOfLines={1}
        >
          Not sure where to go?
        </Text>
        <Text
          style={[
            typography.bodySm,
            { color: colors.textSecondary, marginTop: 2 },
          ]}
          numberOfLines={2}
        >
          Let AI find your ideal destination.
        </Text>
      </View>

      <ChevronRight size={sizes.icon.md} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  iconBox: {
    alignItems: "center",
    justifyContent: "center",
  },
  textCol: {
    flex: 1,
  },
});
