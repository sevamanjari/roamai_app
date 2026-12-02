import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme } from "../theme";

/**
 * Shared top header bar for main tab screens using Manrope headings and Inter subtitles.
 *
 * @param {{
 *   title: string;
 *   subtitle?: string;
 *   rightElement?: React.ReactNode;
 * }} props
 */
export default function ScreenHeader({
  title,
  subtitle = undefined,
  rightElement = undefined,
}) {
  const { colors, typography, spacing, sizes } = useTheme();

  return (
    <View
      style={[
        styles.header,
        {
          minHeight: sizes.headerMinHeight,
          paddingHorizontal: spacing.screenPadding,
          paddingVertical: spacing.sm + 2,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <View style={[styles.textCol, { paddingRight: spacing.sm }]}>
        <Text
          style={[typography.h2, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {Boolean(subtitle) && (
          <Text
            style={[
              typography.bodySm,
              { color: colors.textSecondary, marginTop: 2 },
            ]}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        )}
      </View>
      {rightElement ? <View style={styles.rightCol}>{rightElement}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  textCol: {
    flex: 1,
  },
  rightCol: {
    alignItems: "flex-end",
  },
});
