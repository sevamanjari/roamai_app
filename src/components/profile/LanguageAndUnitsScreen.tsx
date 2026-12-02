import React, { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, Info } from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import { SUPPORTED_LANGUAGES, useI18n } from "../../i18n";
import { AccountService } from "../../services/accountService";
import { useTheme } from "../../theme";
import type {
  AppearanceMode,
  ApplicationPreferencesDTO,
  CurrencyCode,
  DateFormatOption,
  DistanceUnit,
  FuelEfficiencyUnit,
  SupportedLanguage,
  TemperatureUnit,
  TimeFormatOption,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import {
  formatCalendarDatePreference,
  formatClockPreference,
  formatDistanceUnit,
  formatFuelEfficiencyUnit,
  formatTemperatureUnit,
} from "../../utils/unitFormatting";

interface LanguageAndUnitsScreenProps {
  user: AuthUser;
  initialPrefs: ApplicationPreferencesDTO;
  onBack: () => void;
  onUpdated: (next: ApplicationPreferencesDTO) => void;
}

export default function LanguageAndUnitsScreen({
  user,
  initialPrefs,
  onBack,
  onUpdated,
}: LanguageAndUnitsScreenProps) {
  const { colors, typography, spacing, radius, sizes, setAppearanceMode } =
    useTheme();
  const { t, setLanguage } = useI18n();

  const [language, setLocalLanguage] = useState<SupportedLanguage>(
    initialPrefs.language
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    initialPrefs.preferredCurrency
  );
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(
    initialPrefs.distanceUnit
  );
  const [tempUnit, setTempUnit] = useState<TemperatureUnit>(
    initialPrefs.temperatureUnit
  );
  const [timeFormat, setTimeFormat] = useState<TimeFormatOption>(
    initialPrefs.timeFormat
  );
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(
    initialPrefs.dateFormat
  );
  const [fuelUnit, setFuelUnit] = useState<FuelEfficiencyUnit>(
    initialPrefs.fuelEfficiencyUnit
  );
  const [appearance, setAppearance] = useState<AppearanceMode>(
    initialPrefs.appearanceMode
  );
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await AccountService.updateApplicationPreferences(
        {
          language,
          preferredCurrency: currency,
          distanceUnit,
          temperatureUnit: tempUnit,
          timeFormat,
          dateFormat,
          fuelEfficiencyUnit: fuelUnit,
          appearanceMode: appearance,
        },
        user
      );
      setLanguage(updated.language);
      setAppearanceMode(updated.appearanceMode);
      onUpdated(updated);
      setStatusMsg("Settings saved.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to save settings."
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
          {t("appSettings.title")}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          gap: spacing.md,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
        }}
      >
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
        {statusMsg && (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.successSoft, borderRadius: radius.md },
            ]}
          >
            <Text style={[typography.bodySm, { color: colors.success }]}>
              {statusMsg}
            </Text>
          </View>
        )}

        {/* Language Selection (only complete & verified languages) */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.languageLabel")}
          </Text>
          <View style={styles.chipRow}>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <OptionPill
                key={lang.code}
                label={`${lang.nativeLabel} (${lang.englishLabel})`}
                selected={language === lang.code}
                onPress={() => {
                  setLocalLanguage(lang.code);
                  setLanguage(lang.code);
                }}
              />
            ))}
          </View>
        </SurfaceCard>

        {/* Preferred Currency (no retroactive conversion) */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.currencyLabel")}
          </Text>
          <View style={styles.chipRow}>
            {(["INR", "USD", "EUR", "GBP", "AED"] as CurrencyCode[]).map(
              (code) => (
                <OptionPill
                  key={code}
                  label={code}
                  selected={currency === code}
                  onPress={() => setCurrency(code)}
                />
              )
            )}
          </View>
          <View
            style={[
              styles.noteRow,
              { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm },
            ]}
          >
            <Info size={14} color={colors.textSecondary} />
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, flex: 1 },
              ]}
            >
              {t("appSettings.currencyDisclaimer")}
            </Text>
          </View>
        </SurfaceCard>

        {/* Units & Date/Time Formats */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.distanceUnitLabel")}
          </Text>
          <View style={styles.chipRow}>
            <OptionPill
              label="Kilometres (km)"
              selected={distanceUnit === "km"}
              onPress={() => setDistanceUnit("km")}
            />
            <OptionPill
              label="Miles (mi)"
              selected={distanceUnit === "mi"}
              onPress={() => setDistanceUnit("mi")}
            />
          </View>

          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.temperatureUnitLabel")}
          </Text>
          <View style={styles.chipRow}>
            <OptionPill
              label="Celsius (°C)"
              selected={tempUnit === "C"}
              onPress={() => setTempUnit("C")}
            />
            <OptionPill
              label="Fahrenheit (°F)"
              selected={tempUnit === "F"}
              onPress={() => setTempUnit("F")}
            />
          </View>

          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.timeFormatLabel")}
          </Text>
          <View style={styles.chipRow}>
            <OptionPill
              label="24-hour (14:30)"
              selected={timeFormat === "24h"}
              onPress={() => setTimeFormat("24h")}
            />
            <OptionPill
              label="12-hour (2:30 PM)"
              selected={timeFormat === "12h"}
              onPress={() => setTimeFormat("12h")}
            />
          </View>

          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.dateFormatLabel")}
          </Text>
          <View style={styles.chipRow}>
            {(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as DateFormatOption[]).map(
              (fmt) => (
                <OptionPill
                  key={fmt}
                  label={fmt}
                  selected={dateFormat === fmt}
                  onPress={() => setDateFormat(fmt)}
                />
              )
            )}
          </View>

          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.fuelUnitLabel")}
          </Text>
          <View style={styles.chipRow}>
            {(["km/L", "L/100km", "mpg"] as FuelEfficiencyUnit[]).map((fu) => (
              <OptionPill
                key={fu}
                label={fu}
                selected={fuelUnit === fu}
                onPress={() => setFuelUnit(fu)}
              />
            ))}
          </View>

          <View
            style={[
              styles.noteRow,
              { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm },
            ]}
          >
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Preview: {formatDistanceUnit(100, distanceUnit)} ·{" "}
              {formatTemperatureUnit(24, tempUnit)} ·{" "}
              {formatClockPreference("17:45", timeFormat)} ·{" "}
              {formatCalendarDatePreference("2026-12-20", dateFormat, language)} ·{" "}
              {formatFuelEfficiencyUnit(16, fuelUnit)}
            </Text>
          </View>
        </SurfaceCard>

        {/* Appearance / Theme Mode */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("appSettings.appearanceTitle")}
          </Text>
          <View style={styles.chipRow}>
            {(
              [
                { id: "light", label: t("appSettings.themeLight") },
                { id: "dark", label: t("appSettings.themeDark") },
                { id: "system", label: t("appSettings.themeSystem") },
              ] as const
            ).map((opt) => (
              <OptionPill
                key={opt.id}
                label={opt.label}
                selected={appearance === opt.id}
                onPress={() => {
                  setAppearance(opt.id);
                  setAppearanceMode(opt.id);
                }}
              />
            ))}
          </View>
        </SurfaceCard>

        <AppButton
          title={isSaving ? t("common.saving") : t("common.save")}
          onPress={handleSave}
          disabled={isSaving}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function OptionPill({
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
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.pill,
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
  banner: { padding: 12 },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  noteRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    padding: 10,
  },
});

