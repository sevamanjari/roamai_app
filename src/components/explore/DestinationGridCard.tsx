import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import DestinationImage from "./DestinationImage";
import type { Destination } from "../../types/destination";
import { useTheme } from "../../theme";

interface DestinationGridCardProps {
  destination: Destination;
  onPress: (destination: Destination) => void;
}

/**
 * Compact destination card sized for a two-column Explore grid.
 */
export default function DestinationGridCard({
  destination,
  onPress,
}: DestinationGridCardProps) {
  const { colors, typography, spacing, radius, shadows } = useTheme();
  const visibleCategories = destination.categories.slice(0, 2);

  return (
    <TouchableOpacity
      onPress={() => onPress(destination)}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${destination.name}, ${destination.stateOrRegion}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.card,
        },
        shadows.sm,
      ]}
    >
      <DestinationImage
        uri={destination.coverImage}
        containerStyle={styles.image}
        accessibilityLabel={`${destination.name} landscape`}
      />

      <View style={{ padding: spacing.sm }}>
        <Text
          style={[typography.h3, { color: colors.textPrimary, fontSize: 15 }]}
          numberOfLines={1}
        >
          {destination.name}
        </Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: 2 },
          ]}
          numberOfLines={1}
        >
          {destination.stateOrRegion}
        </Text>

        <View
          style={[
            styles.tagsRow,
            { marginTop: spacing.xs, gap: spacing.xxs + 2 },
          ]}
        >
          {visibleCategories.map((cat) => (
            <View
              key={cat}
              style={[
                styles.tagPill,
                {
                  backgroundColor: colors.secondarySoft,
                  borderRadius: radius.xs,
                  paddingHorizontal: spacing.xs - 1,
                  paddingVertical: 3,
                },
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  {
                    color: colors.secondaryAccessibleText,
                    fontFamily: typography.fonts.bodySemiBold,
                  },
                ]}
                numberOfLines={1}
              >
                {cat}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderWidth: 1,
    overflow: "hidden",
  },
  image: {
    height: 118,
  },
  tagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  tagPill: {
    maxWidth: "100%",
  },
  tagText: {
    fontSize: 10,
    lineHeight: 13,
  },
});
