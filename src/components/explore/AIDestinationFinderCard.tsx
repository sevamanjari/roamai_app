import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Sparkles, ChevronRight } from "lucide-react-native";
import { useTheme } from "../../theme";

interface AIDestinationFinderCardProps {
  onPress: () => void;
}

/**
 * Compact AI destination discovery prompt card navigating to Plan AI discovery mode.
 */
export default function AIDestinationFinderCard({
  onPress,
}: AIDestinationFinderCardProps) {
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel="Find my ideal destination. Discover places that match your preferences."
      style={[
        styles.card,
        {
          minHeight: sizes.touchTargetMin,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.card,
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
        <Sparkles size={sizes.icon.md} color={colors.ai} />
      </View>

      <View style={styles.textCol}>
        <Text
          style={[typography.h3, { color: colors.textPrimary, fontSize: 15 }]}
          numberOfLines={1}
        >
          Find my ideal destination
        </Text>
        <Text
          style={[
            typography.bodySm,
            { color: colors.textSecondary, marginTop: 2 },
          ]}
          numberOfLines={2}
        >
          Discover places that match your preferences.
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
