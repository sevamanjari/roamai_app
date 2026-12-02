import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Briefcase, ChevronRight } from "lucide-react-native";
import { useTheme } from "../../theme";

/**
 * Compact contextual card shown only when the user has an upcoming or unfinished trip.
 */
export default function ExistingTripCard({ trip, onPress }) {
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();

  if (!trip || trip.status === "completed") {
    return null;
  }

  const isOngoing = trip.status === "ongoing";
  const isUnfinished = trip.status === "draft" || trip.status === "unfinished";
  const actionLabel = isOngoing
    ? "Continue Journey"
    : isUnfinished
      ? "Continue Planning"
      : "View Trip";
  const subtitle =
    trip.dateRange ||
    (isOngoing ? "Active journey" : isUnfinished ? "Draft itinerary" : "Upcoming trip");
  const accentColor = isOngoing ? colors.secondaryAccessibleText : colors.primary;
  const accentBg = isOngoing ? colors.secondarySoft : colors.primarySoft;

  return (
    <TouchableOpacity
      onPress={() => onPress(trip, isUnfinished)}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${trip.title || trip.destination || "Your trip"} - ${actionLabel}`}
        style={[
          styles.card,
          {
            minHeight: sizes.touchTargetMin,
            backgroundColor: colors.surface,
            borderRadius: radius.card,
            borderColor: isOngoing ? colors.secondary : colors.border,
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
            backgroundColor: accentBg,
          },
        ]}
      >
        <Briefcase size={sizes.icon.md - 2} color={accentColor} />
      </View>

      <View style={styles.textCol}>
        <Text
          style={[typography.label, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {trip.title || trip.destination || "Saved Trip"}
        </Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: 2 },
          ]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>

      <View style={styles.actionWrap}>
        <Text style={[typography.label, { color: accentColor }]}>
          {actionLabel}
        </Text>
        <ChevronRight size={sizes.icon.sm} color={accentColor} />
      </View>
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
  actionWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
});
