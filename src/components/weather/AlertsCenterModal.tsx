import React, { useEffect, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Bell, BellOff, CheckCheck, X } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import type {
  NotificationPreferenceDTO,
  TravelWeatherAlertDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import { NotificationService } from "../../services/notificationService";
import { WeatherApiService } from "../../services/weatherService";
import { getAlertSourceBadgeLabel } from "../../utils/weatherHelpers";
import { useTheme } from "../../theme";

interface AlertsCenterModalProps {
  visible: boolean;
  tripId?: string;
  user?: AuthUser | null;
  onClose: () => void;
  onOpenTripDay?: (tripId: string, dayNumber?: number | null) => void;
  onUnreadCountChanged?: (count: number) => void;
}

type PreferenceToggleKey =
  | "forecastAvailable"
  | "significantChanges"
  | "heavyPrecipitation"
  | "snowfall"
  | "extremeTemperatures"
  | "strongWinds"
  | "officialWarnings"
  | "activityDisruptions"
  | "preDepartureSummary";

const PREF_ITEMS: { key: PreferenceToggleKey; label: string; sub: string }[] = [
  {
    key: "officialWarnings",
    label: "Official Weather Warnings",
    sub: "When supported by the active provider",
  },
  {
    key: "heavyPrecipitation",
    label: "Heavy Rain & Storm Alerts",
    sub: "High rain probability or heavy precipitation",
  },
  {
    key: "snowfall",
    label: "Snowfall & Freezing Alerts",
    sub: "Fresh snowfall or winter road/trek conditions",
  },
  {
    key: "activityDisruptions",
    label: "Itinerary Impact Alerts",
    sub: "Outdoor activity disruption checks",
  },
  {
    key: "significantChanges",
    label: "Forecast Shift Alerts",
    sub: "Large temperature or rain shifts since last check",
  },
  {
    key: "extremeTemperatures",
    label: "Extreme Heat / Cold",
    sub: "Very high heat or sub-zero temperatures",
  },
  {
    key: "strongWinds",
    label: "Strong Wind Alerts",
    sub: "High winds affecting boats, ridges, or drives",
  },
  {
    key: "preDepartureSummary",
    label: "Pre-Departure Summary",
    sub: "Concise weather overview before travel begins",
  },
  {
    key: "forecastAvailable",
    label: "16-Day Forecast Ready",
    sub: "Notice when trip enters the live forecast horizon",
  },
];

export default function AlertsCenterModal({
  visible,
  tripId,
  user,
  onClose,
  onOpenTripDay,
  onUnreadCountChanged,
}: AlertsCenterModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [tab, setTab] = useState<"alerts" | "prefs">("alerts");
  const [alerts, setAlerts] = useState<TravelWeatherAlertDTO[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferenceDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    Promise.all([
      WeatherApiService.listAlerts({ tripId, limit: 40 }, user),
      WeatherApiService.getNotificationPreferences(user),
    ])
      .then(([alertRows, prefDoc]) => {
        if (cancelled) return;
        setAlerts(alertRows);
        setPrefs(prefDoc);
        onUnreadCountChanged?.(alertRows.filter((a) => !a.isRead).length);
      })
      .catch(() => {
        // Offline or unreachable backend; keep current state
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, tripId, user, onUnreadCountChanged]);

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  const handleMarkRead = async (alertId: string) => {
    try {
      const updated = await WeatherApiService.markAlertRead(alertId, user);
      const next = alerts.map((a) => (a.alertId === alertId ? updated : a));
      setAlerts(next);
      onUnreadCountChanged?.(next.filter((a) => !a.isRead).length);
    } catch {
      // Ignore network errors
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await WeatherApiService.markAllAlertsRead(tripId, user);
      const next = alerts.map((a) => ({ ...a, isRead: true }));
      setAlerts(next);
      onUnreadCountChanged?.(0);
    } catch {
      // Ignore
    }
  };

  const handleTogglePreference = async (
    key: keyof NotificationPreferenceDTO,
    value: boolean
  ) => {
    if (!prefs) return;
    const optimistic = { ...prefs, [key]: value };
    setPrefs(optimistic);
    try {
      const saved = await WeatherApiService.updateNotificationPreferences(
        { [key]: value },
        user
      );
      setPrefs(saved);
    } catch {
      setPrefs(prefs);
    }
  };

  const handleEnablePushNotifications = async () => {
    const result =
      await NotificationService.registerForWeatherPushNotifications(user);
    setPushStatusMsg(result.message);
    if (result.status === "registered") {
      await handleTogglePreference("pushEnabled", true);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
            },
          ]}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              {
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 4,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Travel Weather Alerts
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {unreadCount > 0
                  ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}`
                  : "All alerts caught up"}
              </Text>
            </View>

            {tab === "alerts" && unreadCount > 0 && (
            <TouchableOpacity
              onPress={handleMarkAllRead}
              accessibilityRole="button"
              accessibilityLabel="Mark all weather alerts as read"
              style={[
                styles.pillBtn,
                { backgroundColor: colors.surfaceMuted, borderRadius: radius.pill },
              ]}
            >
                <CheckCheck size={14} color={colors.primary} />
                <Text style={[typography.caption, { color: colors.primary, fontWeight: "700" }]}>
                  Mark all
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close weather alerts"
              style={[
                styles.closeBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radius.pill,
                  minWidth: sizes.touchTargetMin,
                  minHeight: sizes.touchTargetMin,
                },
              ]}
            >
              <X size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Compact Mode Switch */}
          <View
            style={[
              styles.segmentRow,
              {
                marginHorizontal: spacing.md,
                marginTop: spacing.sm,
                backgroundColor: colors.surfaceMuted,
                borderRadius: radius.md,
                padding: 4,
              },
            ]}
          >
            <TouchableOpacity
              onPress={() => setTab("alerts")}
              style={[
                styles.segmentItem,
                {
                  backgroundColor: tab === "alerts" ? colors.surface : "transparent",
                  borderRadius: radius.sm,
                },
              ]}
            >
              <Text
                style={[
                  typography.label,
                  {
                    color:
                      tab === "alerts" ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
              >
                Alerts ({alerts.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setTab("prefs")}
              style={[
                styles.segmentItem,
                {
                  backgroundColor: tab === "prefs" ? colors.surface : "transparent",
                  borderRadius: radius.sm,
                },
              ]}
            >
              <Text
                style={[
                  typography.label,
                  {
                    color:
                      tab === "prefs" ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
              >
                Alert Preferences
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: spacing.md,
              gap: spacing.sm,
              paddingBottom: spacing.xl,
            }}
            showsVerticalScrollIndicator={false}
          >
            {tab === "alerts" ? (
              loading ? (
                <SurfaceCard>
                  <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                    Loading alerts...
                  </Text>
                </SurfaceCard>
              ) : alerts.length === 0 ? (
                <SurfaceCard style={{ alignItems: "center", paddingVertical: spacing.lg, gap: 8 }}>
                  <BellOff size={24} color={colors.textMuted} />
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    No active weather alerts
                  </Text>
                  <Text
                    style={[
                      typography.bodySm,
                      { color: colors.textSecondary, textAlign: "center" },
                    ]}
                  >
                    You will see significant forecast changes, rain/snow warnings, and
                    activity impact checks here.
                  </Text>
                </SurfaceCard>
              ) : (
                alerts.map((item) => {
                  const badge = getAlertSourceBadgeLabel(item.sourceKind);
                  const badgeBg = badge.isOfficial
                    ? colors.errorSoft
                    : item.severity === "warning" || item.severity === "critical"
                    ? colors.warningSoft
                    : colors.secondarySoft;
                  const badgeFg = badge.isOfficial
                    ? colors.error
                    : item.severity === "warning" || item.severity === "critical"
                    ? colors.warning
                    : colors.secondaryAccessibleText;

                  return (
                    <SurfaceCard
                      key={item.alertId}
                      style={{
                        gap: 6,
                        opacity: item.isRead ? 0.78 : 1,
                        borderColor: item.isRead ? colors.border : colors.secondary,
                      }}
                    >
                      <View style={styles.rowBetween}>
                          <View
                            style={[
                              styles.sourceBadge,
                              { backgroundColor: badgeBg, borderRadius: radius.pill },
                            ]}
                          >
                            <Text
                              style={[
                                typography.caption,
                                { color: badgeFg, fontWeight: "700" },
                              ]}
                            >
                              {badge.label}
                            </Text>
                          </View>
                          <Text style={[typography.caption, { color: colors.textMuted }]}>
                            {item.dayNumber ? `Day ${item.dayNumber}` : item.affectedDestination}
                          </Text>
                        </View>

                        <Text style={[typography.label, { color: colors.textPrimary }]}>
                          {item.title}
                        </Text>
                        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                          {item.message}
                        </Text>

                      {item.preparationGuidance[0] && (
                        <Text style={[typography.caption, { color: colors.textPrimary }]}>
                          Prep: {item.preparationGuidance[0]}
                        </Text>
                      )}

                      <View style={[styles.rowBetween, { marginTop: 4 }]}>
                        {onOpenTripDay && (
                          <TouchableOpacity
                            onPress={() => {
                              handleMarkRead(item.alertId);
                              onClose();
                              onOpenTripDay(item.tripId, item.dayNumber);
                            }}
                          >
                            <Text
                              style={[
                                typography.caption,
                                { color: colors.primary, fontWeight: "700" },
                              ]}
                            >
                              Open in Itinerary ›
                            </Text>
                          </TouchableOpacity>
                        )}

                        {!item.isRead && (
                          <TouchableOpacity onPress={() => handleMarkRead(item.alertId)}>
                            <Text
                              style={[
                                typography.caption,
                                { color: colors.secondaryAccessibleText, fontWeight: "600" },
                              ]}
                            >
                              Mark Read
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </SurfaceCard>
                  );
                })
              )
            ) : (
              <>
                <SurfaceCard style={{ gap: spacing.xs + 2 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.label, { color: colors.textPrimary }]}>
                        Device Push Notifications
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Receive alerts when trip forecasts shift significantly.
                      </Text>
                    </View>
                    <Switch
                      value={Boolean(prefs?.pushEnabled)}
                      onValueChange={(val) =>
                        val
                          ? handleEnablePushNotifications()
                          : handleTogglePreference("pushEnabled", false)
                      }
                    />
                  </View>

                  <TouchableOpacity
                    onPress={handleEnablePushNotifications}
                    style={[
                      styles.pushBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderRadius: radius.md,
                        padding: spacing.xs + 4,
                      },
                    ]}
                  >
                    <Bell size={15} color={colors.primary} />
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.primary, fontWeight: "700" },
                      ]}
                    >
                      Register This Device for Weather Alerts
                    </Text>
                  </TouchableOpacity>

                  {pushStatusMsg && (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {pushStatusMsg}
                    </Text>
                  )}
                </SurfaceCard>

                {prefs &&
                  PREF_ITEMS.map((item) => (
                    <SurfaceCard key={item.key} style={styles.prefRow}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[typography.label, { color: colors.textPrimary }]}>
                          {item.label}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          {item.sub}
                        </Text>
                      </View>
                      <Switch
                        value={Boolean(prefs[item.key])}
                        onValueChange={(val) => handleTogglePreference(item.key, val)}
                      />
                    </SurfaceCard>
                  ))}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
  },
  pillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  closeBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  segmentRow: {
    flexDirection: "row",
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sourceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pushBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
