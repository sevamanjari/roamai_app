import React from "react";
import {
  View,
  TextInput,
  TouchableOpacity,
  Text,
  StyleSheet,
} from "react-native";
import { Search, X, SlidersHorizontal } from "lucide-react-native";
import { useTheme } from "../../theme";

interface ExploreSearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onOpenFilters: () => void;
  activeFilterCount: number;
}

/**
 * Search bar with clear action and advanced filter trigger button.
 */
export default function ExploreSearchBar({
  value,
  onChangeText,
  onOpenFilters,
  activeFilterCount,
}: ExploreSearchBarProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <View style={[styles.row, { gap: spacing.xs }]}>
      <View
        style={[
          styles.inputBox,
          {
            height: sizes.inputHeight,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            paddingLeft: spacing.md - 2,
            paddingRight: value ? spacing.xxs : spacing.md - 2,
          },
        ]}
      >
        <Search size={sizes.icon.md - 2} color={colors.secondary} />
        <TextInput
          style={[
            styles.input,
            typography.body,
            { color: colors.textPrimary },
          ]}
          placeholder="Search city, state, or interest..."
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search destinations"
        />
        {Boolean(value) && (
          <TouchableOpacity
            onPress={() => onChangeText("")}
            style={{
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <X size={sizes.icon.sm} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity
        onPress={onOpenFilters}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Open advanced filters"
        style={[
          styles.filterBtn,
          {
            width: sizes.inputHeight,
            height: sizes.inputHeight,
            borderRadius: radius.md,
            backgroundColor:
              activeFilterCount > 0 ? colors.primarySoft : colors.surface,
            borderColor:
              activeFilterCount > 0 ? colors.primary : colors.border,
          },
        ]}
      >
        <SlidersHorizontal
          size={sizes.icon.md - 2}
          color={activeFilterCount > 0 ? colors.primary : colors.textPrimary}
        />
        {activeFilterCount > 0 && (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: colors.onPrimary }]}>
              {activeFilterCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  inputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  input: {
    flex: 1,
    height: "100%",
  },
  filterBtn: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
});
