import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, RotateCcw, Sparkles } from "lucide-react-native";
import AppButton from "../AppButton";
import ConfirmDialog from "../plan/ConfirmDialog";
import SurfaceCard from "../SurfaceCard";
import { CURATED_DESTINATIONS } from "../../data/destinations";
import { useI18n } from "../../i18n";
import { AccountService } from "../../services/accountService";
import { useTheme } from "../../theme";
import type {
  CurrencyCode,
  UserTravelPreferencesDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";

const INTEREST_OPTIONS = [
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

const TRANSPORT_OPTIONS = [
  { id: "train", label: "Train" },
  { id: "flight", label: "Flight" },
  { id: "car", label: "Car" },
  { id: "bike", label: "Bike" },
  { id: "bus", label: "Bus" },
  { id: "mixed", label: "Mixed" },
] as const;

const PACE_OPTIONS = [
  { id: "relaxed", label: "Relaxed" },
  { id: "balanced", label: "Balanced" },
  { id: "explore-maximum", label: "Explore Max" },
] as const;

const ACCOMMODATION_OPTIONS = [
  { id: "budget", label: "Budget" },
  { id: "comfort", label: "Comfort" },
  { id: "premium", label: "Premium" },
  { id: "luxury", label: "Luxury" },
  { id: "not-required", label: "No Stay Needed" },
] as const;

const STYLE_OPTIONS = [
  { id: "solo", label: "Solo" },
  { id: "couple", label: "Couple" },
  { id: "friends", label: "Friends" },
  { id: "family", label: "Family" },
] as const;

const WALKING_OPTIONS = [
  { id: "walking-mix", label: "Walking Mix" },
  { id: "public", label: "Public Transit" },
  { id: "cab-auto", label: "Cab / Auto" },
  { id: "private-car", label: "Private Car" },
  { id: "rental-two-wheeler", label: "Two-Wheeler" },
] as const;

interface TravelPreferencesScreenProps {
  user: AuthUser;
  initialPrefs: UserTravelPreferencesDTO;
  aiPersonalizationEnabled: boolean;
  preferredCurrency: CurrencyCode;
  onBack: () => void;
  onSaved: (updated: UserTravelPreferencesDTO) => void;
}

export default function TravelPreferencesScreen({
  user,
  initialPrefs,
  aiPersonalizationEnabled,
  preferredCurrency,
  onBack,
  onSaved,
}: TravelPreferencesScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { t } = useI18n();

  const [departureCity, setDepartureCity] = useState(
    initialPrefs.defaultDepartureLocation?.name ?? ""
  );
  const [travelStyle, setTravelStyle] = useState(
    initialPrefs.preferredTravelStyle
  );
  const [transportMode, setTransportMode] = useState(
    initialPrefs.preferredTransportMode
  );
  const [vehicleType, setVehicleType] = useState(initialPrefs.vehicleType);
  const [fuelType, setFuelType] = useState(initialPrefs.fuelType);
  const [efficiency, setEfficiency] = useState(
    initialPrefs.vehicleEfficiencyKmPerUnit ?? ""
  );
  const [maxHours, setMaxHours] = useState(
    initialPrefs.maxDailyDrivingHours !== null
      ? String(initialPrefs.maxDailyDrivingHours)
      : ""
  );
  const [accommodation, setAccommodation] = useState(
    initialPrefs.accommodationCategory
  );
  const [dailyBudgetMajor, setDailyBudgetMajor] = useState(
    initialPrefs.preferredDailyBudgetPerPersonMinor !== null
      ? String(Math.round(initialPrefs.preferredDailyBudgetPerPersonMinor / 100))
      : ""
  );
  const [interests, setInterests] = useState<string[]>(
    initialPrefs.travelInterests ?? []
  );
  const [pace, setPace] = useState(initialPrefs.travelPace);
  const [walkingPref, setWalkingPref] = useState(
    initialPrefs.walkingPreference
  );
  const [dietary, setDietary] = useState(initialPrefs.dietaryPreferences);
  const [accessibility, setAccessibility] = useState(
    initialPrefs.accessibilityRequirements
  );
  const [instructions, setInstructions] = useState(
    initialPrefs.additionalTravelInstructions
  );

  const [isSaving, setIsSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSavedMsg(null);

    const parsedHours = maxHours.trim() ? Number(maxHours.trim()) : null;
    if (
      parsedHours !== null &&
      (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 16)
    ) {
      setErrorMsg("Max daily driving hours must be between 1 and 16.");
      return;
    }

    const parsedBudget = dailyBudgetMajor.trim()
      ? Number(dailyBudgetMajor.trim())
      : null;
    if (
      parsedBudget !== null &&
      (!Number.isFinite(parsedBudget) || parsedBudget < 0)
    ) {
      setErrorMsg("Daily budget must be a valid non-negative number.");
      return;
    }

    const trimmedDep = departureCity.trim();
    const matchedCurated = CURATED_DESTINATIONS.find(
      (d) => d.name.toLowerCase() === trimmedDep.toLowerCase()
    );

    setIsSaving(true);
    try {
      const updated = await AccountService.updateTravelPreferences(
        {
          defaultDepartureLocation: trimmedDep
            ? matchedCurated
              ? {
                  id: `pref-dep-${matchedCurated.id}`,
                  name: matchedCurated.name,
                  stateOrRegion: matchedCurated.stateOrRegion,
                  country: matchedCurated.country,
                  destinationId: matchedCurated.id,
                  coordinates: matchedCurated.coordinates,
                  source: "curated",
                  isMandatory: true,
                }
              : {
                  id: "pref-dep-manual",
                  name: trimmedDep,
                  country: "India",
                  source: "manual",
                  isMandatory: true,
                }
            : null,
          preferredTravelStyle: travelStyle,
          preferredTransportMode: transportMode,
          vehicleType:
            transportMode === "car" || transportMode === "bike"
              ? vehicleType
              : null,
          fuelType:
            transportMode === "car" || transportMode === "bike"
              ? fuelType
              : null,
          vehicleEfficiencyKmPerUnit: efficiency.trim() || null,
          maxDailyDrivingHours: parsedHours,
          accommodationCategory: accommodation,
          preferredDailyBudgetPerPersonMinor:
            parsedBudget !== null ? Math.round(parsedBudget * 100) : null,
          preferredBudgetCurrency: preferredCurrency,
          travelInterests: interests,
          travelPace: pace,
          walkingPreference: walkingPref,
          dietaryPreferences: dietary.trim(),
          accessibilityRequirements: accessibility.trim(),
          additionalTravelInstructions: instructions.trim(),
        },
        user
      );
      onSaved(updated);
      setSavedMsg("Travel preferences saved.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to save travel preferences."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    setConfirmReset(false);
    setIsSaving(true);
    try {
      const reset = await AccountService.resetTravelPreferences(user);
      setDepartureCity("");
      setTravelStyle(null);
      setTransportMode(null);
      setVehicleType(null);
      setFuelType(null);
      setEfficiency("");
      setMaxHours("");
      setAccommodation(null);
      setDailyBudgetMajor("");
      setInterests([]);
      setPace(null);
      setWalkingPref(null);
      setDietary("");
      setAccessibility("");
      setInstructions("");
      onSaved(reset);
      setSavedMsg("Travel preferences reset to defaults.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to reset preferences."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            minHeight: sizes.headerMinHeight,
            paddingHorizontal: spacing.sm,
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          style={[
            styles.iconBtn,
            { minWidth: sizes.touchTargetMin, minHeight: sizes.touchTargetMin },
          ]}
        >
          <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text
          numberOfLines={1}
          style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}
        >
          {t("travelPrefs.title")}
        </Text>
        <TouchableOpacity
          onPress={() => setConfirmReset(true)}
          accessibilityRole="button"
          accessibilityLabel={t("travelPrefs.resetDefaults")}
          style={styles.resetBtn}
        >
          <RotateCcw size={15} color={colors.textSecondary} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {t("common.reset")}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            gap: spacing.md,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {!aiPersonalizationEnabled && (
            <View
              style={[
                styles.banner,
                { backgroundColor: colors.aiSoft, borderRadius: radius.md },
              ]}
            >
              <Sparkles size={16} color={colors.ai} />
              <Text style={[typography.bodySm, { color: colors.ai, flex: 1 }]}>
                {t("travelPrefs.aiPersonalizationOffNote")}
              </Text>
            </View>
          )}

          {errorMsg && (
            <View
              style={[
                styles.banner,
                { backgroundColor: colors.errorSoft, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.bodySm, { color: colors.error }]}>
                {errorMsg}
              </Text>
            </View>
          )}

          {savedMsg && (
            <View
              style={[
                styles.banner,
                { backgroundColor: colors.successSoft, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.bodySm, { color: colors.success }]}>
                {savedMsg}
              </Text>
            </View>
          )}

          <SurfaceCard style={{ gap: spacing.xs + 2 }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("travelPrefs.departureSection")}
            </Text>
            <TextInput
              value={departureCity}
              onChangeText={setDepartureCity}
              placeholder="e.g. New Delhi, Mumbai, Bengaluru"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
          </SurfaceCard>

          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("travelPrefs.styleAndTransportSection")}
            </Text>
            <View style={styles.chipWrap}>
              {STYLE_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.id}
                  label={opt.label}
                  selected={travelStyle === opt.id}
                  onPress={() =>
                    setTravelStyle(travelStyle === opt.id ? null : opt.id)
                  }
                />
              ))}
            </View>

            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Preferred Transport Mode
            </Text>
            <View style={styles.chipWrap}>
              {TRANSPORT_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.id}
                  label={opt.label}
                  selected={transportMode === opt.id}
                  onPress={() =>
                    setTransportMode(transportMode === opt.id ? null : opt.id)
                  }
                />
              ))}
            </View>
          </SurfaceCard>

          {(transportMode === "car" || transportMode === "bike") && (
            <SurfaceCard style={{ gap: spacing.sm }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {t("travelPrefs.vehicleSection")}
              </Text>
              <View style={styles.chipWrap}>
                {(transportMode === "car"
                  ? (["hatchback", "sedan", "suv", "mpv"] as const)
                  : (["cruiser", "adventure-bike", "scooter"] as const)
                ).map((vt) => (
                  <SelectChip
                    key={vt}
                    label={vt.toUpperCase()}
                    selected={vehicleType === vt}
                    onPress={() =>
                      setVehicleType(vehicleType === vt ? null : vt)
                    }
                  />
                ))}
              </View>
              <View style={styles.chipWrap}>
                {(["petrol", "diesel", "cng", "electric", "hybrid"] as const).map(
                  (ft) => (
                    <SelectChip
                      key={ft}
                      label={ft.toUpperCase()}
                      selected={fuelType === ft}
                      onPress={() => setFuelType(fuelType === ft ? null : ft)}
                    />
                  )
                )}
              </View>
              <View style={styles.twoColRow}>
                <TextInput
                  value={efficiency}
                  onChangeText={setEfficiency}
                  keyboardType="numeric"
                  placeholder="Mileage (km/L)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                />
                <TextInput
                  value={maxHours}
                  onChangeText={setMaxHours}
                  keyboardType="numeric"
                  placeholder="Max drive hrs/day"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                />
              </View>
            </SurfaceCard>
          )}

          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("travelPrefs.budgetAndStaySection")}
            </Text>
            <View style={styles.chipWrap}>
              {ACCOMMODATION_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.id}
                  label={opt.label}
                  selected={accommodation === opt.id}
                  onPress={() =>
                    setAccommodation(accommodation === opt.id ? null : opt.id)
                  }
                />
              ))}
            </View>
            <TextInput
              value={dailyBudgetMajor}
              onChangeText={setDailyBudgetMajor}
              keyboardType="numeric"
              placeholder={`Daily budget / person (${preferredCurrency})`}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
          </SurfaceCard>

          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("travelPrefs.interestsAndPaceSection")}
            </Text>
            <View style={styles.chipWrap}>
              {INTEREST_OPTIONS.map((interest) => (
                <SelectChip
                  key={interest}
                  label={interest}
                  selected={interests.includes(interest)}
                  onPress={() => toggleInterest(interest)}
                />
              ))}
            </View>

            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Travel Pace
            </Text>
            <View style={styles.chipWrap}>
              {PACE_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.id}
                  label={opt.label}
                  selected={pace === opt.id}
                  onPress={() => setPace(pace === opt.id ? null : opt.id)}
                />
              ))}
            </View>

            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Local Mobility & Walking Preference
            </Text>
            <View style={styles.chipWrap}>
              {WALKING_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.id}
                  label={opt.label}
                  selected={walkingPref === opt.id}
                  onPress={() =>
                    setWalkingPref(walkingPref === opt.id ? null : opt.id)
                  }
                />
              ))}
            </View>
          </SurfaceCard>

          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("travelPrefs.notesAndAccessSection")}
            </Text>
            <TextInput
              value={dietary}
              onChangeText={setDietary}
              placeholder="Dietary preferences (e.g. Vegetarian, Vegan, Jain)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
            <TextInput
              value={accessibility}
              onChangeText={setAccessibility}
              placeholder="Accessibility requirements (optional)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
            <TextInput
              value={instructions}
              onChangeText={setInstructions}
              multiline
              placeholder="Permanent instructions for new trips (optional)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  minHeight: 74,
                  textAlignVertical: "top",
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
          </SurfaceCard>

          <AppButton
            title={isSaving ? t("common.saving") : t("common.save")}
            onPress={handleSave}
            disabled={isSaving}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmReset}
        title="Reset Travel Preferences?"
        message="This resets all saved default planning preferences back to application defaults without altering existing trips or drafts."
        confirmLabel={t("common.reset")}
        confirmVariant="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleConfirmReset}
      />
    </SafeAreaView>
  );
}

function SelectChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, typography, radius } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.secondarySoft : colors.surfaceMuted,
          borderColor: selected ? colors.secondary : colors.border,
          borderRadius: radius.pill,
        },
      ]}
    >
      <Text
        style={[
          typography.caption,
          {
            color: selected
              ? colors.secondaryAccessibleText
              : colors.textSecondary,
            fontWeight: selected ? "700" : "500",
          },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    gap: 8,
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  twoColRow: {
    flexDirection: "row",
    gap: 8,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});

