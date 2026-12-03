import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, BackHandler, StyleSheet } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { useI18n } from "../i18n";
import BottomTabBar from "../components/BottomTabBar";
import ConfirmDialog from "../components/plan/ConfirmDialog";
import EditProfileModal from "../components/profile/EditProfileModal";
import TravelPreferencesScreen from "../components/profile/TravelPreferencesScreen";
import LanguageAndUnitsScreen from "../components/profile/LanguageAndUnitsScreen";
import NotificationSettingsScreen from "../components/profile/NotificationSettingsScreen";
import PrivacySecurityScreen from "../components/profile/PrivacySecurityScreen";
import HelpSupportScreen from "../components/profile/HelpSupportScreen";
import AlertsCenterModal from "../components/weather/AlertsCenterModal";
import HomeScreen from "../screens/HomeScreen";
import ExploreScreen from "../screens/ExploreScreen";
import DestinationDetailsScreen from "../screens/DestinationDetailsScreen";
import ItineraryDetailsScreen from "../screens/ItineraryDetailsScreen";
import PlanAIScreen from "../screens/PlanAIScreen";
import MyTripsScreen from "../screens/MyTripsScreen";
import ProfileScreen from "../screens/ProfileScreen";
import OfflineStorageScreen from "../screens/OfflineStorageScreen";
import { AccountService } from "../services/accountService";
import { AIGenerationService } from "../services/aiGenerationService";
import { TripManagementService } from "../services/tripManagementService";
import {
  getPlannerAccountId,
  TripDraftService,
} from "../services/tripDraftService";
import { subscribeConnectivityChanges } from "../services/networkMonitor";
import { OfflineDatabase } from "../services/offlineDatabase";
import { OfflineStorageService } from "../services/offlineStorageService";
import { SyncEngineService } from "../services/syncEngineService";
import { NotificationService } from "../services/notificationService";
import { PlatformService } from "../services/platformService";
import type {
  AccountSettingsBundleDTO,
  ItineraryDetailTab,
  ManagedTripSummaryDTO,
  PublicAppConfigDTO,
  StoredItineraryDTO,
  TravelStatisticsDTO,
} from "../types/aiItinerary";
import type { Destination } from "../types/destination";
import type {
  AuthUser,
  ExistingTripSummary,
  MainTabKey,
  PlanAIRouteParams,
} from "../types/navigation";
import type { TripDraftRecord } from "../types/tripPlanning";
import {
  getClientTimezone,
  selectHomePriorityTrip,
} from "../utils/tripLifecycleHelpers";
import { evaluateAppConfigNotice } from "../utils/platformHelpers";

interface MainAppShellProps {
  user: AuthUser;
  activeTrip?: ExistingTripSummary | null;
  onSignOut: () => void;
}

/**
 * Authenticated application shell hosting the five primary bottom navigation tabs,
 * stack-free Destination Details drill-down, and account-scoped draft continuity.
 */
