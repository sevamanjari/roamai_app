import React, { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type {
  TravelInterest,
  TravelPace,
  TripPlanningState,
} from "../../types/tripPlanning";
import { useTheme } from "../../theme";

const INTEREST_OPTIONS: TravelInterest[] = [
  "Nature",
  "Mountains",
  "Beaches",
  "Adventure",
  "Spiritual",
  "Heritage",
  "Wildlife",
  "Food",
  "Shopping",
  "Snowfall",
  "Hidden Gems",
  "Relaxation",
];

const PACE_OPTIONS: { id: TravelPace; label: string; hint: string }[] = [
  { id: "relaxed", label: "Relaxed", hint: "Fewer stops, slow mornings" },
  { id: "balanced", label: "Balanced", hint: "Mix of highlights & rest" },
  {
    id: "explore-maximum",
    label: "Explore Maximum",
    hint: "Full days & packed sights",
  },
];

interface Step6PreferencesProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step6Preferences({
  state,
  onChangeState,
}: Step6PreferencesProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const { preferences } = state;

  const toggleInterest = (interest: TravelInterest) => {
    onChangeState((prev) => {
      const exists = prev.preferences.interests.includes(interest);
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          interests: exists
            ? prev.preferences.interests.filter((i) => i !== interest)
            : [...prev.preferences.interests, interest],
        },
      };
    });
  };

  return (
    <View style={{ gap: spacing.md }}>
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Travel interests
        </Text>
        <View style={[styles.wrapRow, { gap: spacing.xs }]}>
          {INTEREST_OPTIONS.map((interest) => {
            const isSelected = preferences.interests.includes(interest);
            return (
              <TouchableOpacity
                key={interest}
                onPress={() => toggleInterest(interest)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={[
                  styles.chip,
                  {
                    minHeight: sizes.touchTargetMin,
                    paddingHorizontal: spacing.md,
                    borderRadius: radius.pill,
                    backgroundColor: isSelected
                      ? colors.secondarySoft
                      : colors.background,
                    borderColor: isSelected ? colors.secondary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color: isSelected
                        ? colors.secondaryAccessibleText
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {interest}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>

      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Travel pace
        </Text>
        <View style={{ gap: spacing.xs }}>
          {PACE_OPTIONS.map((opt) => {
            const isSelected = preferences.pace === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() =>
                  onChangeState((prev) => ({
                    ...prev,
                    preferences: { ...prev.preferences, pace: opt.id },
                  }))
                }
                activeOpacity={0.75}
                style={[
                  styles.paceCard,
                  {
                    minHeight: sizes.touchTargetMin + 6,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs,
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
                    { color: isSelected ? colors.primary : colors.textPrimary },
                  ]}
                >
                  {opt.label}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {opt.hint}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>

      {/* Collapsible Advanced Options (collapsed by default) */}
      <SurfaceCard>
        <TouchableOpacity
          onPress={() => setAdvancedOpen((prev) => !prev)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: advancedOpen }}
          style={[styles.collapseHeader, { minHeight: sizes.touchTargetMin }]}
        >
          <View style={styles.collapseTextCol}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Dietary, special requirements & notes
            </Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Optional instructions for AI
            </Text>
          </View>
          {advancedOpen ? (
            <ChevronUp size={sizes.icon.md} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={sizes.icon.md} color={colors.textSecondary} />
          )}
        </TouchableOpacity>

        {advancedOpen && (
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            <View>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginBottom: 4 },
                ]}
              >
                Dietary preferences (optional)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  typography.body,
                  {
                    height: sizes.inputHeight,
                    borderRadius: radius.md,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                    color: colors.textPrimary,
                    paddingHorizontal: spacing.md - 2,
                  },
                ]}
                placeholder="e.g. Vegetarian, Jain, vegan, gluten-free"
                placeholderTextColor={colors.textMuted}
                value={preferences.dietaryPreferences}
                onChangeText={(dietaryPreferences) =>
                  onChangeState((prev) => ({
                    ...prev,
                    preferences: { ...prev.preferences, dietaryPreferences },
                  }))
                }
              />
            </View>

            <View>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginBottom: 4 },
                ]}
              >
                Special requirements (optional)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  typography.body,
                  {
                    height: sizes.inputHeight,
                    borderRadius: radius.md,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                    color: colors.textPrimary,
                    paddingHorizontal: spacing.md - 2,
                  },
                ]}
                placeholder="e.g. Avoid late-night mountain drives"
                placeholderTextColor={colors.textMuted}
                value={preferences.specialRequirements}
                onChangeText={(specialRequirements) =>
                  onChangeState((prev) => ({
                    ...prev,
                    preferences: { ...prev.preferences, specialRequirements },
                  }))
                }
              />
            </View>

            <View>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginBottom: 4 },
                ]}
              >
                Additional instructions (optional)
              </Text>
              <TextInput
                style={[
                  styles.multilineInput,
                  typography.body,
                  {
                    minHeight: 84,
                    borderRadius: radius.md,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                    color: colors.textPrimary,
                    paddingHorizontal: spacing.md - 2,
                    paddingVertical: spacing.sm,
                  },
                ]}
                multiline
                textAlignVertical="top"
                placeholder="Any extra context or priorities for your trip..."
                placeholderTextColor={colors.textMuted}
                value={preferences.additionalInstructions}
                onChangeText={(additionalInstructions) =>
                  onChangeState((prev) => ({
                    ...prev,
                    preferences: { ...prev.preferences, additionalInstructions },
                  }))
                }
              />
            </View>
          </View>
        )}
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  paceCard: {
    borderWidth: 1,
    justifyContent: "center",
  },
  collapseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  collapseTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  input: {
    borderWidth: 1,
  },
  multilineInput: {
    borderWidth: 1,
  },
});
