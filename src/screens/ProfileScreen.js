import React from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Constants from "expo-constants";
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  Compass,
  Edit3,
  Globe,
  HardDrive,
  HelpCircle,
  LogOut,
  Palette,
  Shield,
  SlidersHorizontal,
} from "lucide-react-native";
import AppButton from "../components/AppButton";
import ScreenHeader from "../components/ScreenHeader";
import SurfaceCard from "../components/SurfaceCard";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";
import { formatAccountingCurrency } from "../utils/unitFormatting";

/** @param {any} props */
export default function ProfileScreen({
  user,
  profile = null,
  travelStats = null,
  appPreferences = null,
  pendingSyncCount = 0,
  offlineSummaryLabel = "Manage downloads",
  onEditProfile,
  onOpenTravelPreferences,
  onOpenLanguageUnits,
  onOpenAppearance,
  onOpenNotificationSettings,
  onOpenWeatherAlerts,
  onOpenOfflineStorage,
  onOpenPrivacySecurity,
  onOpenHelpSupport,
  onSignOut,
}) {
  const { colors, typography, spacing, radius, sizes, appearanceMode } =
    useTheme();
  const { t } = useI18n();

  const displayName = profile?.displayName || user?.name || "Traveler";
  const displayEmail = profile?.email || user?.email || "";
  const departureCity = profile?.defaultDepartureCity || null;
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const appVersion = Constants.expoConfig?.version || "1.0.0";

  const expenseCurrencies = travelStats?.expensesByCurrency ?? [];
  const expenseDisplay =
    expenseCurrencies.length > 0
      ? expenseCurrencies
          .map(
            (e) =>
              formatAccountingCurrency(
                e.totalMinor,
                e.currency,
                appPreferences?.preferredCurrency
              ).formatted
          )
          .join(" · ")
      : t("common.unavailable");

  const appearanceLabel =
    appearanceMode === "dark"
      ? t("appSettings.themeDark")
      : appearanceMode === "system"
        ? t("appSettings.themeSystem")
        : t("appSettings.themeLight");

  const personalizationRows = [
    onOpenTravelPreferences && {
      key: "travel_prefs",
      icon: SlidersHorizontal,
      label: t("profile.rowTravelPreferences"),
      value: t("common.manage"),
      onPress: onOpenTravelPreferences,
    },
    onOpenLanguageUnits && {
      key: "lang_units",
      icon: Globe,
      label: t("profile.rowLanguageUnits"),
      value: `${(appPreferences?.language || "en").toUpperCase()} · ${
        appPreferences?.preferredCurrency || "INR"
      } · ${appPreferences?.distanceUnit || "km"}`,
      onPress: onOpenLanguageUnits,
    },
    onOpenAppearance && {
      key: "appearance",
      icon: Palette,
      label: t("profile.rowAppearance"),
      value: appearanceLabel,
      onPress: onOpenAppearance,
    },
    onOpenNotificationSettings && {
      key: "notifications",
      icon: Bell,
      label: t("profile.rowNotifications"),
      value: t("common.manage"),
      onPress: onOpenNotificationSettings,
    },
    onOpenOfflineStorage && {
      key: "offline",
      icon: HardDrive,
      label: t("profile.rowOfflineStorage"),
      value:
        pendingSyncCount > 0
          ? `${offlineSummaryLabel} (${pendingSyncCount} pending)`
          : offlineSummaryLabel,
      onPress: onOpenOfflineStorage,
    },
  ].filter(Boolean);

  const privacySupportRows = [
    onOpenPrivacySecurity && {
      key: "privacy_security",
      icon: Shield,
      label: t("profile.rowPrivacySecurity"),
      value: t("common.manage"),
      onPress: onOpenPrivacySecurity,
    },
    onOpenWeatherAlerts && {
      key: "weather_alerts",
      icon: Compass,
      label: "Weather Alert History",
      value: t("common.manage"),
      onPress: onOpenWeatherAlerts,
    },
    onOpenHelpSupport && {
      key: "help_support",
      icon: HelpCircle,
      label: t("profile.rowHelpSupport"),
      value: "",
      onPress: onOpenHelpSupport,
    },
  ].filter(Boolean);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={t("profile.title")}
        subtitle={t("profile.subtitle")}
      />

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          gap: spacing.md,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
          paddingBottom: spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Compact Account Identity Card */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.identityRow}>
            {profile?.avatarUrl ? (
              <Image
                source={{ uri: profile.avatarUrl }}
                style={[styles.avatarImg, { borderColor: colors.border }]}
              />
            ) : (
              <View
                style={[styles.avatar, { backgroundColor: colors.primary }]}
              >
                <Text style={[typography.h3, { color: colors.onPrimary }]}>
                  {initials}
                </Text>
              </View>
            )}

            <View style={{ flex: 1, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={[typography.h3, { color: colors.textPrimary }]}
              >
                {displayName}
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.bodySm, { color: colors.textSecondary }]}
              >
                {displayEmail}
              </Text>
              {departureCity && (
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {t("profile.departureLabel")}: {departureCity}
                </Text>
              )}
              <View style={styles.statusRow}>
                <CheckCircle2
                  size={13}
                  color={
                    user?.isGuest
                      ? colors.warning
                      : profile?.emailVerified
                        ? colors.success
                        : colors.secondary
                  }
                />
                <Text
                  style={[
                    typography.caption,
                    {
                      color: user?.isGuest
                        ? colors.warning
                        : profile?.emailVerified
                          ? colors.success
                          : colors.secondaryAccessibleText,
                    },
                  ]}
                >
                  {user?.isGuest
                    ? t("profile.guestAccount")
                    : profile?.emailVerified
                      ? t("profile.verifiedAccount")
                      : "Authenticated Session"}
                </Text>
              </View>
            </View>

            {onEditProfile && (
              <TouchableOpacity
                onPress={onEditProfile}
                accessibilityRole="button"
                accessibilityLabel={t("profile.editProfile")}
                style={[
                  styles.editBtn,
                  {
                    backgroundColor: colors.primarySoft,
                    borderRadius: radius.pill,
                    minHeight: 36,
                  },
                ]}
              >
                <Edit3 size={14} color={colors.primary} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.primary, fontWeight: "700" },
                  ]}
                >
                  {t("common.edit")}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </SurfaceCard>

        {/* Compact Travel Statistics Card */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("profile.travelStatsTitle")}
          </Text>
          <View style={styles.statsGrid}>
            <StatMiniTile
              label={t("profile.statsCompletedTrips")}
              value={String(travelStats?.completedCount ?? 0)}
            />
            <StatMiniTile
              label={t("profile.statsVisitedPlaces")}
              value={String(travelStats?.visitedDestinationsCount ?? 0)}
            />
            <StatMiniTile
              label={t("profile.statsTravelDays")}
              value={String(travelStats?.recordedTravelDays ?? 0)}
            />
            <StatMiniTile
              label={t("profile.statsCompletedActivities")}
              value={String(travelStats?.completedActivitiesCount ?? 0)}
            />
            <StatMiniTile
              label={t("profile.statsRecordedExpenses")}
              value={expenseDisplay}
              sublabel={
                travelStats?.hasMixedCurrencies
                  ? t("profile.statsMixedCurrencyNote")
                  : undefined
              }
            />
            <StatMiniTile
              label={t("profile.statsActualDistance")}
              value={
                travelStats?.actualRecordedDistanceKm !== null &&
                travelStats?.actualRecordedDistanceKm !== undefined
                  ? `${travelStats.actualRecordedDistanceKm} km`
                  : t("common.unavailable")
              }
              sublabel={t("profile.statsDistanceUnavailableNote")}
            />
          </View>
        </SurfaceCard>

        {/* Personalization & App Settings */}
        <SurfaceCard style={{ paddingVertical: spacing.xs }}>
          <Text
            style={[
              typography.caption,
              {
                color: colors.textMuted,
                marginTop: spacing.xs,
                marginBottom: 4,
                fontWeight: "700",
              },
            ]}
          >
            {t("profile.sectionPersonalization").toUpperCase()}
          </Text>
          {personalizationRows.map((row, idx) => (
            <SettingsRow
              key={row.key}
              icon={row.icon}
              label={row.label}
              value={row.value}
              onPress={row.onPress}
              isLast={idx === personalizationRows.length - 1}
            />
          ))}
        </SurfaceCard>

        {/* Privacy, Security & Support */}
        <SurfaceCard style={{ paddingVertical: spacing.xs }}>
          <Text
            style={[
              typography.caption,
              {
                color: colors.textMuted,
                marginTop: spacing.xs,
                marginBottom: 4,
                fontWeight: "700",
              },
            ]}
          >
            {t("profile.sectionPrivacySupport").toUpperCase()}
          </Text>
          {privacySupportRows.map((row, idx) => (
            <SettingsRow
              key={row.key}
              icon={row.icon}
              label={row.label}
              value={row.value}
              onPress={row.onPress}
              isLast={idx === privacySupportRows.length - 1}
            />
          ))}
        </SurfaceCard>

        <AppButton
          title={t("profile.signOut")}
          variant="danger"
          onPress={onSignOut}
          iconLeft={<LogOut size={sizes.icon.sm} color={colors.error} />}
        />

        <Text
          style={[
            typography.caption,
            { color: colors.textMuted, textAlign: "center" },
          ]}
        >
          {t("profile.appVersionLabel", { version: appVersion })}
        </Text>
      </ScrollView>
    </View>
  );
}