export default function MainAppShell({
  user,
  activeTrip = null,
  onSignOut,
}: MainAppShellProps) {
  const { colors, setAppearanceMode } = useTheme();
  const { tp, setLanguage } = useI18n();
  const [activeTab, setActiveTab] = useState<MainTabKey>("home");
  const [planParams, setPlanParams] = useState<PlanAIRouteParams>({});
  const [selectedDestination, setSelectedDestination] =
    useState<Destination | null>(null);
  const [selectedItinerary, setSelectedItinerary] = useState<{
    id: string;
    initialRecord?: StoredItineraryDTO | null;
    initialDayNumber?: number;
    initialTab?: ItineraryDetailTab;
    originTab: MainTabKey;
  } | null>(null);
  const [itineraries, setItineraries] = useState<StoredItineraryDTO[]>([]);
  const [managedTrips, setManagedTrips] = useState<ManagedTripSummaryDTO[]>([]);
  const [travelStats, setTravelStats] = useState<TravelStatisticsDTO | null>(null);
  const [drafts, setDrafts] = useState<TripDraftRecord[]>([]);
  const [settingsBundle, setSettingsBundle] =
    useState<AccountSettingsBundleDTO | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicAppConfigDTO | null>(
    null
  );
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileSubpage, setProfileSubpage] = useState<
    | "travel_prefs"
    | "language_units"
    | "notifications"
    | "privacy_security"
    | "help_support"
    | null
  >(null);
  const [showOfflineStorage, setShowOfflineStorage] = useState(false);
  const [showAlertsCenter, setShowAlertsCenter] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [signOutConfirmCount, setSignOutConfirmCount] = useState<number | null>(
    null
  );
  const [offlineSummaryLabel, setOfflineSummaryLabel] =
    useState("Manage downloads");
  const lastHandledNotifIdRef = useRef<string | null>(null);
  const lastNotificationResponse = Notifications.useLastNotificationResponse();

  const accountId = getPlannerAccountId(user);
  const timezone = getClientTimezone();

  const refreshOfflineBadge = useCallback(async () => {
    try {
      const [dl, q] = await Promise.all([
        OfflineStorageService.listDownloads(user),
        SyncEngineService.listQueue(user),
      ]);
      const pending = q.filter(
        (op) =>
          op.status === "pending" ||
          op.status === "syncing" ||
          op.status === "failed" ||
          op.status === "conflict"
      ).length;
      setPendingSyncCount(pending);
      if (dl.items.length === 0) {
        setOfflineSummaryLabel("No downloads");
      } else {
        const mb = (dl.totalBytes / (1024 * 1024)).toFixed(1);
        setOfflineSummaryLabel(`${dl.items.length} trip(s) · ${mb} MB`);
      }
    } catch {
      setOfflineSummaryLabel("Manage downloads");
    }
  }, [user]);

  const refreshAccountBundle = useCallback(async () => {
    try {
      const bundle = await AccountService.getSettingsBundle(user);
      setSettingsBundle(bundle);
      setLanguage(bundle.applicationPreferences.language);
      setAppearanceMode(bundle.applicationPreferences.appearanceMode);
    } catch {
      const cached = await AccountService.loadCachedSettingsBundle(user).catch(
        () => null
      );
      if (cached?.applicationPreferences) {
        setLanguage(cached.applicationPreferences.language);
        setAppearanceMode(cached.applicationPreferences.appearanceMode);
      }
    }
  }, [setAppearanceMode, setLanguage, user]);

  const refreshTripsAndDrafts = useCallback(async () => {
    try {
      const [hub, list, draftList] = await Promise.all([
        TripManagementService.getTripsHub({
          filter: "all",
          sort: "updated_desc",
          limit: 20,
          timezone,
          user,
        }),
        AIGenerationService.listItineraries(user),
        TripDraftService.listDrafts(user).catch(() => []),
      ]);
      setManagedTrips(hub.items);
      setTravelStats(hub.stats);
      setItineraries(list);
      setDrafts(draftList);
    } catch {
      TripDraftService.listDrafts(user, { syncBackend: false })
        .then(setDrafts)
        .catch(() => {});
    }
  }, [timezone, user]);

  useEffect(() => {
    let active = true;
    Promise.all([
      TripManagementService.getTripsHub({
        filter: "all",
        sort: "updated_desc",
        limit: 20,
        timezone,
        user,
      }).catch(() => null),
      AIGenerationService.listItineraries(user).catch(() => null),
      TripDraftService.listDrafts(user).catch(() => []),
      AccountService.getSettingsBundle(user).catch(() => null),
      PlatformService.fetchPublicConfig().catch(() => null),
    ]).then(([hub, list, draftList, bundle, pubCfg]) => {
      if (!active) return;
      if (hub) {
        setManagedTrips(hub.items);
        setTravelStats(hub.stats);
      }
      if (list) setItineraries(list);
      setDrafts(draftList);
      if (pubCfg) setPublicConfig(pubCfg);
      if (bundle) {
        setSettingsBundle(bundle);
        setLanguage(bundle.applicationPreferences.language);
        setAppearanceMode(bundle.applicationPreferences.appearanceMode);
        if (bundle.privacyPreferences?.analyticsOptIn) {
          PlatformService.trackEvent({
            user,
            eventName: "trip_saved",
            analyticsOptIn: true,
            config: pubCfg,
            metadata: { surface: "app_shell", tripCount: list?.length ?? 0 },
          }).catch(() => {});
        }
      }
    });
    return () => {
      active = false;
    };
  }, [accountId, setAppearanceMode, setLanguage, timezone, user]);

  useEffect(() => {
    Promise.resolve()
      .then(() => refreshOfflineBadge())
      .catch(() => {});
    SyncEngineService.syncPendingOperations(user)
      .then(() => refreshOfflineBadge())
      .catch(() => {});

    const unsubscribe = subscribeConnectivityChanges((status) => {
      if (status.isOnline) {
        SyncEngineService.syncPendingOperations(user)
          .then((res) => {
            if (res.syncedCount > 0) {
              refreshTripsAndDrafts().catch(() => {});
            }
            refreshOfflineBadge();
          })
          .catch(() => {});
      }
    });
    return unsubscribe;
  }, [accountId, refreshOfflineBadge, refreshTripsAndDrafts, user]);

  useEffect(() => {
    NotificationService.configureForegroundNotifications();

    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const reqId = response.notification.request.identifier;
        if (lastHandledNotifIdRef.current === reqId) return;
        const link = NotificationService.extractDeepLinkFromResponse(response);
        if (!link) return;
        lastHandledNotifIdRef.current = reqId;
        const matched = itineraries.find((i) => i.id === link.tripId) ?? null;
        setShowAlertsCenter(false);
        setShowOfflineStorage(false);
        setSelectedDestination(null);
        setSelectedItinerary({
          id: link.tripId,
          initialRecord: matched,
          initialDayNumber: link.dayNumber,
          initialTab: "itinerary",
          originTab: "home",
        });
      }
    );
    return () => sub.remove();
  }, [itineraries]);

  useEffect(() => {
    if (!lastNotificationResponse) return;
    const reqId = lastNotificationResponse.notification.request.identifier;
    if (lastHandledNotifIdRef.current === reqId) return;
    const link = NotificationService.extractDeepLinkFromResponse(
      lastNotificationResponse
    );
    if (!link) return;
    lastHandledNotifIdRef.current = reqId;
    Promise.resolve().then(() => {
      const matched = itineraries.find((i) => i.id === link.tripId) ?? null;
      setShowAlertsCenter(false);
      setShowOfflineStorage(false);
      setSelectedDestination(null);
      setSelectedItinerary({
        id: link.tripId,
        initialRecord: matched,
        initialDayNumber: link.dayNumber,
        initialTab: "itinerary",
        originTab: "home",
      });
    });
  }, [lastNotificationResponse, itineraries]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (showEditProfile) {
          setShowEditProfile(false);
          return true;
        }
        if (profileSubpage) {
          setProfileSubpage(null);
          return true;
        }
        if (showAlertsCenter) {
          setShowAlertsCenter(false);
          return true;
        }
        if (showOfflineStorage) {
          setShowOfflineStorage(false);
          refreshOfflineBadge();
          return true;
        }
        if (selectedItinerary) {
          setActiveTab(selectedItinerary.originTab);
          setSelectedItinerary(null);
          return true;
        }
        if (activeTab === "explore" && selectedDestination) {
          setSelectedDestination(null);
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [
    activeTab,
    profileSubpage,
    refreshOfflineBadge,
    selectedDestination,
    selectedItinerary,
    showAlertsCenter,
    showEditProfile,
    showOfflineStorage,
  ]);

  const executeSecureSignOut = useCallback(async () => {
    await AccountService.logoutCurrentDevice(user);
    await OfflineDatabase.closeAccountDatabase(accountId).catch(() => {});
    setItineraries([]);
    setManagedTrips([]);
    setTravelStats(null);
    setDrafts([]);
    setSettingsBundle(null);
    setProfileSubpage(null);
    setShowEditProfile(false);
    setSelectedItinerary(null);
    setSelectedDestination(null);
    onSignOut();
  }, [accountId, onSignOut, user]);

  const handleRequestSignOut = useCallback(async () => {
    try {
      const q = await SyncEngineService.listQueue(user);
      const pending = q.filter(
        (op) =>
          op.status === "pending" ||
          op.status === "syncing" ||
          op.status === "failed" ||
          op.status === "conflict"
      ).length;
      if (pending > 0) {
        setSignOutConfirmCount(pending);
        return;
      }
    } catch {
      // Proceed cleanly
    }
    await executeSecureSignOut();
  }, [executeSecureSignOut, user]);

  const handleSelectTab = (tabKey: MainTabKey) => {
    if (tabKey === "plan") {
      setPlanParams({});
    }
    if (tabKey !== "explore") {
      setSelectedDestination(null);
    }
    if (tabKey === "trips" || tabKey === "home" || tabKey === "profile") {
      refreshTripsAndDrafts().catch(() => {});
      refreshOfflineBadge();
      if (tabKey === "profile") {
        refreshAccountBundle().catch(() => {});
      }
    }
    setShowOfflineStorage(false);
    setProfileSubpage(null);
    setActiveTab(tabKey);
  };

  const handleOpenPlanAI = (params: PlanAIRouteParams = {}) => {
    setSelectedDestination(null);
    setSelectedItinerary(null);
    setPlanParams(params);
    setActiveTab("plan");
  };

  const handleOpenItineraryById = (
    itineraryId: string,
    initialRecord?: StoredItineraryDTO | null,
    originTab: MainTabKey = activeTab,
    initialDayNumber?: number,
    initialTab?: ItineraryDetailTab
  ) => {
    setSelectedDestination(null);
    setSelectedItinerary({
      id: itineraryId,
      initialRecord: initialRecord ?? null,
      initialDayNumber,
      initialTab,
      originTab,
    });
  };

  const handleItineraryGenerated = (record: StoredItineraryDTO) => {
    setItineraries((prev) => [
      record,
      ...prev.filter((item) => item.id !== record.id),
    ]);
    refreshTripsAndDrafts().catch(() => {});
    handleOpenItineraryById(record.id, record, "trips");
  };

  const handleItineraryUpdated = (updated: StoredItineraryDTO) => {
    setItineraries((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      return exists
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...prev];
    });
    refreshTripsAndDrafts().catch(() => {});
  };

  const handleItineraryDeleted = (deletedId: string) => {
    setItineraries((prev) => prev.filter((item) => item.id !== deletedId));
    setManagedTrips((prev) => prev.filter((item) => item.id !== deletedId));
    refreshTripsAndDrafts().catch(() => {});
  };

  const handlePlanTripHere = (destination: Destination) => {
    handleOpenPlanAI({
      mode: "planner",
      destinationId: destination.id,
      destinationName: destination.name,
      stateOrRegion: destination.stateOrRegion,
      recommendedDays: destination.recommendedDuration.minDays,
    });
  };

  const handleDraftUpdated = (draft: TripDraftRecord | null) => {
    if (draft) {
      setDrafts((prev) => [
        draft,
        ...prev.filter((d) => d.id !== draft.id),
      ]);
    } else {
      TripDraftService.listDrafts(user, { syncBackend: false })
        .then(setDrafts)
        .catch(() => {});
    }
  };

  const fallbackBundle: AccountSettingsBundleDTO = settingsBundle ?? {
    profile: {
      userId: accountId,
      displayName: user.name || "Traveler",
      email: user.email || "guest@roamai.local",
      pendingEmail: null,
      emailVerified: false,
      phoneNumber: null,
      defaultDepartureCity: null,
      avatarMediaId: null,
      avatarUrl: null,
      authMethod: user.isGuest ? "guest" : "email_token",
      hasPassword: false,
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    travelPreferences: {
      userId: accountId,
      schemaVersion: 1,
      defaultDepartureLocation: null,
      preferredTravelStyle: null,
      preferredTransportMode: null,
      vehicleType: null,
      fuelType: null,
      vehicleEfficiencyKmPerUnit: null,
      maxDailyDrivingHours: null,
      accommodationCategory: null,
      preferredDailyBudgetPerPersonMinor: null,
      preferredBudgetCurrency: "INR",
      travelInterests: [],
      travelPace: null,
      dietaryPreferences: "",
      accessibilityRequirements: "",
      walkingPreference: null,
      additionalTravelInstructions: "",
      updatedAt: new Date().toISOString(),
    },
    applicationPreferences: {
      userId: accountId,
      schemaVersion: 1,
      language: "en",
      preferredCurrency: "INR",
      distanceUnit: "km",
      temperatureUnit: "C",
      timeFormat: "24h",
      dateFormat: "DD/MM/YYYY",
      fuelEfficiencyUnit: "km/L",
      appearanceMode: "light",
      updatedAt: new Date().toISOString(),
    },
    notificationPreferences: {
      userId: accountId,
      pushEnabled: false,
      tripReminders: true,
      weatherAlerts: true,
      budgetAlerts: true,
      activityReminders: true,
      aiGenerationUpdates: true,
      appAnnouncements: false,
      promotionalNotifications: false,
      forecastAvailable: true,
      significantChanges: true,
      heavyPrecipitation: true,
      snowfall: true,
      extremeTemperatures: true,
      strongWinds: true,
      officialWarnings: true,
      activityDisruptions: true,
      preDepartureSummary: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
      updatedAt: new Date().toISOString(),
    },
    privacyPreferences: {
      userId: accountId,
      schemaVersion: 1,
      aiPersonalizationEnabled: true,
      analyticsOptIn: false,
      analyticsConsentUpdatedAt: null,
      updatedAt: new Date().toISOString(),
    },
  };

  if (profileSubpage === "travel_prefs") {
    return (
      <TravelPreferencesScreen
        user={user}
        initialPrefs={fallbackBundle.travelPreferences}
        aiPersonalizationEnabled={
          fallbackBundle.privacyPreferences.aiPersonalizationEnabled
        }
        preferredCurrency={
          fallbackBundle.applicationPreferences.preferredCurrency
        }
        onBack={() => setProfileSubpage(null)}
        onSaved={(updated) =>
          setSettingsBundle((prev) => ({
            ...(prev ?? fallbackBundle),
            travelPreferences: updated,
          }))
        }
      />
    );
  }

  if (profileSubpage === "language_units") {
    return (
      <LanguageAndUnitsScreen
        user={user}
        initialPrefs={fallbackBundle.applicationPreferences}
        onBack={() => setProfileSubpage(null)}
        onUpdated={(updated) =>
          setSettingsBundle((prev) => ({
            ...(prev ?? fallbackBundle),
            applicationPreferences: updated,
          }))
        }
      />
    );
  }

  if (profileSubpage === "notifications") {
    return (
      <NotificationSettingsScreen
        user={user}
        initialPrefs={fallbackBundle.notificationPreferences}
        onBack={() => setProfileSubpage(null)}
        onUpdated={(updated) =>
          setSettingsBundle((prev) => ({
            ...(prev ?? fallbackBundle),
            notificationPreferences: updated,
          }))
        }
      />
    );
  }

  if (profileSubpage === "privacy_security") {
    return (
      <PrivacySecurityScreen
        user={user}
        profile={fallbackBundle.profile}
        initialPrivacy={fallbackBundle.privacyPreferences}
        onBack={() => setProfileSubpage(null)}
        onPrivacyUpdated={(updated) =>
          setSettingsBundle((prev) => ({
            ...(prev ?? fallbackBundle),
            privacyPreferences: updated,
          }))
        }
        onForceSignOutAll={async () => {
          await AccountService.logoutAllDevices(user).catch(() => {});
          await OfflineDatabase.closeAccountDatabase(accountId).catch(() => {});
          setProfileSubpage(null);
          onSignOut();
        }}
        onAccountDeleted={async () => {
          await OfflineDatabase.purgeAccountLocalData(accountId).catch(() => {});
          await TripDraftService.clearDraft(user).catch(() => {});
          setItineraries([]);
          setManagedTrips([]);
          setDrafts([]);
          setSettingsBundle(null);
          setProfileSubpage(null);
          onSignOut();
        }}
      />
    );
  }

  if (profileSubpage === "help_support") {
    return (
      <HelpSupportScreen
        user={user}
        onBack={() => setProfileSubpage(null)}
      />
    );
  }

  if (showOfflineStorage) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
        edges={["top", "bottom"]}
      >
        <OfflineStorageScreen
          user={user}
          onBack={() => {
            setShowOfflineStorage(false);
            refreshOfflineBadge();
          }}
          onOpenTrip={(tripId) => {
            setShowOfflineStorage(false);
            const matched = itineraries.find((i) => i.id === tripId) ?? null;
            handleOpenItineraryById(tripId, matched, "profile");
          }}
        />
      </SafeAreaView>
    );
  }

  if (selectedItinerary) {
    return (
      <ItineraryDetailsScreen
        key={`${selectedItinerary.id}-${selectedItinerary.initialTab ?? "overview"}-${selectedItinerary.initialDayNumber ?? 0}`}
        itineraryId={selectedItinerary.id}
        initialRecord={selectedItinerary.initialRecord}
        initialTab={selectedItinerary.initialTab}
        initialDayNumber={selectedItinerary.initialDayNumber}
        user={user}
        onBack={() => {
          const origin = selectedItinerary.originTab;
          setSelectedItinerary(null);
          setActiveTab(origin);
          refreshTripsAndDrafts().catch(() => {});
        }}
        onRecordUpdated={handleItineraryUpdated}
        onRecordDeleted={handleItineraryDeleted}
      />
    );
  }

  if (activeTab === "explore" && selectedDestination) {
    return (
      <DestinationDetailsScreen
        destination={selectedDestination}
        user={user}
        onBack={() => setSelectedDestination(null)}
        onPlanTripHere={handlePlanTripHere}
      />
    );
  }

  const effectiveActiveTrip =
    activeTrip ??
    selectHomePriorityTrip({
      trips: managedTrips,
      drafts,
    });

  const renderActiveScreen = () => {
    switch (activeTab) {
      case "home":
        return (
          <HomeScreen
            user={user}
            activeTrip={effectiveActiveTrip}
            onNavigateTab={handleSelectTab}
            onOpenPlanAI={handleOpenPlanAI}
            onOpenItinerary={(
              id: string,
              targetDay?: number,
              targetTab?: ItineraryDetailTab
            ) => {
              const matched = itineraries.find((i) => i.id === id) ?? null;
              handleOpenItineraryById(id, matched, "home", targetDay, targetTab);
            }}
          />
        );
      case "explore":
        return (
          <ExploreScreen
            onSelectDestination={(destination) =>
              setSelectedDestination(destination)
            }
            onOpenDiscovery={() => handleOpenPlanAI({ mode: "discovery" })}
          />
        );
      case "plan":
        return (
          <PlanAIScreen
            user={user}
            initialParams={planParams}
            onNavigateTab={handleSelectTab}
            onDraftUpdated={handleDraftUpdated}
            onOpenItinerary={handleItineraryGenerated}
          />
        );
      case "trips":
        return (
          <MyTripsScreen
            user={user}
            onOpenPlanAI={handleOpenPlanAI}
            onOpenItinerary={(id, targetDay, targetTab) => {
              const matched = itineraries.find((i) => i.id === id) ?? null;
              handleOpenItineraryById(id, matched, "trips", targetDay, targetTab);
            }}
            onTripsChanged={() => {
              refreshTripsAndDrafts().catch(() => {});
            }}
          />
        );
      case "profile":
        return (
          <ProfileScreen
            user={user}
            profile={settingsBundle?.profile ?? null}
            travelStats={travelStats}
            appPreferences={settingsBundle?.applicationPreferences ?? null}
            pendingSyncCount={pendingSyncCount}
            offlineSummaryLabel={offlineSummaryLabel}
            onEditProfile={() => setShowEditProfile(true)}
            onOpenTravelPreferences={() => setProfileSubpage("travel_prefs")}
            onOpenLanguageUnits={() => setProfileSubpage("language_units")}
            onOpenAppearance={() => setProfileSubpage("language_units")}
            onOpenNotificationSettings={() =>
              setProfileSubpage("notifications")
            }
            onOpenOfflineStorage={() => setShowOfflineStorage(true)}
            onOpenPrivacySecurity={() => setProfileSubpage("privacy_security")}
            onOpenHelpSupport={() => setProfileSubpage("help_support")}
            onOpenWeatherAlerts={() => setShowAlertsCenter(true)}
            onSignOut={handleRequestSignOut}
          />
        );
      default:
        return (
          <HomeScreen
            user={user}
            activeTrip={effectiveActiveTrip}
            onNavigateTab={handleSelectTab}
            onOpenPlanAI={handleOpenPlanAI}
            onOpenItinerary={(
              id: string,
              targetDay?: number,
              targetTab?: ItineraryDetailTab
            ) => {
              const matched = itineraries.find((i) => i.id === id) ?? null;
              handleOpenItineraryById(id, matched, "home", targetDay, targetTab);
            }}
          />
        );
    }
  };

  const appVersion = Constants.expoConfig?.version || "1.0.0";
  const configNotice = evaluateAppConfigNotice(publicConfig, appVersion);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      {(configNotice.isMaintenance || configNotice.belowMinSupported) && (
        <View
          style={{
            backgroundColor: configNotice.isMaintenance ? "#FFF7ED" : "#EFF6FF",
            borderBottomWidth: 1,
            borderBottomColor: configNotice.isMaintenance ? "#FDBA74" : "#BFDBFE",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: configNotice.isMaintenance ? "#9A3412" : "#1E3A8A",
            }}
          >
            {configNotice.isMaintenance
              ? configNotice.maintenanceMessage
              : "A newer version of RoamAI is available. Downloaded offline trips stay available."}
          </Text>
        </View>
      )}
      <View
        style={[
          styles.screenContainer,
          { backgroundColor: colors.background },
        ]}
      >
        {renderActiveScreen()}
      </View>
      <BottomTabBar activeTab={activeTab} onSelectTab={handleSelectTab} />
      <AlertsCenterModal
        visible={showAlertsCenter}
        user={user}
        onClose={() => setShowAlertsCenter(false)}
        onOpenTripDay={(tripId, dayNumber) => {
          const matched = itineraries.find((i) => i.id === tripId) ?? null;
          handleOpenItineraryById(
            tripId,
            matched,
            "profile",
            dayNumber ?? undefined,
            "itinerary"
          );
        }}
      />
      {showEditProfile && (
        <EditProfileModal
          visible
          profile={fallbackBundle.profile}
          user={user}
          onClose={() => setShowEditProfile(false)}
          onProfileUpdated={(updated) =>
            setSettingsBundle((prev) => ({
              ...(prev ?? fallbackBundle),
              profile: updated,
            }))
          }
        />
      )}
      <ConfirmDialog
        visible={signOutConfirmCount !== null}
        title="Unsynchronized Changes"
        message={tp("profile.signOutWarnPending", signOutConfirmCount ?? 0)}
        confirmLabel="Sign Out Anyway"
        confirmVariant="danger"
        onCancel={() => setSignOutConfirmCount(null)}
        onConfirm={async () => {
          setSignOutConfirmCount(null);
          await executeSecureSignOut();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
});
