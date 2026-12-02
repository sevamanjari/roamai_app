import React from "react";
import { ScrollView, TouchableOpacity, Text, StyleSheet } from "react-native";
import { TRAVEL_CATEGORIES } from "../../data/destinations";
import type { TravelCategory } from "../../types/destination";
import { useTheme } from "../../theme";

interface CategoryFilterRowProps {
  selectedCategory: TravelCategory;
  onSelectCategory: (category: TravelCategory) => void;
}

/**
 * Single horizontally scrollable row of travel category filter pills.
 */
export default function CategoryFilterRow({
  selectedCategory,
  onSelectCategory,
}: CategoryFilterRowProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[styles.row, { gap: spacing.xs }]}
    >
      {TRAVEL_CATEGORIES.map((category) => {
        const isActive = selectedCategory === category;
        return (
          <TouchableOpacity
            key={category}
            onPress={() => onSelectCategory(category)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            style={[
              styles.chip,
              {
                height: sizes.touchTargetMin,
                paddingHorizontal: spacing.md,
                borderRadius: radius.pill,
                backgroundColor: isActive
                  ? colors.secondarySoft
                  : colors.surface,
                borderColor: isActive ? colors.secondary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                typography.label,
                {
                  color: isActive
                    ? colors.secondaryAccessibleText
                    : colors.textSecondary,
                },
              ]}
            >
              {category}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  row: {
    alignItems: "center",
    paddingVertical: 2,
  },
  chip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
