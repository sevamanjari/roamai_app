import React, { useEffect, useState } from "react";
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { ArrowLeft, Bell, ExternalLink, ShieldAlert } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import { useI18n } from "../../i18n";
import { NotificationService } from "../../services/notificationService";
import { WeatherApiService } from "../../services/weatherService";
import { useTheme } from "../../theme";
import type { NotificationPreferenceDTO } from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";

interface NotificationSettingsScreenProps {
  user: AuthUser;
  initialPrefs: NotificationPreferenceDTO;
  onBack: () => void;
  onUpdated: (next: NotificationPreferenceDTO) => void;
}

type PrefToggleField =
  | "tripReminders"
  | "weatherAlerts"
  | "snowfall"
  | "budgetAlerts"
  | "activityReminders"
  | "aiGenerationUpdates"
  | "appAnnouncements"
  | "promotionalNotifications";

export default function NotificationSettingsScreen({
  user,
  initialPrefs,
  onBack,
  onUpdated,
}: NotificationSettingsScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { t } = useI18n();

  const [prefs, setPrefs] = useState<NotificationPreferenceDTO>(initialPrefs);
  const [devicePerm, setDevicePerm] = useState<
    "granted" | "denied" | "undetermined" | "web"
  >(Platform.OS === "web" ? "web" : "undetermined");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    Notifications.getPermissionsAsync()
      .then((res) => {
        if (!active) return;
        setDevicePerm(
          res.status === "granted"
            ? "granted"
            : res.status === "denied"
              ? "denied"
              : "undetermined"
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async (field: PrefToggleField, value: boolean) => {
    const prev = prefs;
    const optimistic = { ...prefs, [field]: value };
    setPrefs(optimistic);
    setErrorMsg(null);
    try {
      const saved = await WeatherApiService.updateNotificationPreferences(
        { [field]: value },
        user
      );
      setPrefs(saved);
      onUpdated(saved);
    } catch (err) {
      setPrefs(prev);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to save notification preferences."
      );
    }
  };

  const handleEnableDevicePush = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await NotificationService.registerForWeatherPushNotifications(user);
    setStatusMsg(res.message);
    if (res.status === "registered") {
      setDevicePerm("granted");
      try {
        const saved = await WeatherApiService.updateNotificationPreferences(
          { pushEnabled: true },
          user
        );
        setPrefs(saved);
        onUpdated(saved);
      } catch {
        // Best-effort flag sync
      }
    } else if (res.status === "permission_denied") {
      setDevicePerm("denied");
    }
  };

  const rows: {
    key: PrefToggleField;
    label: string;
    subtitle: string;
    optInBadge?: boolean;
  }[] = [
    {
      key: "tripReminders",
      label: t("notifications.categoryTripReminders"),
      subtitle: "Pre-departure timelines and upcoming journey alerts",
    },
    {
      key: "weatherAlerts",
      label: t("notifications.categoryWeatherAlerts"),
      subtitle: "Significant forecast changes, rainstorms, and advisories",
    },
    {
      key: "snowfall",
      label: t("notifications.categorySnowfallAlerts"),
      subtitle: "Fresh snowfall & freezing risks on mountain/cold trips",
    },
    {
      key: "budgetAlerts",
      label: t("notifications.categoryBudgetAlerts"),
      subtitle: "Alert when trip spending passes 80% or 100% of planned budget",
    },
    {
      key: "activityReminders",
      label: t("notifications.categoryActivityReminders"),
      subtitle: "Daily schedule & morning activity prep reminders",
    },
    {
      key: "aiGenerationUpdates",
      label: t("notifications.categoryAiUpdates"),
      subtitle: "Notifies when background AI itinerary generation finishes",
    },
    {
      key: "appAnnouncements",
      label: t("notifications.categoryAnnouncements"),
      subtitle: "Important reliability updates and feature releases",
    },
    {
      key: "promotionalNotifications",
      label: t("notifications.categoryPromoOptIn"),
      subtitle: "Opt-in only — off by default; occasional seasonal travel highlights",
      optInBadge: true,
    },
  ];

  const permLabel =
    devicePerm === "granted"
      ? t("notifications.permissionGranted")
      : devicePerm === "denied"
        ? t("notifications.permissionDenied")
        : devicePerm === "web"
          ? "Web preview relies on in-app alerts"
          : t("notifications.permissionUndetermined");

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
          {t("notifications.title")}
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
              { backgroundColor: colors.infoSoft, borderRadius: radius.md },
            ]}
          >
            <Text style={[typography.bodySm, { color: colors.info }]}>
              {statusMsg}
            </Text>
          </View>
        )}

        {/* Distinct Device Permission State vs Account Preferences */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.rowGap}>
            {devicePerm === "denied" ? (
              <ShieldAlert size={18} color={colors.warning} />
            ) : (
              <Bell size={18} color={colors.primary} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {t("notifications.devicePermissionTitle")}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {permLabel}
              </Text>
            </View>
          </View>

          {Platform.OS !== "web" && (
            <View style={styles.btnRow}>
              <TouchableOpacity
                onPress={handleEnableDevicePush}
                style={[
                  styles.actionChip,
                  {
                    backgroundColor: colors.primarySoft,
                    borderRadius: radius.pill,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: colors.primary, fontWeight: "700" },
                  ]}
                >
                  {t("notifications.enablePushBtn")}
                </Text>
              </TouchableOpacity>

              {devicePerm === "denied" && (
                <TouchableOpacity
                  onPress={() => Linking.openSettings().catch(() => {})}
                  style={[
                    styles.actionChip,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <ExternalLink size={13} color={colors.textPrimary} />
                  <Text style={[typography.caption, { color: colors.textPrimary }]}>
                    {t("notifications.openSettingsBtn")}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </SurfaceCard>

        {/* Account-Level Category Preferences */}
        <SurfaceCard style={{ paddingVertical: spacing.xs }}>
          {rows.map((item, idx) => (
            <View
              key={item.key}
              style={[
                styles.prefRow,
                idx < rows.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <View style={styles.titleLine}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {item.label}
                  </Text>
                  {item.optInBadge && (
                    <View
                      style={[
                        styles.optBadge,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Text
                        style={[typography.caption, { color: colors.textMuted }]}
                      >
                        {t("common.optInOnly")}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {item.subtitle}
                </Text>
              </View>
              <Switch
                value={Boolean(prefs[item.key])}
                onValueChange={(val) => handleToggle(item.key, val)}
              />
            </View>
          ))}
        </SurfaceCard>
      </ScrollView>
    </SafeAreaView>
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
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  btnRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  optBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
});

