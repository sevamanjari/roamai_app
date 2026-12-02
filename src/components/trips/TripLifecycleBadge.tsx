import React from "react";
import { View, Text, StyleSheet } from "react-native";
import type { ManagedTripSummaryDTO } from "../../types/aiItinerary";
import { useTheme } from "../../theme";

export type TripBadgeKind =
  | "ongoing"
  | "upcoming"
  | "planned"
  | "completed"
  | "cancelled"
  | "draft"
  | "generating"
  | "failed";

export function resolveSummaryBadgeKind(
  trip: ManagedTripSummaryDTO
): TripBadgeKind {
  if (trip.lifecycleStatus === "ongoing") return "ongoing";
  if (trip.lifecycleStatus === "completed") return "completed";
  if (trip.lifecycleStatus === "cancelled") return "cancelled";
  if (trip.isUpcoming) return "upcoming";
  return "planned";
}

interface TripLifecycleBadgeProps {
  kind: TripBadgeKind;
  startsInDays?: number | null;
}

export default function TripLifecycleBadge({
  kind,
  startsInDays = null,
}: TripLifecycleBadgeProps) {
  const { colors, typography, radius } = useTheme();

  let bg = colors.primarySoft;
  let fg = colors.primary;
  let label = "Planned";

  switch (kind) {
    case "ongoing":
      bg = colors.secondarySoft;
      fg = colors.secondaryAccessibleText;
      label = "Ongoing";
      break;
    case "upcoming":
      bg = colors.primarySoft;
      fg = colors.primary;
      if (startsInDays === 0) label = "Starts Today";
      else if (startsInDays === 1) label = "Tomorrow";
      else if (typeof startsInDays === "number" && startsInDays > 1) {
        label = `In ${startsInDays}d`;
      } else {
        label = "Upcoming";
      }
      break;
    case "completed":
      bg = colors.successSoft;
      fg = colors.success;
      label = "Completed";
      break;
    case "cancelled":
      bg = colors.errorSoft;
      fg = colors.error;
      label = "Cancelled";
      break;
    case "draft":
      bg = colors.warningSoft;
      fg = colors.warning;
      label = "Draft";
      break;
    case "generating":
      bg = colors.aiSoft;
      fg = colors.ai;
      label = "Generating";
      break;
    case "failed":
      bg = colors.errorSoft;
      fg = colors.error;
      label = "Failed";
      break;
  }

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: bg, borderRadius: radius.pill },
      ]}
    >
      <Text style={[typography.tabLabel, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
});