function StatMiniTile({ label, value, sublabel = undefined }) {
  const { colors, typography, radius } = useTheme();
  return (
    <View
      style={[
        styles.statTile,
        { backgroundColor: colors.surfaceMuted, borderRadius: radius.md },
      ]}
    >
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text
        numberOfLines={2}
        style={[typography.label, { color: colors.textPrimary }]}
      >
        {value}
      </Text>
      {sublabel ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {sublabel}
        </Text>
      ) : null}
    </View>
  );
}

function SettingsRow({ icon: Icon, label, value, onPress, isLast }) {
  const { colors, typography, sizes, spacing } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.settingRow,
        { minHeight: sizes.touchTargetMin },
        !isLast && {
          borderBottomWidth: 1,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <View style={[styles.settingLeft, { gap: spacing.sm - 2 }]}>
        <Icon size={sizes.icon.md - 2} color={colors.primary} />
        <Text
          style={[
            typography.label,
            styles.settingLabel,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
      <View style={styles.settingRight}>
        {value ? (
          <Text
            numberOfLines={1}
            style={[typography.caption, { color: colors.textSecondary, maxWidth: 140 }]}
          >
            {value}
          </Text>
        ) : null}
        <ChevronRight size={sizes.icon.sm} color={colors.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statTile: {
    width: "48%",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  settingLabel: { flex: 1 },
  settingRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});
