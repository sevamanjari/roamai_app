import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  MapPin,
  Plus,
  Trash2,
  Compass,
  Sparkles,
  Repeat,
  ArrowRight,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import LocationPickerModal from "./LocationPickerModal";
import type {
  JourneyType,
  LocationStop,
  PlanningMode,
  TripPlanningState,
} from "../../types/tripPlanning";
import { useTheme } from "../../theme";

interface Step1DestinationProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step1Destination({
  state,
  onChangeState,
}: Step1DestinationProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [pickerTarget, setPickerTarget] = useState<"origin" | "destination" | null>(
    null
  );

  const setMode = (mode: PlanningMode) => {
    onChangeState((prev) => ({ ...prev, mode }));
  };

  const setJourneyType = (journeyType: JourneyType) => {
    onChangeState((prev) => ({ ...prev, journeyType }));
  };

  const handleSelectLocation = (stop: LocationStop) => {
    if (pickerTarget === "origin") {
      onChangeState((prev) => ({ ...prev, origin: stop }));
      return;
    }

    if (pickerTarget === "destination") {
      onChangeState((prev) => {
        const duplicate = prev.destinations.some(
          (d) =>
            d.name.toLowerCase() === stop.name.toLowerCase() &&
            d.stateOrRegion === stop.stateOrRegion
        );
        if (duplicate) return prev;
        return {
          ...prev,
          destinations: [...prev.destinations, stop],
        };
      });
    }
  };

  const toggleMandatory = (id: string) => {
    onChangeState((prev) => ({
      ...prev,
      destinations: prev.destinations.map((d) =>
        d.id === id ? { ...d, isMandatory: !d.isMandatory } : d
      ),
    }));
  };

  const removeDestination = (id: string) => {
    onChangeState((prev) => ({
      ...prev,
      destinations: prev.destinations.filter((d) => d.id !== id),
    }));
  };

  return (
    <View style={{ gap: spacing.md }}>
      {/* Planning Mode Selector */}
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          How would you like to plan?
        </Text>
        <View style={[styles.row, { gap: spacing.xs }]}>
          <TouchableOpacity
            onPress={() => setMode("known")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: state.mode === "known" }}
            style={[
              styles.modeCard,
              {
                minHeight: sizes.touchTargetMin + 12,
                padding: spacing.sm,
                borderRadius: radius.md,
                backgroundColor:
                  state.mode === "known" ? colors.primarySoft : colors.background,
                borderColor:
                  state.mode === "known" ? colors.primary : colors.border,
              },
            ]}
          >
            <MapPin
              size={sizes.icon.sm}
              color={state.mode === "known" ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                typography.label,
                {
                  color:
                    state.mode === "known"
                      ? colors.primary
                      : colors.textPrimary,
                  marginTop: 4,
                },
              ]}
            >
              Known Destination
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              I know where to go
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setMode("discovery")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: state.mode === "discovery" }}
            style={[
              styles.modeCard,
              {
                minHeight: sizes.touchTargetMin + 12,
                padding: spacing.sm,
                borderRadius: radius.md,
                backgroundColor:
                  state.mode === "discovery"
                    ? colors.aiSoft
                    : colors.background,
                borderColor:
                  state.mode === "discovery" ? colors.ai : colors.border,
              },
            ]}
          >
            <Sparkles
              size={sizes.icon.sm}
              color={state.mode === "discovery" ? colors.ai : colors.textMuted}
            />
            <Text
              style={[
                typography.label,
                {
                  color:
                    state.mode === "discovery" ? colors.ai : colors.textPrimary,
                  marginTop: 4,
                },
              ]}
            >
              Destination Discovery
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Let AI suggest places
            </Text>
          </TouchableOpacity>
        </View>
      </SurfaceCard>

      {/* Starting Location */}
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Starting location
        </Text>
        <TouchableOpacity
          onPress={() => setPickerTarget("origin")}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Select starting location"
          style={[
            styles.selectorField,
            {
              minHeight: sizes.inputHeight,
              paddingHorizontal: spacing.md - 2,
              borderRadius: radius.md,
              backgroundColor: colors.background,
              borderColor: state.origin ? colors.primary : colors.border,
              gap: spacing.xs,
            },
          ]}
        >
          <MapPin
            size={sizes.icon.sm}
            color={state.origin ? colors.primary : colors.textMuted}
          />
          <View style={styles.selectorTextCol}>
            <Text
              style={[
                typography.body,
                {
                  color: state.origin ? colors.textPrimary : colors.textMuted,
                },
              ]}
              numberOfLines={1}
            >
              {state.origin
                ? `${state.origin.name}${
                    state.origin.stateOrRegion
                      ? `, ${state.origin.stateOrRegion}`
                      : ""
                  }`
                : "Select your departure city"}
            </Text>
          </View>
        </TouchableOpacity>
      </SurfaceCard>

      {/* Destination Selection (hidden in discovery mode) */}
      {state.mode === "known" ? (
        <>
          <SurfaceCard>
            <View style={styles.sectionTopRow}>
              <View style={styles.selectorTextCol}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Destinations
                </Text>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                >
                  Add one or more stops and mark mandatory vs optional.
                </Text>
              </View>
            </View>

            {state.destinations.length > 0 && (
              <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
                {state.destinations.map((dest, idx) => (
                  <View
                    key={dest.id}
                    style={[
                      styles.destRow,
                      {
                        paddingLeft: spacing.sm,
                        paddingRight: spacing.xxs,
                        paddingVertical: spacing.xs,
                        borderRadius: radius.md,
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        gap: spacing.xs,
                      },
                    ]}
                  >
                    <View style={styles.destInfo}>
                      <Text
                        style={[typography.label, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {idx + 1}. {dest.name}
                      </Text>
                      <Text
                        style={[
                          typography.caption,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {dest.stateOrRegion || "Custom stop"}
                      </Text>
                    </View>

                    <TouchableOpacity
                      onPress={() => toggleMandatory(dest.id)}
                      activeOpacity={0.75}
                      style={[
                        styles.mandatoryPill,
                        {
                          minHeight: sizes.touchTargetMin,
                          paddingHorizontal: spacing.sm,
                          borderRadius: radius.pill,
                          backgroundColor: dest.isMandatory
                            ? colors.secondarySoft
                            : colors.surface,
                          borderColor: dest.isMandatory
                            ? colors.secondary
                            : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: dest.isMandatory
                              ? colors.secondaryAccessibleText
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {dest.isMandatory ? "Mandatory" : "Optional"}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => removeDestination(dest.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${dest.name}`}
                      style={{
                        width: sizes.touchTargetMin,
                        height: sizes.touchTargetMin,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Trash2 size={sizes.icon.sm} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <AppButton
              title={
                state.destinations.length === 0
                  ? "Add Destination"
                  : "Add Another Stop"
              }
              variant="secondary"
              onPress={() => setPickerTarget("destination")}
              iconLeft={
                <Plus
                  size={sizes.icon.sm}
                  color={colors.secondaryAccessibleText}
                />
              }
              style={{ marginTop: spacing.sm }}
            />
          </SurfaceCard>

          <SurfaceCard>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Journey type
            </Text>
            <View style={[styles.row, { gap: spacing.xs }]}>
              {[
                { id: "round-trip" as JourneyType, label: "Round-trip", icon: Repeat },
                { id: "one-way" as JourneyType, label: "One-way", icon: ArrowRight },
              ].map((opt) => {
                const Icon = opt.icon;
                const isSelected = state.journeyType === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setJourneyType(opt.id)}
                    activeOpacity={0.75}
                    style={[
                      styles.pillOption,
                      {
                        minHeight: sizes.touchTargetMin,
                        borderRadius: radius.md,
                        backgroundColor: isSelected
                          ? colors.primarySoft
                          : colors.background,
                        borderColor: isSelected
                          ? colors.primary
                          : colors.border,
                        gap: spacing.xs,
                      },
                    ]}
                  >
                    <Icon
                      size={sizes.icon.sm}
                      color={isSelected ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        typography.label,
                        {
                          color: isSelected
                            ? colors.primary
                            : colors.textPrimary,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </SurfaceCard>
        </>
      ) : (
        <SurfaceCard style={{ borderColor: colors.ai, backgroundColor: colors.aiSoft }}>
          <View style={[styles.discoveryRow, { gap: spacing.sm }]}>
            <Compass size={sizes.icon.md} color={colors.ai} />
            <View style={styles.selectorTextCol}>
              <Text style={[typography.label, { color: colors.ai }]}>
                AI Destination Discovery Active
              </Text>
              <Text
                style={[
                  typography.bodySm,
                  { color: colors.textPrimary, marginTop: 2 },
                ]}
              >
                Destination selection is skipped. Complete your dates, travellers, budget, and preferences so AI can recommend ideal places from your starting city.
              </Text>
            </View>
          </View>
        </SurfaceCard>
      )}

      <LocationPickerModal
        visible={pickerTarget !== null}
        title={
          pickerTarget === "origin"
            ? "Select Starting Location"
            : "Add Destination"
        }
        scope={pickerTarget === "destination" ? "destinations" : "all"}
        onClose={() => setPickerTarget(null)}
        onSelectLocation={handleSelectLocation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
  },
  modeCard: {
    flex: 1,
    borderWidth: 1,
    justifyContent: "center",
  },
  selectorField: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  selectorTextCol: {
    flex: 1,
  },
  sectionTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  destRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  destInfo: {
    flex: 1,
  },
  mandatoryPill: {
    borderWidth: 1,
    justifyContent: "center",
  },
  pillOption: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  discoveryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
});
