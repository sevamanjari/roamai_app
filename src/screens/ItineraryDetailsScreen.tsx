import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  BackHandler,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AlertCircle,
  RefreshCw,
  Sparkles,
  Download,
  WifiOff,
  CheckCircle2,
  Trash2,
  X,
} from "lucide-react-native";
import AppButton from "../components/AppButton";
import SurfaceCard from "../components/SurfaceCard";
import ConfirmDialog from "../components/plan/ConfirmDialog";
import AssistantModal from "../components/assistant/AssistantModal";
import VersionHistoryModal from "../components/assistant/VersionHistoryModal";
import AlertsCenterModal from "../components/weather/AlertsCenterModal";
import TripShareSheetModal, {
  type ShareSheetFormat,
} from "../components/sharing/TripShareSheetModal";
import {
  ItineraryHeroAndSummary,
  ItineraryTopBar,
} from "../components/itinerary/ItineraryHeader";
import OverviewTabView from "../components/itinerary/OverviewTabView";
import DayItineraryTabView from "../components/itinerary/DayItineraryTabView";
import RouteTabView from "../components/itinerary/RouteTabView";
import BudgetTabView from "../components/itinerary/BudgetTabView";
import ActivityDetailsModal from "../components/itinerary/ActivityDetailsModal";
import PackingChecklistModal from "../components/itinerary/PackingChecklistModal";
import TravelConsiderationsModal from "../components/itinerary/TravelConsiderationsModal";
import {
  RenameTripModal,
  TripMenuModal,
} from "../components/itinerary/TripManagementModals";
import { AIGenerationService } from "../services/aiGenerationService";
import { BackendApiError } from "../services/backendClient";
import { useConnectivityStatus } from "../services/networkMonitor";
import {
  OfflineStorageService,
  type DownloadProgressInfo,
} from "../services/offlineStorageService";
import { SyncEngineService } from "../services/syncEngineService";
import { WeatherApiService } from "../services/weatherService";
import type {
  ActivityCompletionStatus,
  AssistantModificationContext,
  ItineraryActivity,
  ItineraryDetailTab,
  ItineraryRouteDTO,
  PackingUpdateOperation,
  StoredItineraryDTO,
  TripFinanceSnapshotDTO,
  TripWeatherSnapshotDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import {
  getEffectiveTripTitle,
  getEffectiveUserState,
} from "../utils/itineraryHelpers";
import { useTheme } from "../theme";

interface ItineraryDetailsScreenProps {
  itineraryId: string;
  initialRecord?: StoredItineraryDTO | null;
  initialTab?: ItineraryDetailTab;
  initialDayNumber?: number;
  user?: AuthUser | null;
  onBack: () => void;
  onRecordUpdated?: (record: StoredItineraryDTO) => void;
  onRecordDeleted?: (itineraryId: string) => void;
}

const INTERNAL_TABS: { key: ItineraryDetailTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "itinerary", label: "Itinerary" },
  { key: "route", label: "Route" },
  { key: "budget", label: "Budget" },
];

