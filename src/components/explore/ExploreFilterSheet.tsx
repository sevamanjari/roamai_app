import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import AppButton from "../AppButton";
import {
  BUDGET_OPTIONS,
  DURATION_OPTIONS,
  GEOGRAPHIC_REGIONS,
  VISIT_MONTHS,
} from "../../data/destinations";
import type { AdvancedFilterValues } from "../../hooks/useDestinations";
import { useTheme } from "../../theme";

interface ExploreFilterSheetProps {
  visible: boolean;
  initialValues: AdvancedFilterValues;
  onClose: () => void;
  onApply: (values: AdvancedFilterValues) => void;
  onReset: () => void;
}

interface FilterSheetBodyProps {
  initialValues: AdvancedFilterValues;
  onClose: () => void;
  onApply: (values: AdvancedFilterValues) => void;
  onReset: () => void;
}

function FilterSheetBody({
  initialValues,
  onClose,
  onApply,
  onReset,
}: FilterSheetBodyProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [draft, setDraft] = useState<AdvancedFilterValues>(initialValues);

  const toggleValue = <K extends keyof AdvancedFilterValues>(
    key: K,
    value: NonNullable<AdvancedFilterValues[K]>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [key]: prev[key] === value ? null : value,
    }));
  };

  const handleReset = () => {
    onReset();
    onClose();
  };

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <SafeAreaView
      edges={["bottom"]}
      style={[
        styles.sheet,
        {
          backgroundColor: colors.surface,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Sheet Header */}
      <View
        style={[
          styles.header,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingVertical: spacing.sm,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Text style={[typography.h2, { color: colors.textPrimary }]}>
          Filter Destinations
        </Text>
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          style={{
            width: sizes.touchTargetMin,
            height: sizes.touchTargetMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <X size={sizes.icon.md} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          gap: spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Budget Per Person Per Day */}
        <View>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Estimated daily budget (per person)
          </Text>
          <Text
            style={[
              typography.caption,
              {
                color: colors.textMuted,
                marginTop: 2,
                marginBottom: spacing.xs,
              },
            ]}
          >
            Local stay, food & sightseeing only — excludes intercity travel.
          </Text>
          <View style={[styles.wrapRow, { gap: spacing.xs }]}>
            {BUDGET_OPTIONS.map((opt) => {
              const isSelected = draft.budgetTier === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => toggleValue("budgetTier", opt.id)}
                  activeOpacity={0.75}
                  style={[
                    styles.chip,
                    {
                      minHeight: sizes.touchTargetMin,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.md,
                      backgroundColor: isSelected
                        ? colors.primarySoft
                        : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected ? colors.primary : colors.textPrimary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    {opt.rangeHint}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Trip Duration */}
        <View>
          <Text
            style={[
              typography.label,
              { color: colors.textPrimary, marginBottom: spacing.xs },
            ]}
          >
            Recommended trip duration
          </Text>
          <View style={[styles.wrapRow, { gap: spacing.xs }]}>
            {DURATION_OPTIONS.map((opt) => {
              const isSelected = draft.durationBucket === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => toggleValue("durationBucket", opt.id)}
                  activeOpacity={0.75}
                  style={[
                    styles.pillChip,
                    {
                      minHeight: sizes.touchTargetMin,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.pill,
                      backgroundColor: isSelected
                        ? colors.primarySoft
                        : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected ? colors.primary : colors.textPrimary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Preferred Travel Month */}
        <View>
          <Text
            style={[
              typography.label,
              { color: colors.textPrimary, marginBottom: spacing.xs },
            ]}
          >
            Preferred travel month
          </Text>
          <View style={[styles.wrapRow, { gap: spacing.xs }]}>
            {VISIT_MONTHS.map((month) => {
              const isSelected = draft.preferredMonth === month;
              return (
                <TouchableOpacity
                  key={month}
                  onPress={() => toggleValue("preferredMonth", month)}
                  activeOpacity={0.75}
                  style={[
                    styles.pillChip,
                    {
                      minHeight: sizes.touchTargetMin,
                      minWidth: 56,
                      paddingHorizontal: spacing.sm,
                      borderRadius: radius.pill,
                      backgroundColor: isSelected
                        ? colors.secondarySoft
                        : colors.background,
                      borderColor: isSelected
                        ? colors.secondary
                        : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected
                          ? colors.secondaryAccessibleText
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {month}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Geographic Region */}
        <View>
          <Text
            style={[
              typography.label,
              { color: colors.textPrimary, marginBottom: spacing.xs },
            ]}
          >
            Geographic region
          </Text>
          <View style={[styles.wrapRow, { gap: spacing.xs }]}>
            {GEOGRAPHIC_REGIONS.map((region) => {
              const isSelected = draft.region === region;
              return (
                <TouchableOpacity
                  key={region}
                  onPress={() => toggleValue("region", region)}
                  activeOpacity={0.75}
                  style={[
                    styles.pillChip,
                    {
                      minHeight: sizes.touchTargetMin,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.pill,
                      backgroundColor: isSelected
                        ? colors.secondarySoft
                        : colors.background,
                      borderColor: isSelected
                        ? colors.secondary
                        : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected
                          ? colors.secondaryAccessibleText
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {region}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Footer Actions */}
      <View
        style={[
          styles.footer,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingVertical: spacing.md,
            borderTopColor: colors.border,
            gap: spacing.sm,
          },
        ]}
      >
        <AppButton
          title="Reset Filters"
          variant="outline"
          onPress={handleReset}
          style={styles.footerBtn}
        />
        <AppButton
          title="Apply Filters"
          variant="primary"
          onPress={handleApply}
          style={styles.footerBtn}
        />
      </View>
    </SafeAreaView>
  );
}

/**
 * Reusable bottom sheet for filtering destinations by daily budget, duration, month, and region.
 */
export default function ExploreFilterSheet({
  visible,
  initialValues,
  onClose,
  onApply,
  onReset,
}: ExploreFilterSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropDismiss} onPress={onClose} />
        {visible ? (
          <FilterSheetBody
            initialValues={initialValues}
            onClose={onClose}
            onApply={onApply}
            onReset={onReset}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(23, 33, 42, 0.45)",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: "86%",
    borderTopWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    borderWidth: 1,
    justifyContent: "center",
    paddingVertical: 8,
  },
  pillChip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    flexDirection: "row",
    borderTopWidth: 1,
  },
  footerBtn: {
    flex: 1,
  },
});
