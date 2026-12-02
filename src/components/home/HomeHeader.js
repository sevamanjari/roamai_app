import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { User } from "lucide-react-native";
import { useTheme } from "../../theme";

function getTimeBasedGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getFirstName(user) {
  if (!user || user.isGuest || !user.name) return "";
  return user.name.trim().split(/\s+/)[0] || "";
}

/**
 * Compact personalized Home header with time-based greeting and Profile shortcut.
 */
export default function HomeHeader({ user, onProfilePress }) {
  const { colors, typography, spacing, sizes } = useTheme();
  const firstName = getFirstName(user);
  const timeGreeting = getTimeBasedGreeting();
  const greetingText = firstName
    ? `${timeGreeting}, ${firstName}`
    : timeGreeting;
  const initial = firstName ? firstName.charAt(0).toUpperCase() : "";

  return (
    <View
      style={[
        styles.container,
        {
          paddingHorizontal: spacing.screenPadding,
          paddingTop: spacing.sm,
          paddingBottom: spacing.xs,
        },
      ]}
    >
      <View style={styles.textCol}>
        <Text
          style={[typography.bodySm, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          {greetingText}
        </Text>
        <Text
          style={[typography.h1, { color: colors.textPrimary, marginTop: 2 }]}
          numberOfLines={1}
        >
          Where to next?
        </Text>
      </View>

      <TouchableOpacity
        onPress={onProfilePress}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Open profile"
        style={[
          styles.avatarButton,
          {
            minWidth: sizes.touchTargetMin,
            minHeight: sizes.touchTargetMin,
          },
        ]}
      >
        <View
          style={[
            styles.avatarCircle,
            {
              width: sizes.avatar.sm + 4,
              height: sizes.avatar.sm + 4,
              borderRadius: (sizes.avatar.sm + 4) / 2,
              backgroundColor: colors.primarySoft,
              borderColor: colors.border,
            },
          ]}
        >
          {initial ? (
            <Text style={[typography.label, { color: colors.primary }]}>
              {initial}
            </Text>
          ) : (
            <User size={sizes.icon.md - 2} color={colors.primary} />
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  textCol: {
    flex: 1,
    paddingRight: 12,
  },
  avatarButton: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  avatarCircle: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
});