export default function ItineraryDetailsScreen({
  itineraryId,
  initialRecord = null,
  initialTab = "overview",
  initialDayNumber,
  user = null,
  onBack,
  onRecordUpdated,
  onRecordDeleted,
}: ItineraryDetailsScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  const [record, setRecord] = useState<StoredItineraryDTO | null>(
    initialRecord
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialRecord);
  const [loadError, setLoadError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<ItineraryDetailTab>(initialTab);
  const [selectedDay, setSelectedDay] = useState<number>(
    initialDayNumber ?? initialRecord?.itinerary.days[0]?.dayNumber ?? 1
  );

  const [selectedActivity, setSelectedActivity] =
    useState<ItineraryActivity | null>(null);
  const [showPackingModal, setShowPackingModal] = useState(false);
  const [showConsiderationsModal, setShowConsiderationsModal] = useState(false);
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [assistantContext, setAssistantContext] =
    useState<AssistantModificationContext | null>(null);
  const [assistantPrefillPrompt, setAssistantPrefillPrompt] = useState<
    string | null
  >(null);
  const [showVersionsModal, setShowVersionsModal] = useState(false);

  // Component 12: Weather & Smart Travel Alerts State
  const [weatherSnapshot, setWeatherSnapshot] =
    useState<TripWeatherSnapshotDTO | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);
  const [isWeatherRefreshing, setIsWeatherRefreshing] = useState(false);
  const [showAlertsModal, setShowAlertsModal] = useState(false);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);

  // Component 11: Sharing & Offline State
  const connectivity = useConnectivityStatus();
  const [shareSheetFormat, setShareSheetFormat] =
    useState<ShareSheetFormat | null>(null);
  const [isLoadedOffline, setIsLoadedOffline] = useState(false);
  const [hasDownloadedTrip, setHasDownloadedTrip] = useState(false);
  const [offlineLastSyncedAt, setOfflineLastSyncedAt] = useState<string | null>(
    null
  );
  const [offlineOutdated, setOfflineOutdated] = useState(false);
  const [offlineCoverUri, setOfflineCoverUri] = useState<string | null>(null);
  const [offlineRouteSnapshot, setOfflineRouteSnapshot] =
    useState<ItineraryRouteDTO | null>(null);
  const [offlineFinanceSnapshot, setOfflineFinanceSnapshot] =
    useState<TripFinanceSnapshotDTO | null>(null);
  const [pendingOpsCount, setPendingOpsCount] = useState(0);
  const [downloadProgress, setDownloadProgress] =
    useState<DownloadProgressInfo | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [showRemoveOfflineConfirm, setShowRemoveOfflineConfirm] =
    useState(false);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const isOfflineMode = !connectivity.isOnline || isLoadedOffline;

  const refreshOfflineMeta = useCallback(async () => {
    try {
      const [stored, queue] = await Promise.all([
        OfflineStorageService.getDownloadedTrip(itineraryId, user),
        SyncEngineService.listQueue(user, itineraryId),
      ]);
      setHasDownloadedTrip(Boolean(stored));
      if (stored) {
        setOfflineLastSyncedAt(stored.lastSyncedAt);
        setOfflineOutdated(stored.isOutdated);
        setOfflineCoverUri(stored.coverImageLocalUri);
        setOfflineRouteSnapshot(stored.pkg.route);
        setOfflineFinanceSnapshot(stored.pkg.finance);
        if (stored.pkg.weatherSnapshot) {
          setWeatherSnapshot((prev) => prev ?? stored.pkg.weatherSnapshot ?? null);
        }
      } else {
        setOfflineLastSyncedAt(null);
        setOfflineOutdated(false);
        setOfflineCoverUri(null);
        setOfflineRouteSnapshot(null);
        setOfflineFinanceSnapshot(null);
      }
      setPendingOpsCount(
        queue.filter(
          (o) =>
            o.status === "pending" ||
            o.status === "syncing" ||
            o.status === "failed" ||
            o.status === "conflict"
        ).length
      );
    } catch {
      // Non-fatal
    }
  }, [itineraryId, user]);

  const loadItinerary = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      setLoadError(null);
      try {
        const fetched = await AIGenerationService.getItineraryById(
          itineraryId,
          user
        );
        setRecord(fetched);
        setIsLoadedOffline(false);
        setSelectedDay((prev) =>
          fetched.itinerary.days.some((d) => d.dayNumber === prev)
            ? prev
            : fetched.itinerary.days[0]?.dayNumber ?? 1
        );
        onRecordUpdated?.(fetched);
        OfflineStorageService.checkServerVersion(itineraryId, user)
          .then(() => refreshOfflineMeta())
          .catch(() => {});
      } catch (err) {
        const offlinePkg = await OfflineStorageService.getDownloadedTrip(
          itineraryId,
          user
        ).catch(() => null);
        if (offlinePkg) {
          setRecord(offlinePkg.pkg.record);
          setIsLoadedOffline(true);
          setOfflineRouteSnapshot(offlinePkg.pkg.route);
          setOfflineFinanceSnapshot(offlinePkg.pkg.finance);
          if (offlinePkg.pkg.weatherSnapshot) {
            setWeatherSnapshot(offlinePkg.pkg.weatherSnapshot);
          }
          setSelectedDay((prev) =>
            offlinePkg.pkg.record.itinerary.days.some((d) => d.dayNumber === prev)
              ? prev
              : offlinePkg.pkg.record.itinerary.days[0]?.dayNumber ?? 1
          );
          await refreshOfflineMeta();
          return;
        }
        if (!silent || !record) {
          const code = err instanceof BackendApiError ? err.code : undefined;
          const message =
            err instanceof BackendApiError && err.status === 404
              ? "This itinerary was deleted or does not exist."
              : err instanceof BackendApiError && err.status === 403
                ? "You do not have permission to view this itinerary."
                : err instanceof Error
                  ? err.message
                  : "Unable to load itinerary details. Please check your connection.";
          setLoadError({ code, message });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [itineraryId, onRecordUpdated, record, refreshOfflineMeta, user]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) return refreshOfflineMeta();
      })
      .catch(() => {});
    const silent = Boolean(initialRecord && initialRecord.id === itineraryId);
    AIGenerationService.getItineraryById(itineraryId, user)
      .then((fetched) => {
        if (!active) return;
        setRecord(fetched);
        setIsLoadedOffline(false);
        setLoadError(null);
        setSelectedDay((prev) =>
          fetched.itinerary.days.some((d) => d.dayNumber === prev)
            ? prev
            : fetched.itinerary.days[0]?.dayNumber ?? 1
        );
        onRecordUpdated?.(fetched);
        OfflineStorageService.checkServerVersion(itineraryId, user)
          .then(() => {
            if (active) refreshOfflineMeta();
          })
          .catch(() => {});
      })
      .catch(async (err) => {
        if (!active) return;
        const offlinePkg = await OfflineStorageService.getDownloadedTrip(
          itineraryId,
          user
        ).catch(() => null);
        if (!active) return;
        if (offlinePkg) {
          setRecord(offlinePkg.pkg.record);
          setIsLoadedOffline(true);
          setOfflineRouteSnapshot(offlinePkg.pkg.route);
          setOfflineFinanceSnapshot(offlinePkg.pkg.finance);
          if (offlinePkg.pkg.weatherSnapshot) {
            setWeatherSnapshot(offlinePkg.pkg.weatherSnapshot);
          }
          setLoadError(null);
          await refreshOfflineMeta();
          return;
        }
        if (silent) return;
        const code = err instanceof BackendApiError ? err.code : undefined;
        const message =
          err instanceof BackendApiError && err.status === 404
            ? "This itinerary was deleted or does not exist."
            : err instanceof BackendApiError && err.status === 403
              ? "You do not have permission to view this itinerary."
              : err instanceof Error
                ? err.message
                : "Unable to load itinerary details. Please check your connection.";
        setLoadError({ code, message });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itineraryId]);

  useEffect(() => {
    if (!connectivity.isOnline || isLoadedOffline) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setIsWeatherLoading(true);
        return Promise.all([
          WeatherApiService.getTripWeather(itineraryId, user),
          WeatherApiService.listAlerts(
            { tripId: itineraryId, unreadOnly: true, limit: 25 },
            user
          ),
        ]);
      })
      .then(([snap, alerts]) => {
        if (!active) return;
        setWeatherSnapshot(snap);
        setUnreadAlertsCount(alerts.length);
      })
      .catch(() => {
        // Offline or unreachable weather endpoint falls back to offline snapshot
      })
      .finally(() => {
        if (active) setIsWeatherLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itineraryId, connectivity.isOnline, isLoadedOffline, user]);

  const handleRefreshWeather = useCallback(async () => {
    if (isOfflineMode || isWeatherRefreshing) return;
    setIsWeatherRefreshing(true);
    setActionError(null);
    try {
      const updated = await WeatherApiService.refreshTripWeather(
        itineraryId,
        user
      );
      setWeatherSnapshot(updated);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Unable to refresh weather forecast right now."
      );
    } finally {
      setIsWeatherRefreshing(false);
    }
  }, [itineraryId, isOfflineMode, isWeatherRefreshing, user]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (showAlertsModal) {
          setShowAlertsModal(false);
          return true;
        }
        if (shareSheetFormat) {
          setShareSheetFormat(null);
          return true;
        }
        if (showRemoveOfflineConfirm) {
          setShowRemoveOfflineConfirm(false);
          return true;
        }
        if (showDeleteConfirm) {
          setShowDeleteConfirm(false);
          return true;
        }
        if (showRenameModal) {
          setShowRenameModal(false);
          return true;
        }
        if (showMenuModal) {
          setShowMenuModal(false);
          return true;
        }
        if (showPackingModal) {
          setShowPackingModal(false);
          return true;
        }
        if (showConsiderationsModal) {
          setShowConsiderationsModal(false);
          return true;
        }
        if (selectedActivity) {
          setSelectedActivity(null);
          return true;
        }
        onBack();
        return true;
      }
    );
    return () => subscription.remove();
  }, [
    onBack,
    selectedActivity,
    showConsiderationsModal,
    showDeleteConfirm,
    showAlertsModal,
    showMenuModal,
    showPackingModal,
    showRenameModal,
    shareSheetFormat,
    showRemoveOfflineConfirm,
  ]);

  const applyUpdatedUserState = (nextState: NonNullable<StoredItineraryDTO["userState"]>) => {
    setRecord((prev) => {
      if (!prev) return prev;
      const updated: StoredItineraryDTO = {
        ...prev,
        userState: nextState,
      };
      onRecordUpdated?.(updated);
      return updated;
    });
  };

  const handleToggleSave = async () => {
    if (!record || isMutating) return;
    const current = getEffectiveUserState(record);
    setActionError(null);
    setIsMutating(true);
    try {
      const nextState = await AIGenerationService.updateItineraryMetadata(
        record.id,
        { isSaved: !current.isSaved },
        user
      );
      applyUpdatedUserState(nextState);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to update saved status."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleRenameTrip = async (nextTitle: string | null) => {
    if (!record || isMutating) return;
    setActionError(null);
    setIsMutating(true);
    try {
      const nextState = await AIGenerationService.updateItineraryMetadata(
        record.id,
        { customTitle: nextTitle },
        user
      );
      applyUpdatedUserState(nextState);
      setShowRenameModal(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to rename trip."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!record || isMutating) return;
    setActionError(null);
    setIsMutating(true);
    try {
      await AIGenerationService.deleteItinerary(record.id, user);
      setShowDeleteConfirm(false);
      onRecordDeleted?.(record.id);
      onBack();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to delete itinerary."
      );
      setShowDeleteConfirm(false);
    } finally {
      setIsMutating(false);
    }
  };

  const handleStartOfflineDownload = async () => {
    if (!record) return;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadError(null);
    setDownloadProgress({
      stage: "fetching",
      percent: 10,
      label: "Preparing offline package...",
    });
    try {
      await OfflineStorageService.downloadTripForOffline(record.id, user, {
        signal: controller.signal,
        onProgress: setDownloadProgress,
      });
      await refreshOfflineMeta();
      setDownloadProgress(null);
    } catch (err) {
      setDownloadProgress(null);
      if (err instanceof Error && err.message === "Download cancelled.") {
        return;
      }
      setDownloadError(
        err instanceof Error ? err.message : "Offline download failed."
      );
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const handleSyncOfflineQueue = async () => {
    setIsSyncingNow(true);
    setActionError(null);
    try {
      const res = await SyncEngineService.syncPendingOperations(user, {
        forceRetry: true,
        tripId: itineraryId,
      });
      if (res.skippedOffline) {
        setActionError("Device is offline; changes remain queued locally.");
      } else {
        await loadItinerary(true);
      }
      await refreshOfflineMeta();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Synchronization failed."
      );
    } finally {
      setIsSyncingNow(false);
    }
  };

  const handleActivityStatusChange = async (
    activityId: string,
    status: ActivityCompletionStatus
  ) => {
    if (!record || isMutating) return;
    setActionError(null);
    setIsMutating(true);
    try {
      if (isOfflineMode) {
        const res = await SyncEngineService.queueOfflineActivityStatus(
          record.id,
          activityId,
          status,
          user
        );
        if (res.updatedPkg.record.userState) {
          applyUpdatedUserState(res.updatedPkg.record.userState);
        }
        await refreshOfflineMeta();
        return;
      }
      try {
        const nextState = await AIGenerationService.updateActivityState(
          record.id,
          activityId,
          { status },
          user
        );
        applyUpdatedUserState(nextState);
      } catch (err) {
        if (hasDownloadedTrip) {
          const res = await SyncEngineService.queueOfflineActivityStatus(
            record.id,
            activityId,
            status,
            user
          );
          if (res.updatedPkg.record.userState) {
            applyUpdatedUserState(res.updatedPkg.record.userState);
          }
          await refreshOfflineMeta();
          return;
        }
        throw err;
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to update activity progress."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleActivityNoteSave = async (activityId: string, note: string) => {
    if (!record || isMutating) return;
    setActionError(null);
    setIsMutating(true);
    try {
      if (isOfflineMode) {
        const res = await SyncEngineService.queueOfflineActivityNote(
          record.id,
          activityId,
          note,
          user
        );
        if (res.updatedPkg.record.userState) {
          applyUpdatedUserState(res.updatedPkg.record.userState);
        }
        await refreshOfflineMeta();
        return;
      }
      try {
        const nextState = await AIGenerationService.updateActivityState(
          record.id,
          activityId,
          { note },
          user
        );
        applyUpdatedUserState(nextState);
      } catch (err) {
        if (hasDownloadedTrip) {
          const res = await SyncEngineService.queueOfflineActivityNote(
            record.id,
            activityId,
            note,
            user
          );
          if (res.updatedPkg.record.userState) {
            applyUpdatedUserState(res.updatedPkg.record.userState);
          }
          await refreshOfflineMeta();
          return;
        }
        throw err;
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to save note."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handlePackingUpdate = async (operation: PackingUpdateOperation) => {
    if (!record || isMutating) return;
    setActionError(null);
    setIsMutating(true);
    try {
      if (isOfflineMode) {
        const res = await SyncEngineService.queueOfflinePackingUpdate(
          record.id,
          operation,
          user
        );
        if (res.updatedPkg.record.userState) {
          applyUpdatedUserState(res.updatedPkg.record.userState);
        }
        await refreshOfflineMeta();
        return;
      }
      try {
        const nextState = await AIGenerationService.updatePackingState(
          record.id,
          operation,
          user
        );
        applyUpdatedUserState(nextState);
      } catch (err) {
        if (hasDownloadedTrip) {
          const res = await SyncEngineService.queueOfflinePackingUpdate(
            record.id,
            operation,
            user
          );
          if (res.updatedPkg.record.userState) {
            applyUpdatedUserState(res.updatedPkg.record.userState);
          }
          await refreshOfflineMeta();
          return;
        }
        throw err;
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to update packing checklist."
      );
    } finally {
      setIsMutating(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
        edges={["top", "bottom"]}
      >
        <ItineraryTopBar
          title="Trip Details"
          isSaved={false}
          onBack={onBack}
          onToggleSave={() => {}}
          onOpenMenu={() => {}}
        />
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.sm },
            ]}
          >
            Loading itinerary...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isIncomplete =
    !record ||
    !record.itinerary ||
    !Array.isArray(record.itinerary.days) ||
    record.itinerary.days.length === 0;

  if (loadError || isIncomplete) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
        edges={["top", "bottom"]}
      >
        <ItineraryTopBar
          title="Trip Details"
          isSaved={false}
          onBack={onBack}
          onToggleSave={() => {}}
          onOpenMenu={() => {}}
        />
        <View
          style={[
            styles.centerState,
            { padding: spacing.screenPadding, maxWidth: sizes.contentMaxWidth, width: "100%", alignSelf: "center" },
          ]}
        >
          <SurfaceCard style={{ width: "100%", alignItems: "center", gap: spacing.sm }}>
            <AlertCircle size={sizes.icon.lg} color={colors.error} />
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {loadError ? "Unable to Open Itinerary" : "Incomplete Itinerary"}
            </Text>
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, textAlign: "center" },
              ]}
            >
              {loadError?.message ||
                "This itinerary appears incomplete or damaged."}
            </Text>
            <View style={[styles.errorActions, { gap: spacing.xs, width: "100%" }]}>
              <AppButton
                title="Go Back"
                variant="secondary"
                onPress={onBack}
                style={{ flex: 1 }}
              />
              {loadError?.code !== "ITINERARY_NOT_FOUND" &&
                loadError?.code !== "FORBIDDEN" && (
                  <AppButton
                    title="Retry"
                    variant="primary"
                    onPress={() => loadItinerary(false)}
                    iconLeft={
                      <RefreshCw size={sizes.icon.xs} color={colors.onPrimary} />
                    }
                    style={{ flex: 1 }}
                  />
                )}
            </View>
          </SurfaceCard>
        </View>
      </SafeAreaView>
    );
  }

  const userState = getEffectiveUserState(record);
  const title = getEffectiveTripTitle(record);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      <ItineraryTopBar
        title={title}
        isSaved={userState.isSaved}
        isSavingBookmark={isMutating}
        unreadAlertsCount={unreadAlertsCount}
        onBack={onBack}
        onToggleSave={handleToggleSave}
        onAlertsPress={() => setShowAlertsModal(true)}
        onSharePress={() => setShareSheetFormat("link")}
        onOpenMenu={() => setShowMenuModal(true)}
      />

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xl,
          gap: spacing.md,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        {actionError && (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.errorSoft,
                borderRadius: radius.md,
                padding: spacing.sm,
                gap: spacing.xs,
              },
            ]}
          >
            <AlertCircle size={sizes.icon.sm} color={colors.error} />
            <Text style={[typography.caption, { color: colors.error, flex: 1 }]}>
              {actionError}
            </Text>
          </View>
        )}

        <ItineraryHeroAndSummary record={record} />

        {/* Offline Access & Sync Bar */}
        <SurfaceCard style={{ gap: spacing.xs }}>
          {downloadProgress ? (
            <View style={{ gap: 6 }}>
              <View style={styles.offlineBarRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textPrimary, flex: 1 },
                  ]}
                >
                  {downloadProgress.label} ({downloadProgress.percent}%)
                </Text>
                <TouchableOpacity
                  onPress={() => downloadAbortRef.current?.abort()}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel offline download"
                  style={{ padding: 4 }}
                >
                  <X size={16} color={colors.error} />
                </TouchableOpacity>
              </View>
            </View>
          ) : downloadError ? (
            <View style={styles.offlineBarRow}>
              <AlertCircle size={16} color={colors.error} />
              <Text
                style={[typography.caption, { color: colors.error, flex: 1 }]}
              >
                {downloadError}
              </Text>
              <TouchableOpacity
                onPress={handleStartOfflineDownload}
                style={{ paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: colors.primary, fontWeight: "700" },
                  ]}
                >
                  Retry
                </Text>
              </TouchableOpacity>
            </View>
          ) : hasDownloadedTrip ? (
            <View style={{ gap: 6 }}>
              <View style={styles.offlineBarRow}>
                {isOfflineMode ? (
                  <WifiOff size={16} color={colors.warning} />
                ) : (
                  <CheckCircle2 size={16} color={colors.success} />
                )}
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isOfflineMode
                          ? colors.warning
                          : colors.textPrimary,
                      },
                    ]}
                  >
                    {isOfflineMode
                      ? "Offline Mode Active"
                      : "Available Offline"}
                    {offlineOutdated ? " · Update Available" : ""}
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    Last synced{" "}
                    {offlineLastSyncedAt
                      ? offlineLastSyncedAt.slice(0, 16).replace("T", " ")
                      : "recently"}
                    {pendingOpsCount > 0
                      ? ` · ${pendingOpsCount} pending change(s)`
                      : ""}
                  </Text>
                </View>

                {pendingOpsCount > 0 && connectivity.isOnline && (
                  <TouchableOpacity
                    onPress={handleSyncOfflineQueue}
                    disabled={isSyncingNow}
                    style={[
                      styles.offlineChipBtn,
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
                      {isSyncingNow ? "Syncing..." : "Sync Now"}
                    </Text>
                  </TouchableOpacity>
                )}

                {connectivity.isOnline && (
                  <TouchableOpacity
                    onPress={handleStartOfflineDownload}
                    accessibilityRole="button"
                    accessibilityLabel="Refresh offline copy"
                    style={{ padding: 6 }}
                  >
                    <RefreshCw size={16} color={colors.primary} />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => setShowRemoveOfflineConfirm(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Remove offline copy"
                  style={{ padding: 6 }}
                >
                  <Trash2 size={16} color={colors.error} />
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              onPress={handleStartOfflineDownload}
              disabled={!connectivity.isOnline}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Download trip for offline access"
              style={styles.offlineBarRow}
            >
              <Download size={16} color={colors.primary} />
              <Text
                style={[
                  typography.label,
                  { color: colors.primary, flex: 1 },
                ]}
              >
                Download for Offline Access
              </Text>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {connectivity.isOnline ? "Save locally" : "Offline"}
              </Text>
            </TouchableOpacity>
          )}
        </SurfaceCard>

        {/* Compact AI Travel Assistant Entry Trigger */}
        <TouchableOpacity
          onPress={() =>
            setAssistantContext({
              entrySource: "itinerary",
              selectedDayNumber: selectedDay,
            })
          }
          disabled={isOfflineMode}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open RoamAI Travel Assistant"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: colors.aiSoft,
            borderColor: colors.ai,
            borderWidth: 1,
            borderRadius: radius.button,
            paddingHorizontal: spacing.md,
            minHeight: sizes.touchTargetMin,
            opacity: isOfflineMode ? 0.55 : 1,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
            <Sparkles size={sizes.icon.sm} color={colors.ai} />
            <Text style={[typography.label, { color: colors.ai }]} numberOfLines={1}>
              {isOfflineMode
                ? "RoamAI Assistant (Requires Internet)"
                : "Ask RoamAI Assistant or Modify Trip"}
            </Text>
          </View>
          <Text style={[typography.caption, { color: colors.ai, fontWeight: "600" }]}>
            v{record.itineraryVersion ?? 1}
          </Text>
        </TouchableOpacity>

        {/* Internal Tab Bar */}
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.button,
              padding: spacing.xxs,
            },
          ]}
        >
          {INTERNAL_TABS.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${tab.label} tab`}
                style={[
                  styles.tabButton,
                  {
                    minHeight: sizes.touchTargetMin,
                    borderRadius: radius.sm,
                    backgroundColor: selected ? colors.primary : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color: selected ? colors.onPrimary : colors.textSecondary,
                      fontWeight: selected ? "600" : "500",
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === "overview" && (
          <OverviewTabView
            record={record}
            onOpenPackingChecklist={() => setShowPackingModal(true)}
            onOpenTravelConsiderations={() => setShowConsiderationsModal(true)}
          />
        )}

        {activeTab === "itinerary" && (
          <DayItineraryTabView
            record={record}
            selectedDayNumber={selectedDay}
            weatherSnapshot={weatherSnapshot}
            isWeatherLoading={isWeatherLoading}
            isWeatherRefreshing={isWeatherRefreshing}
            isOfflineMode={isOfflineMode}
            onRefreshWeather={handleRefreshWeather}
            onSelectDay={setSelectedDay}
            onSelectActivity={setSelectedActivity}
            onOpenAssistant={(ctx, prefillPrompt) => {
              setAssistantPrefillPrompt(prefillPrompt ?? null);
              setAssistantContext(ctx);
            }}
          />
        )}

        {activeTab === "route" && (
          <RouteTabView
            record={record}
            user={user}
            offlineRouteSnapshot={offlineRouteSnapshot}
            isOfflineMode={isOfflineMode}
            onItineraryUpdated={(updated) => {
              setRecord(updated);
              onRecordUpdated?.(updated);
            }}
            onOpenAssistant={isOfflineMode ? undefined : setAssistantContext}
          />
        )}

        {activeTab === "budget" && (
          <BudgetTabView
            record={record}
            user={user}
            selectedDayNumber={selectedDay}
            offlineFinanceSnapshot={offlineFinanceSnapshot}
            isOfflineMode={isOfflineMode}
            hasDownloadedTrip={hasDownloadedTrip}
            onOfflineFinanceUpdated={(fin) => {
              setOfflineFinanceSnapshot(fin);
              refreshOfflineMeta();
            }}
            onOpenAssistant={isOfflineMode ? undefined : setAssistantContext}
          />
        )}
      </ScrollView>

      {/* Activity Details & Progress Sheet */}
      <ActivityDetailsModal
        visible={Boolean(selectedActivity)}
        activity={selectedActivity}
        status={
          selectedActivity
            ? userState.activityProgress[selectedActivity.id] ?? "pending"
            : "pending"
        }
        note={
          selectedActivity
            ? userState.activityNotes[selectedActivity.id] ?? ""
            : ""
        }
        isSaving={isMutating}
        onClose={() => setSelectedActivity(null)}
        onChangeStatus={handleActivityStatusChange}
        onSaveNote={handleActivityNoteSave}
        onAskAssistant={(act) =>
          setAssistantContext({
            entrySource: "activity",
            selectedDayNumber: selectedDay,
            selectedActivityId: act.id,
            selectedActivityName: act.name,
          })
        }
      />

      {/* Interactive Packing Checklist Sheet */}
      <PackingChecklistModal
        visible={showPackingModal}
        record={record}
        weatherSuggestions={weatherSnapshot?.packingSuggestions}
        isUpdating={isMutating}
        onClose={() => setShowPackingModal(false)}
        onUpdatePacking={handlePackingUpdate}
      />

      {/* Dedicated Travel Considerations Sheet */}
      <TravelConsiderationsModal
        visible={showConsiderationsModal}
        record={record}
        onClose={() => setShowConsiderationsModal(false)}
      />

      {/* Three-Dot Action Menu */}
      <TripMenuModal
        visible={showMenuModal}
        isSaved={userState.isSaved}
        isOfflineDownloaded={hasDownloadedTrip}
        onClose={() => setShowMenuModal(false)}
        onToggleSave={handleToggleSave}
        onPressRename={() => setShowRenameModal(true)}
        onPressDelete={() => setShowDeleteConfirm(true)}
        onPressModifyWithAI={
          isOfflineMode
            ? undefined
            : () =>
                setAssistantContext({
                  entrySource: "itinerary",
                  selectedDayNumber: selectedDay,
                })
        }
        onPressVersionHistory={
          isOfflineMode ? undefined : () => setShowVersionsModal(true)
        }
        onPressShareTrip={() => setShareSheetFormat("link")}
        onPressExportPdf={() => setShareSheetFormat("pdf")}
        onPressOfflineAccess={
          hasDownloadedTrip
            ? () => {
                if (connectivity.isOnline) {
                  handleStartOfflineDownload();
                } else {
                  setShowRemoveOfflineConfirm(true);
                }
              }
            : handleStartOfflineDownload
        }
      />

      {/* Reusable Trip Share, PDF & Native Text Bottom Sheet */}
      {shareSheetFormat && (
        <TripShareSheetModal
          visible
          record={record}
          route={offlineRouteSnapshot}
          finance={offlineFinanceSnapshot}
          localCoverUri={offlineCoverUri}
          isOfflineSnapshot={hasDownloadedTrip}
          isOutdated={offlineOutdated || pendingOpsCount > 0}
          isOnline={connectivity.isOnline}
          user={user}
          initialFormat={shareSheetFormat}
          onClose={() => setShareSheetFormat(null)}
        />
      )}

      {/* Remove Offline Copy Confirmation */}
      <ConfirmDialog
        visible={showRemoveOfflineConfirm}
        title={
          pendingOpsCount > 0
            ? "Discard Unsynchronized Changes?"
            : "Remove Offline Download?"
        }
        message={
          pendingOpsCount > 0
            ? `This trip has ${pendingOpsCount} pending offline edit(s). Removing the offline copy discards them locally without deleting your server trip.`
            : "Remove this trip's offline files from device storage? Your trip remains safely saved in your account."
        }
        confirmLabel={pendingOpsCount > 0 ? "Discard & Remove" : "Remove"}
        confirmVariant="danger"
        onCancel={() => setShowRemoveOfflineConfirm(false)}
        onConfirm={async () => {
          setShowRemoveOfflineConfirm(false);
          await OfflineStorageService.removeDownload(record.id, user, {
            allowDiscardPending: true,
          });
          await refreshOfflineMeta();
        }}
      />

      {/* AI Travel Assistant & Modification Engine */}
      {assistantContext && (
        <AssistantModal
          visible
          record={record}
          initialContext={assistantContext}
          prefillPrompt={assistantPrefillPrompt ?? undefined}
          user={user}
          onClose={() => {
            setAssistantContext(null);
            setAssistantPrefillPrompt(null);
          }}
          onItineraryUpdated={(updated) => {
            setRecord(updated);
            onRecordUpdated?.(updated);
            if (connectivity.isOnline) {
              WeatherApiService.getTripWeather(updated.id, user)
                .then(setWeatherSnapshot)
                .catch(() => {});
            }
          }}
        />
      )}

      {/* Travel Weather Alerts & Notification Preferences Modal */}
      <AlertsCenterModal
        visible={showAlertsModal}
        tripId={record.id}
        user={user}
        onClose={() => setShowAlertsModal(false)}
        onUnreadCountChanged={setUnreadAlertsCount}
        onOpenTripDay={(tId, dayNum) => {
          if (tId === record.id) {
            setActiveTab("itinerary");
            if (dayNum) setSelectedDay(dayNum);
          }
        }}
      />

      {/* Version History Modal */}
      {showVersionsModal && (
        <VersionHistoryModal
          visible
          itineraryId={record.id}
          user={user}
          onClose={() => setShowVersionsModal(false)}
          onRestored={(res) => {
            setRecord(res.itineraryRecord);
            onRecordUpdated?.(res.itineraryRecord);
            setShowVersionsModal(false);
          }}
        />
      )}

      {/* Rename Modal */}
      <RenameTripModal
        visible={showRenameModal}
        currentTitle={title}
        originalTitle={record.itinerary.title}
        isSaving={isMutating}
        onCancel={() => setShowRenameModal(false)}
        onSaveTitle={handleRenameTrip}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        visible={showDeleteConfirm}
        title="Delete Itinerary?"
        message="This will permanently remove this generated itinerary and your activity notes. This action cannot be undone."
        confirmLabel={isMutating ? "Deleting..." : "Delete"}
        confirmVariant="danger"
        onCancel={() => setShowDeleteConfirm(false)}
        onConfirm={handleConfirmDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorActions: {
    flexDirection: "row",
    marginTop: 8,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
  },
  tabBar: {
    flexDirection: "row",
    borderWidth: 1,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  offlineBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  offlineChipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
});
