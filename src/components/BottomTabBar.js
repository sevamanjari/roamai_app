import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAIN_TABS } from "../constants/navigation";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";

/**
 * Minimal, accessible five-tab bottom navigation bar using Ocean & Adventure tokens.
 * Enforces >= 48 dp touch targets on every tab.
 */
export default function BottomTabBar({ activeTab, onSelectTab }) {
  const insets = useSafeAreaInsets();
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();
  const { t } = useI18n();
  const bottomPadding = Math.max(insets.bottom, spacing.xs);

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingTop: spacing.xs,
          paddingBottom: bottomPadding,
        },
        shadows.sm,
      ]}
    >
      <View
        style={[
          styles.innerRow,
          {
            maxWidth: sizes.contentMaxWidth,
            paddingHorizontal: spacing.xs,
          },
        ]}
      >
        {MAIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          const activeColor = tab.isPrimary ? colors.ai : colors.primary;
          const activeBg = tab.isPrimary ? colors.aiSoft : colors.primarySoft;

          return (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.tabItem,
                {
                  minHeight: sizes.touchTargetMin,
                  minWidth: sizes.touchTargetMin,
                },
              ]}
              onPress={() => onSelectTab(tab.key)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
            >
              <View
                style={[
                  styles.iconPill,
                  { borderRadius: radius.md },
                  isActive && { backgroundColor: activeBg },
                ]}
              >
                <Icon
                  size={sizes.icon.md}
                  color={isActive ? activeColor : colors.textMuted}
                />
              </View>
              <Text
                style={[
                  typography.tabLabel,
                  {
                    color: isActive ? activeColor : colors.textMuted,
                    marginTop: 2,
                  },
                ]}
                numberOfLines={1}
              >
                {t(`tabs.${tab.key}`) || tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
  },
  innerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    alignSelf: "center",
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
  },
  iconPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
});
