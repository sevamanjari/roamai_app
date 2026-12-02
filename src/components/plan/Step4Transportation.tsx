import React from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import {
  Car,
  Bike,
  Train,
  Plane,
  Bus,
  Shuffle,
  Zap,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type {
  ChargingPreference,
  FuelType,
  LocalTransportPreference,
  TransitClass,
  TransportMode,
  TripPlanningState,
  VehicleType,
} from "../../types/tripPlanning";
import { useTheme } from "../../theme";

const TRANSPORT_MODES: { id: TransportMode; label: string; icon: typeof Car }[] = [
  { id: "car", label: "Car", icon: Car },
  { id: "bike", label: "Bike", icon: Bike },
  { id: "train", label: "Train", icon: Train },
  { id: "flight", label: "Flight", icon: Plane },
  { id: "bus", label: "Bus", icon: Bus },
  { id: "mixed", label: "Mixed", icon: Shuffle },
];

const CAR_TYPES: { id: VehicleType; label: string }[] = [
  { id: "hatchback", label: "Hatchback" },
  { id: "sedan", label: "Sedan" },
  { id: "suv", label: "SUV" },
  { id: "mpv", label: "MPV" },
];

const BIKE_TYPES: { id: VehicleType; label: string }[] = [
  { id: "cruiser", label: "Cruiser" },
  { id: "adventure-bike", label: "Adventure" },
  { id: "scooter", label: "Scooter" },
];

const CAR_FUELS: { id: FuelType; label: string }[] = [
  { id: "petrol", label: "Petrol" },
  { id: "diesel", label: "Diesel" },
  { id: "cng", label: "CNG" },
  { id: "hybrid", label: "Hybrid" },
  { id: "electric", label: "Electric (EV)" },
];

const BIKE_FUELS: { id: FuelType; label: string }[] = [
  { id: "petrol", label: "Petrol" },
  { id: "electric", label: "Electric (EV)" },
];

const CHARGING_PREFS: { id: ChargingPreference; label: string }[] = [
  { id: "fast-dc", label: "Fast DC Stops" },
  { id: "overnight-hotel", label: "Overnight Hotel" },
  { id: "any", label: "Any Available" },
];

const FLIGHT_CLASSES: { id: TransitClass; label: string }[] = [
  { id: "economy", label: "Economy" },
  { id: "premium-economy", label: "Premium Economy" },
  { id: "business", label: "Business" },
];

const TRAIN_CLASSES: { id: TransitClass; label: string }[] = [
  { id: "sleeper", label: "Sleeper" },
  { id: "3ac", label: "3AC" },
  { id: "2ac", label: "2AC" },
  { id: "1ac", label: "1AC" },
  { id: "chair-car", label: "Chair Car" },
];

const LOCAL_OPTIONS: { id: LocalTransportPreference; label: string }[] = [
  { id: "cab-auto", label: "Cabs & Autos" },
  { id: "public", label: "Public Transit" },
  { id: "rental-two-wheeler", label: "Rental Two-Wheeler" },
  { id: "private-car", label: "Private Car" },
  { id: "walking-mix", label: "Walking + Local Mix" },
];

interface Step4TransportationProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step4Transportation({
  state,
  onChangeState,
}: Step4TransportationProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { transport } = state;
  const isPrivateVehicle = transport.mode === "car" || transport.mode === "bike";
  const isElectric = transport.vehicleDetails.fuelType === "electric";
  const isFlightOrTrain =
    transport.mode === "flight" || transport.mode === "train";

  const selectTransportMode = (mode: TransportMode) => {
    onChangeState((prev) => ({
      ...prev,
      transport: {
        ...prev.transport,
        mode,
        vehicleDetails: {},
        transitDetails: {},
      },
    }));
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
          Primary travel mode
        </Text>
        <View style={[styles.grid, { gap: spacing.xs }]}>
          {TRANSPORT_MODES.map((item) => {
            const Icon = item.icon;
            const isSelected = transport.mode === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                onPress={() => selectTransportMode(item.id)}
                activeOpacity={0.75}
                style={[
                  styles.modeTile,
                  {
                    minHeight: sizes.touchTargetMin + 14,
                    padding: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: isSelected
                      ? colors.primarySoft
                      : colors.background,
                    borderColor: isSelected ? colors.primary : colors.border,
                    gap: 4,
                  },
                ]}
              >
                <Icon
                  size={sizes.icon.md - 2}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    typography.caption,
                    {
                      color: isSelected ? colors.primary : colors.textPrimary,
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>

      {/* Conditional Vehicle Fields */}
      {isPrivateVehicle && (
        <SurfaceCard style={{ gap: spacing.md }}>
          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              {transport.mode === "car" ? "Car type (optional)" : "Bike type (optional)"}
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs }]}>
              {(transport.mode === "car" ? CAR_TYPES : BIKE_TYPES).map((vt) => {
                const isSelected = transport.vehicleDetails.vehicleType === vt.id;
                return (
                  <TouchableOpacity
                    key={vt.id}
                    onPress={() =>
                      onChangeState((prev) => ({
                        ...prev,
                        transport: {
                          ...prev.transport,
                          vehicleDetails: {
                            ...prev.transport.vehicleDetails,
                            vehicleType: isSelected ? undefined : vt.id,
                          },
                        },
                      }))
                    }
                    activeOpacity={0.75}
                    style={[
                      styles.chip,
                      {
                        minHeight: sizes.touchTargetMin,
                        paddingHorizontal: spacing.md,
                        borderRadius: radius.pill,
                        backgroundColor: isSelected
                          ? colors.primarySoft
                          : colors.background,
                        borderColor: isSelected
                          ? colors.primary
                          : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: isSelected
                            ? colors.primary
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {vt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Fuel / powertrain (optional)
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs }]}>
              {(transport.mode === "car" ? CAR_FUELS : BIKE_FUELS).map((ft) => {
                const isSelected = transport.vehicleDetails.fuelType === ft.id;
                return (
                  <TouchableOpacity
                    key={ft.id}
                    onPress={() =>
                      onChangeState((prev) => ({
                        ...prev,
                        transport: {
                          ...prev.transport,
                          vehicleDetails: {
                            ...prev.transport.vehicleDetails,
                            fuelType: isSelected ? undefined : ft.id,
                          },
                        },
                      }))
                    }
                    activeOpacity={0.75}
                    style={[
                      styles.chip,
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
                        typography.caption,
                        {
                          color: isSelected
                            ? colors.secondaryAccessibleText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {ft.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {isElectric ? (
            <View style={{ gap: spacing.sm }}>
              <View style={[styles.evRow, { gap: spacing.xs }]}>
                <Zap size={sizes.icon.sm} color={colors.secondary} />
                <Text
                  style={[
                    typography.label,
                    { color: colors.secondaryAccessibleText },
                  ]}
                >
                  Electric vehicle range & charging
                </Text>
              </View>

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
                placeholder="Real-world range per charge (km), e.g. 320"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={transport.vehicleDetails.evRangeKm || ""}
                onChangeText={(evRangeKm) =>
                  onChangeState((prev) => ({
                    ...prev,
                    transport: {
                      ...prev.transport,
                      vehicleDetails: {
                        ...prev.transport.vehicleDetails,
                        evRangeKm,
                      },
                    },
                  }))
                }
              />

              <View style={[styles.wrapRow, { gap: spacing.xs }]}>
                {CHARGING_PREFS.map((pref) => {
                  const isSelected =
                    transport.vehicleDetails.chargingPreference === pref.id;
                  return (
                    <TouchableOpacity
                      key={pref.id}
                      onPress={() =>
                        onChangeState((prev) => ({
                          ...prev,
                          transport: {
                            ...prev.transport,
                            vehicleDetails: {
                              ...prev.transport.vehicleDetails,
                              chargingPreference: isSelected
                                ? undefined
                                : pref.id,
                            },
                          },
                        }))
                      }
                      activeOpacity={0.75}
                      style={[
                        styles.chip,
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
                        {pref.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : (
            <View>
              <Text
                style={[
                  typography.label,
                  { color: colors.textPrimary, marginBottom: spacing.xs },
                ]}
              >
                Approximate mileage (optional)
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
                placeholder={
                  transport.mode === "car"
                    ? "e.g. 16 (km per litre)"
                    : "e.g. 38 (km per litre)"
                }
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={transport.vehicleDetails.mileageKmPerUnit || ""}
                onChangeText={(mileageKmPerUnit) =>
                  onChangeState((prev) => ({
                    ...prev,
                    transport: {
                      ...prev.transport,
                      vehicleDetails: {
                        ...prev.transport.vehicleDetails,
                        mileageKmPerUnit,
                      },
                    },
                  }))
                }
              />
            </View>
          )}

          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Max driving hours per day (optional)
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
              placeholder="e.g. 6 (1 to 16 hours)"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              value={transport.vehicleDetails.maxDrivingHoursPerDay || ""}
              onChangeText={(maxDrivingHoursPerDay) =>
                onChangeState((prev) => ({
                  ...prev,
                  transport: {
                    ...prev.transport,
                    vehicleDetails: {
                      ...prev.transport.vehicleDetails,
                      maxDrivingHoursPerDay,
                    },
                  },
                }))
              }
            />
          </View>
        </SurfaceCard>
      )}

      {/* Conditional Flight / Train Fields */}
      {isFlightOrTrain && (
        <SurfaceCard style={{ gap: spacing.md }}>
          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Preferred class (optional)
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs }]}>
              {(transport.mode === "flight" ? FLIGHT_CLASSES : TRAIN_CLASSES).map(
                (cls) => {
                  const isSelected =
                    transport.transitDetails.preferredClass === cls.id;
                  return (
                    <TouchableOpacity
                      key={cls.id}
                      onPress={() =>
                        onChangeState((prev) => ({
                          ...prev,
                          transport: {
                            ...prev.transport,
                            transitDetails: {
                              ...prev.transport.transitDetails,
                              preferredClass: isSelected ? undefined : cls.id,
                            },
                          },
                        }))
                      }
                      activeOpacity={0.75}
                      style={[
                        styles.chip,
                        {
                          minHeight: sizes.touchTargetMin,
                          paddingHorizontal: spacing.md,
                          borderRadius: radius.pill,
                          backgroundColor: isSelected
                            ? colors.primarySoft
                            : colors.background,
                          borderColor: isSelected
                            ? colors.primary
                            : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: isSelected
                              ? colors.primary
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {cls.label}
                      </Text>
                    </TouchableOpacity>
                  );
                }
              )}
            </View>
          </View>

          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Journey preference (optional)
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
              placeholder={
                transport.mode === "flight"
                  ? "e.g. Direct morning flights, window seat"
                  : "e.g. Overnight train, Vande Bharat preferred"
              }
              placeholderTextColor={colors.textMuted}
              value={transport.transitDetails.journeyPreference || ""}
              onChangeText={(journeyPreference) =>
                onChangeState((prev) => ({
                  ...prev,
                  transport: {
                    ...prev.transport,
                    transitDetails: {
                      ...prev.transport.transitDetails,
                      journeyPreference,
                    },
                  },
                }))
              }
            />
          </View>
        </SurfaceCard>
      )}

      {/* Local Transport Preferences */}
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Local transportation at destination
        </Text>
        <View style={[styles.wrapRow, { gap: spacing.xs }]}>
          {LOCAL_OPTIONS.map((opt) => {
            const isSelected = transport.localTransport === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() =>
                  onChangeState((prev) => ({
                    ...prev,
                    transport: { ...prev.transport, localTransport: opt.id },
                  }))
                }
                activeOpacity={0.75}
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
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  modeTile: {
    width: "31.5%",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  evRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    borderWidth: 1,
  },
});
