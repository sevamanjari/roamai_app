import React from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import { User, Users } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import CounterRow from "./CounterRow";
import { getSuggestedTravellers } from "../../services/tripPlannerValidation";
import type {
  ChildAgeGroup,
  TravellerType,
  TripPlanningState,
} from "../../types/tripPlanning";
import { useTheme } from "../../theme";

const TRAVELLER_TYPES: { id: TravellerType; label: string; hint: string }[] = [
  { id: "solo", label: "Solo", hint: "1 traveller" },
  { id: "couple", label: "Couple", hint: "2 adults" },
  { id: "friends", label: "Friends", hint: "Group of 3+" },
  { id: "family", label: "Family", hint: "Adults & kids" },
];

const AGE_GROUPS: { id: ChildAgeGroup; label: string }[] = [
  { id: "0-2", label: "0–2 yrs" },
  { id: "3-7", label: "3–7 yrs" },
  { id: "8-12", label: "8–12 yrs" },
  { id: "13-17", label: "13–17 yrs" },
];

interface Step3TravellersProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step3Travellers({
  state,
  onChangeState,
}: Step3TravellersProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { travellers } = state;

  const handleSelectType = (type: TravellerType) => {
    const suggested = getSuggestedTravellers(type);
    onChangeState((prev) => ({
      ...prev,
      travellers: {
        ...prev.travellers,
        type,
        adults: suggested.adults,
        children: suggested.children,
        seniors: suggested.seniors,
        childAgeGroups: suggested.children === 0 ? [] : prev.travellers.childAgeGroups,
      },
    }));
  };

  const toggleAgeGroup = (group: ChildAgeGroup) => {
    onChangeState((prev) => {
      const exists = prev.travellers.childAgeGroups.includes(group);
      return {
        ...prev,
        travellers: {
          ...prev.travellers,
          childAgeGroups: exists
            ? prev.travellers.childAgeGroups.filter((g) => g !== group)
            : [...prev.travellers.childAgeGroups, group],
        },
      };
    });
  };

  const isSolo = travellers.type === "solo";

  return (
    <View style={{ gap: spacing.md }}>
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Who is travelling?
        </Text>
        <View style={[styles.grid, { gap: spacing.xs }]}>
          {TRAVELLER_TYPES.map((item) => {
            const isSelected = travellers.type === item.id;
            const Icon = item.id === "solo" ? User : Users;
            return (
              <TouchableOpacity
                key={item.id}
                onPress={() => handleSelectType(item.id)}
                activeOpacity={0.75}
                style={[
                  styles.typeCard,
                  {
                    minHeight: sizes.touchTargetMin + 14,
                    padding: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: isSelected
                      ? colors.primarySoft
                      : colors.background,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Icon
                  size={sizes.icon.sm}
                  color={isSelected ? colors.primary : colors.textMuted}
                />
                <Text
                  style={[
                    typography.label,
                    {
                      color: isSelected ? colors.primary : colors.textPrimary,
                      marginTop: 4,
                    },
                  ]}
                >
                  {item.label}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {item.hint}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>

      <SurfaceCard style={{ gap: spacing.xs }}>
        <CounterRow
          label="Adults"
          subtitle="Ages 18+"
          value={travellers.adults}
          min={1}
          max={isSolo ? 1 : 20}
          onChange={(adults) =>
            onChangeState((prev) => ({
              ...prev,
              travellers: {
                ...prev.travellers,
                adults,
                seniors: Math.min(prev.travellers.seniors, adults),
              },
            }))
          }
        />

        <CounterRow
          label="Children"
          subtitle="Ages 0–17"
          value={travellers.children}
          min={0}
          max={isSolo ? 0 : 12}
          onChange={(children) =>
            onChangeState((prev) => ({
              ...prev,
              travellers: {
                ...prev.travellers,
                children,
                childAgeGroups: children === 0 ? [] : prev.travellers.childAgeGroups,
              },
            }))
          }
        />

        {travellers.children > 0 && (
          <View style={{ paddingVertical: spacing.xs }}>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginBottom: spacing.xs },
              ]}
            >
              Child age groups (optional)
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs }]}>
              {AGE_GROUPS.map((group) => {
                const isSelected = travellers.childAgeGroups.includes(group.id);
                return (
                  <TouchableOpacity
                    key={group.id}
                    onPress={() => toggleAgeGroup(group.id)}
                    activeOpacity={0.75}
                    style={[
                      styles.ageChip,
                      {
                        minHeight: sizes.touchTargetMin,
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
                        typography.caption,
                        {
                          color: isSelected
                            ? colors.secondaryAccessibleText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {group.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        <CounterRow
          label="Senior citizens"
          subtitle="Included within adult count (60+)"
          value={travellers.seniors}
          min={0}
          max={travellers.adults}
          onChange={(seniors) =>
            onChangeState((prev) => ({
              ...prev,
              travellers: { ...prev.travellers, seniors },
            }))
          }
        />
      </SurfaceCard>

      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Accessibility requirements (optional)
        </Text>
        <TextInput
          style={[
            styles.input,
            typography.body,
            {
              minHeight: sizes.inputHeight,
              borderRadius: radius.md,
              borderColor: colors.border,
              backgroundColor: colors.background,
              color: colors.textPrimary,
              paddingHorizontal: spacing.md - 2,
              paddingVertical: spacing.sm,
            },
          ]}
          placeholder="e.g. step-free access, wheelchair friendly stays"
          placeholderTextColor={colors.textMuted}
          value={travellers.accessibilityNeeds}
          onChangeText={(accessibilityNeeds) =>
            onChangeState((prev) => ({
              ...prev,
              travellers: { ...prev.travellers, accessibilityNeeds },
            }))
          }
        />
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  typeCard: {
    width: "48.5%",
    borderWidth: 1,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  ageChip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
  },
});
