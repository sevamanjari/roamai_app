import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  Plus,
  Search,
  Archive,
  Briefcase,
  ArrowUpDown,
  X,
  AlertCircle,
  Sparkles,
} from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import SurfaceCard from "../components/SurfaceCard";
import AppButton from "../components/AppButton";
import ConfirmDialog from "../components/plan/ConfirmDialog";
import {
  DraftTripCard,
  GenerationJobCard,
  ManagedTripCard,
} from "../components/trips/TripCard";
import {
  CompleteTripModal,
  DuplicateTripModal,
  EditTripDatesModal,
  SelectCurrentDayModal,
  SimpleRenameModal,
  TripActionMenuModal,
  type TripActionId,
} from "../components/trips/TripManagementDialogs";
import { AIGenerationService } from "../services/aiGenerationService";
import { TripDraftService } from "../services/tripDraftService";
import { TripManagementService } from "../services/tripManagementService";
import { useConnectivityStatus } from "../services/networkMonitor";
import {
  OfflineStorageService,
  type DownloadProgressInfo,
} from "../services/offlineStorageService";
import TripShareSheetModal, {
  type ShareSheetFormat,
} from "../components/sharing/TripShareSheetModal";
import type {
  GenerationJobDTO,
  ItineraryDetailTab,
  ItineraryRouteDTO,
  ManagedTripSummaryDTO,
  OfflineDownloadRecord,
  StoredItineraryDTO,
  TravelStatisticsDTO,
  TripFilterCategory,
  TripFinanceSnapshotDTO,
  TripSortOption,
} from "../types/aiItinerary";
import type { AuthUser, PlanAIRouteParams } from "../types/navigation";
import type { TripDraftRecord } from "../types/tripPlanning";
import {
  filterAndSortDrafts,
  getClientTimezone,
} from "../utils/tripLifecycleHelpers";
import { useTheme } from "../theme";

const MAIN_FILTERS: { key: TripFilterCategory; label: string }[] = [
  { key: "all", label: "All" },
  { key: "upcoming", label: "Upcoming" },
  { key: "ongoing", label: "Ongoing" },
  { key: "drafts", label: "Drafts" },
  { key: "completed", label: "Completed" },
  { key: "saved", label: "Saved" },
];

const SORT_OPTIONS: { key: TripSortOption; label: string }[] = [
  { key: "updated_desc", label: "Updated" },
  { key: "departure_asc", label: "Departure" },
  { key: "created_desc", label: "Created" },
  { key: "completed_desc", label: "Completed" },
];

interface MyTripsScreenProps {
  user?: AuthUser | null;
  onOpenPlanAI: (params?: PlanAIRouteParams) => void;
  onOpenItinerary: (
    itineraryId: string,
    targetDay?: number,
    targetTab?: ItineraryDetailTab
  ) => void;
  onTripsChanged?: () => void;
}

export default function MyTripsScreen({
  user = null,
  onOpenPlanAI,
  onOpenItinerary,
  onTripsChanged,
}: MyTripsScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const timezone = getClientTimezone();

  const [filter, setFilter] = useState<TripFilterCategory>("all");
  const [sort, setSort] = useState<TripSortOption>("updated_desc");
  const [search, setSearch] = useState("");
  const [showSortStrip, setShowSortStrip] = useState(false);

  const [items, setItems] = useState<ManagedTripSummaryDTO[]>([]);
  const [stats, setStats] = useState<TravelStatisticsDTO | null>(null);
  const [jobs, setJobs] = useState<GenerationJobDTO[]>([]);
  const [drafts, setDrafts] = useState<TripDraftRecord[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal & confirmation targets
  const [menuTrip, setMenuTrip] = useState<ManagedTripSummaryDTO | null>(null);
  const [menuDraft, setMenuDraft] = useState<TripDraftRecord | null>(null);
  const [editingDatesTrip, setEditingDatesTrip] =
    useState<ManagedTripSummaryDTO | null>(null);
  const [duplicatingTrip, setDuplicatingTrip] =
    useState<ManagedTripSummaryDTO | null>(null);
  const [completingTrip, setCompletingTrip] =
    useState<ManagedTripSummaryDTO | null>(null);
  const [selectingDayTrip, setSelectingDayTrip] =
    useState<ManagedTripSummaryDTO | null>(null);
  const [renamingTarget, setRenamingTarget] = useState<{
    kind: "trip" | "draft";
    id: string;
    currentTitle: string;
  } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const connectivity = useConnectivityStatus();
  const [downloadedRecords, setDownloadedRecords] = useState<
    Record<string, OfflineDownloadRecord>
  >({});
  const [downloadingTripId, setDownloadingTripId] = useState<string | null>(
    null
  );
  const [downloadProgress, setDownloadProgress] =
    useState<DownloadProgressInfo | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [shareSheetState, setShareSheetState] = useState<{
    record: StoredItineraryDTO;
    route?: ItineraryRouteDTO | null;
    finance?: TripFinanceSnapshotDTO | null;
    localCoverUri?: string | null;
    isOfflineSnapshot: boolean;
    isOutdated: boolean;
    format: ShareSheetFormat;
  } | null>(null);

  const refreshDownloadedMap = useCallback(async () => {
    try {
      const dl = await OfflineStorageService.listDownloads(user);
      const next: Record<string, OfflineDownloadRecord> = {};
      for (const item of dl.items) {
        next[item.tripId] = item;
      }
      setDownloadedRecords(next);
    } catch {
      // Non-fatal
    }
  }, [user]);

  const loadData = useCallback(
    async (options?: { nextPage?: number; silent?: boolean }) => {
      const targetPage = options?.nextPage ?? 1;
      const isNextPage = targetPage > 1;
      if (!isNextPage && !options?.silent) setIsLoading(true);
      if (isNextPage) setIsLoadingMore(true);
      setErrorMsg(null);
      refreshDownloadedMap().catch(() => {});

      try {
        const [hubRes, jobList, draftList] = await Promise.all([
          TripManagementService.getTripsHub({
            filter,
            sort,
            search,
            page: targetPage,
            limit: 15,
            timezone,
            user,
          }),
          targetPage === 1
            ? TripManagementService.listGenerationJobs(user).catch(() => [])
            : Promise.resolve(null),
          targetPage === 1
            ? TripDraftService.listDrafts(user).catch(() => [])
            : Promise.resolve(null),
        ]);

        setItems((prev) =>
          isNextPage ? [...prev, ...hubRes.items] : hubRes.items
        );
        setStats(hubRes.stats);
        setPage(hubRes.page);
        setHasMore(hubRes.hasMore);
        if (jobList) setJobs(jobList);
        if (draftList) setDrafts(draftList);
      } catch (err) {
        // Fallback seamlessly to downloaded offline trip summaries when offline
        try {
          const dl = await OfflineStorageService.listDownloads(user);
          const offlineSummaries: ManagedTripSummaryDTO[] = [];
          for (const entry of dl.items) {
            const full = await OfflineStorageService.getDownloadedTrip(
              entry.tripId,
              user
            );
            if (full) offlineSummaries.push(full.pkg.summary);
          }
          if (offlineSummaries.length > 0) {
            const q = search.trim().toLowerCase();
            const filtered = offlineSummaries.filter((t) => {
              if (q) {
                const hay = `${t.title} ${t.destinations.join(" ")}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              if (filter === "saved") return t.isSaved;
              if (filter === "archived") return t.isArchived;
              if (t.isArchived) return false;
              if (filter === "upcoming") return t.isUpcoming;
              if (filter === "ongoing") return t.lifecycleStatus === "ongoing";
              if (filter === "completed") return t.lifecycleStatus === "completed";
              return true;
            });
            setItems(filtered);
            setErrorMsg(
              "Offline mode: showing downloaded trips stored on this device."
            );
          } else {
            setErrorMsg(
              err instanceof Error
                ? err.message
                : "Unable to load your trips. Pull down to retry."
            );
          }
        } catch {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Unable to load your trips. Pull down to retry."
          );
        }
        // Always load isolated local drafts even if backend is offline
        TripDraftService.listDrafts(user, { syncBackend: false })
          .then(setDrafts)
          .catch(() => {});
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        setIsLoadingMore(false);
      }
    },
    [filter, refreshDownloadedMap, search, sort, timezone, user]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData({ nextPage: 1 }).catch(() => {});
    }, search ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadData, search]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadData({ nextPage: 1, silent: true }).catch(() => {});
    onTripsChanged?.();
  };

  const runMutation = async (fn: () => Promise<void>) => {
    setIsMutating(true);
    setErrorMsg(null);
    try {
      await fn();
      await loadData({ nextPage: 1, silent: true });
      onTripsChanged?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not complete action."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleToggleSave = (trip: ManagedTripSummaryDTO) => {
    runMutation(async () => {
      await AIGenerationService.updateItineraryMetadata(
        trip.id,
        { isSaved: !trip.isSaved },
        user
      );
    });
  };

  const handleStartTripConfirmed = (trip: ManagedTripSummaryDTO) => {
    setConfirmTarget({
      title: "Start Journey?",
      message: `Move "${trip.title}" to Ongoing so you can track daily progress from My Trips and Home.`,
      confirmLabel: "Start Journey",
      onConfirm: async () => {
        setConfirmTarget(null);
        await runMutation(async () => {
          await TripManagementService.transitionLifecycle(
            trip.id,
            { action: "start", timezone },
            user
          );
        });
      },
    });
  };

  const handleTripAction = (trip: ManagedTripSummaryDTO, action: TripActionId) => {
    switch (action) {
      case "view":
        onOpenItinerary(trip.id);
        return;
      case "continue":
        onOpenItinerary(
          trip.id,
          trip.ongoingSummary?.currentDayNumber ?? 1,
          "itinerary"
        );
        return;
      case "start":
        handleStartTripConfirmed(trip);
        return;
      case "select_day":
        setSelectingDayTrip(trip);
        return;
      case "complete":
        setCompletingTrip(trip);
        return;
      case "reopen_planned":
        setConfirmTarget({
          title: "Reopen Trip?",
          message: `Move "${trip.title}" back to Planned status? Your recorded expenses and notes remain preserved.`,
          confirmLabel: "Reopen Trip",
          onConfirm: async () => {
            setConfirmTarget(null);
            await runMutation(async () => {
              await TripManagementService.transitionLifecycle(
                trip.id,
                { action: "reopen_planned", timezone },
                user
              );
            });
          },
        });
        return;
      case "cancel":
        setConfirmTarget({
          title: "Cancel Trip?",
          message: `Mark "${trip.title}" as Cancelled? All itinerary versions and recorded expenses will remain preserved.`,
          confirmLabel: "Cancel Trip",
          danger: true,
          onConfirm: async () => {
            setConfirmTarget(null);
            await runMutation(async () => {
              await TripManagementService.transitionLifecycle(
                trip.id,
                { action: "cancel", timezone },
                user
              );
            });
          },
        });
        return;
      case "edit_dates":
        setEditingDatesTrip(trip);
        return;
      case "rename":
        setRenamingTarget({
          kind: "trip",
          id: trip.id,
          currentTitle: trip.title,
        });
        return;
      case "toggle_save":
        handleToggleSave(trip);
        return;
      case "duplicate":
        setDuplicatingTrip(trip);
        return;
      case "share_trip":
      case "export_pdf": {
        const fmt: ShareSheetFormat = action === "export_pdf" ? "pdf" : "link";
        (async () => {
          const dl = await OfflineStorageService.getDownloadedTrip(
            trip.id,
            user
          ).catch(() => null);
          try {
            const fullRecord = connectivity.isOnline
              ? await AIGenerationService.getItineraryById(trip.id, user)
              : null;
            const recToUse = fullRecord ?? dl?.pkg.record ?? null;
            if (!recToUse) {
              setErrorMsg(
                "Download this trip or reconnect to the internet to share it."
              );
              return;
            }
            setShareSheetState({
              record: recToUse,
              route: dl?.pkg.route ?? null,
              finance: dl?.pkg.finance ?? null,
              localCoverUri: dl?.coverImageLocalUri ?? null,
              isOfflineSnapshot: Boolean(dl),
              isOutdated: Boolean(dl?.isOutdated),
              format: fmt,
            });
          } catch (err) {
            if (dl?.pkg.record) {
              setShareSheetState({
                record: dl.pkg.record,
                route: dl.pkg.route ?? null,
                finance: dl.pkg.finance ?? null,
                localCoverUri: dl.coverImageLocalUri ?? null,
                isOfflineSnapshot: true,
                isOutdated: dl.isOutdated,
                format: fmt,
              });
            } else {
              setErrorMsg(
                err instanceof Error ? err.message : "Unable to load trip for sharing."
              );
            }
          }
        })();
        return;
      }
      case "offline_download": {
        const existingDl = downloadedRecords[trip.id];
        if (existingDl) {
          const hasPending =
            existingDl.pendingOpsCount > 0 || existingDl.conflictOpsCount > 0;
          setConfirmTarget({
            title: hasPending
              ? "Discard Unsynchronized Offline Changes?"
              : "Remove Offline Download?",
            message: hasPending
              ? `"${trip.title}" has unsynchronized local changes. Removing the offline copy discards those local edits without deleting your server trip.`
              : `Remove the offline copy of "${trip.title}" from this device? Your trip remains stored in your account.`,
            confirmLabel: hasPending ? "Discard & Remove" : "Remove Offline",
            danger: true,
            onConfirm: async () => {
              setConfirmTarget(null);
              await OfflineStorageService.removeDownload(trip.id, user, {
                allowDiscardPending: true,
              });
              await refreshDownloadedMap();
            },
          });
          return;
        }
        downloadAbortRef.current?.abort();
        const ctrl = new AbortController();
        downloadAbortRef.current = ctrl;
        setDownloadingTripId(trip.id);
        setDownloadProgress({
          stage: "fetching",
          percent: 15,
          label: `Downloading "${trip.title}"...`,
        });
        OfflineStorageService.downloadTripForOffline(trip.id, user, {
          signal: ctrl.signal,
          onProgress: setDownloadProgress,
        })
          .then(async () => {
            setDownloadingTripId(null);
            setDownloadProgress(null);
            await refreshDownloadedMap();
          })
          .catch((err) => {
            setDownloadingTripId(null);
            setDownloadProgress(null);
            if (!(err instanceof Error && err.message === "Download cancelled.")) {
              setErrorMsg(
                err instanceof Error ? err.message : "Offline download failed."
              );
            }
          });
        return;
      }
      case "archive":
        runMutation(async () => {
          await TripManagementService.setArchived(trip.id, true, user);
        });
        return;
      case "restore_archive":
        runMutation(async () => {
          await TripManagementService.setArchived(trip.id, false, user);
        });
        return;
      case "delete":
        setConfirmTarget({
          title: "Delete Trip Permanently?",
          message: `Deleting "${trip.title}" permanently removes the itinerary, version history, assistant chats, and trip expenses. Pending generation jobs for it will be cancelled.`,
          confirmLabel: "Delete",
          danger: true,
          onConfirm: async () => {
            setConfirmTarget(null);
            await runMutation(async () => {
              await AIGenerationService.deleteItinerary(trip.id, user);
            });
          },
        });
        return;
    }
  };

  const handleDraftAction = (
    draft: TripDraftRecord,
    action: "resume" | "rename" | "delete"
  ) => {
    if (action === "resume") {
      onOpenPlanAI({ mode: "planner", tripId: draft.id, resumeDraft: true });
      return;
    }
    if (action === "rename") {
      setRenamingTarget({
        kind: "draft",
        id: draft.id,
        currentTitle: draft.title || "",
      });
      return;
    }
    setConfirmTarget({
      title: "Delete Draft?",
      message: "This removes your unfinished draft from this account permanently.",
      confirmLabel: "Delete Draft",
      danger: true,
      onConfirm: async () => {
        setConfirmTarget(null);
        await runMutation(async () => {
          await TripDraftService.deleteDraft(user, draft.id);
        });
      },
    });
  };

  const visibleDrafts =
    filter === "all" || filter === "drafts"
      ? filterAndSortDrafts(drafts, search)
      : [];

  const visibleJobs = filter === "all" ? jobs : [];
  const isArchiveView = filter === "archived";
  const hasAnyContent =
    visibleJobs.length > 0 || visibleDrafts.length > 0 || items.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={isArchiveView ? "Archived Trips" : "My Trips"}
        subtitle={
          isArchiveView
            ? "Restore archived plans or manage records"
            : stats
              ? `${stats.totalTrips} active · ${stats.completedCount} completed`
              : "Manage upcoming, ongoing and draft journeys"
        }
        rightElement={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TouchableOpacity
              onPress={() => setFilter(isArchiveView ? "all" : "archived")}
              accessibilityRole="button"
              accessibilityLabel={
                isArchiveView ? "Back to active trips" : "View archived trips"
              }
              style={{
                width: 40,
                height: 40,
                borderRadius: radius.sm,
                backgroundColor: isArchiveView
                  ? colors.primary
                  : colors.surfaceMuted,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Archive
                size={18}
                color={isArchiveView ? colors.onPrimary : colors.textPrimary}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onOpenPlanAI({ mode: "planner", forceNewDraft: true })}
              accessibilityRole="button"
              accessibilityLabel="Create new trip"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                height: 40,
                paddingHorizontal: 12,
                borderRadius: radius.button,
                backgroundColor: colors.primary,
              }}
            >
              <Plus size={16} color={colors.onPrimary} />
              <Text style={[typography.label, { color: colors.onPrimary }]}>
                New
              </Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Compact Search & Sort Bar */}
      <View
        style={{
          paddingHorizontal: spacing.screenPadding,
          paddingTop: spacing.xs,
          gap: spacing.xs,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <View style={{ flexDirection: "row", gap: spacing.xs }}>
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.button,
                paddingHorizontal: spacing.sm,
              },
            ]}
          >
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search title, destination, region..."
              placeholderTextColor={colors.textMuted}
              style={[
                typography.bodySm,
                { flex: 1, color: colors.textPrimary, paddingVertical: 8 },
              ]}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch("")}>
                <X size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            onPress={() => setShowSortStrip((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel="Sort trips"
            style={{
              width: 44,
              height: 44,
              borderRadius: radius.button,
              borderWidth: 1,
              borderColor: showSortStrip ? colors.primary : colors.border,
              backgroundColor: showSortStrip ? colors.primarySoft : colors.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ArrowUpDown
              size={17}
              color={showSortStrip ? colors.primary : colors.textSecondary}
            />
          </TouchableOpacity>
        </View>

        {showSortStrip && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
          >
            {SORT_OPTIONS.map((opt) => {
              const selected = sort === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setSort(opt.key)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: radius.pill,
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                  }}
                >
                  <Text
                    style={[
                      typography.caption,
                      {
                        color: selected ? colors.onPrimary : colors.textSecondary,
                        fontWeight: "600",
                      },
                    ]}
                  >
                    Sort: {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Horizontally Scrollable Trip Filters */}
        {!isArchiveView && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
          >
            {MAIN_FILTERS.map((tab) => {
              const active = filter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => setFilter(tab.key)}
                  activeOpacity={0.75}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={{
                    minHeight: 38,
                    paddingHorizontal: 14,
                    borderRadius: radius.pill,
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={[
                      typography.label,
                      { color: active ? colors.onPrimary : colors.textSecondary },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Main Content List */}
      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xl,
          gap: spacing.md,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {downloadProgress && downloadingTripId && (
          <SurfaceCard style={{ gap: 6 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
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
                style={{ padding: 4 }}
              >
                <X size={16} color={colors.error} />
              </TouchableOpacity>
            </View>
          </SurfaceCard>
        )}

        {errorMsg && (
          <SurfaceCard
            style={{
              backgroundColor: colors.errorSoft,
              borderColor: colors.error,
              gap: spacing.xs,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <AlertCircle size={16} color={colors.error} />
              <Text style={[typography.caption, { color: colors.error, flex: 1 }]}>
                {errorMsg}
              </Text>
            </View>
            <AppButton
              title="Retry"
              variant="secondary"
              onPress={() => loadData({ nextPage: 1 })}
            />
          </SurfaceCard>
        )}

        {/* Loading Skeleton */}
        {isLoading ? (
          <View style={{ gap: spacing.sm }}>
            {[1, 2].map((idx) => (
              <SurfaceCard
                key={idx}
                style={{ paddingVertical: spacing.lg, alignItems: "center" }}
              >
                <ActivityIndicator color={colors.primary} />
              </SurfaceCard>
            ))}
          </View>
        ) : !hasAnyContent ? (
          <SurfaceCard style={{ alignItems: "center", paddingVertical: spacing.xl, gap: spacing.sm }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: radius.pill,
                backgroundColor: colors.primarySoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {isArchiveView ? (
                <Archive size={26} color={colors.primary} />
              ) : (
                <Briefcase size={26} color={colors.primary} />
              )}
            </View>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {search
                ? "No Matching Trips"
                : isArchiveView
                  ? "No Archived Trips"
                  : filter === "drafts"
                    ? "No Unfinished Drafts"
                    : filter === "ongoing"
                      ? "No Ongoing Journey"
                      : filter === "completed"
                        ? "No Completed Trips Yet"
                        : filter === "saved"
                          ? "No Saved Trips"
                          : filter === "upcoming"
                            ? "No Upcoming Trips"
                            : "No Trips Planned Yet"}
            </Text>
            <Text
              style={[
                typography.bodySm,
                { color: colors.textSecondary, textAlign: "center" },
              ]}
            >
              {search
                ? "Try clearing your search or switching filters."
                : isArchiveView
                  ? "Trips you archive remain safely stored here."
                  : "Start a new trip with RoamAI to generate a tailored itinerary."}
            </Text>
            {!isArchiveView && (
              <AppButton
                title="Create New Trip"
                variant="primary"
                iconLeft={<Sparkles size={16} color={colors.onPrimary} />}
                onPress={() =>
                  onOpenPlanAI({ mode: "planner", forceNewDraft: true })
                }
              />
            )}
          </SurfaceCard>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {/* Pending / Failed Generation Jobs */}
            {visibleJobs.map((job) => (
              <GenerationJobCard
                key={job.jobId}
                job={job}
                isBusy={isMutating}
                onTrack={(j) =>
                  onOpenPlanAI({ mode: "planner", resumeJobId: j.jobId })
                }
                onRetry={(j) =>
                  runMutation(async () => {
                    await AIGenerationService.retryJob(j.jobId, user);
                    onOpenPlanAI({ mode: "planner", resumeJobId: j.jobId });
                  })
                }
                onCancelOrDismiss={(j) =>
                  runMutation(async () => {
                    await TripManagementService.cancelOrRemoveJob(j.jobId, user);
                  })
                }
              />
            ))}

            {/* Managed Itineraries (Ongoing prioritized first on 'all') */}
            {items.map((trip) => {
              const dl = downloadedRecords[trip.id];
              return (
                <ManagedTripCard
                  key={trip.id}
                  trip={trip}
                  isOfflineAvailable={Boolean(dl)}
                  hasPendingSync={
                    Boolean(dl && (dl.pendingOpsCount > 0 || dl.conflictOpsCount > 0))
                  }
                  onPressOpen={(t, targetDay) =>
                    onOpenItinerary(
                      t.id,
                      targetDay,
                      t.lifecycleStatus === "ongoing" ? "itinerary" : "overview"
                    )
                  }
                  onToggleSave={handleToggleSave}
                  onOpenMenu={setMenuTrip}
                  onConfirmStart={handleStartTripConfirmed}
                  onConfirmComplete={setCompletingTrip}
                  onChangeDay={setSelectingDayTrip}
                />
              );
            })}

            {/* Unfinished Account-Isolated Drafts */}
            {visibleDrafts.map((draft) => (
              <DraftTripCard
                key={draft.id}
                draft={draft}
                onResume={(d) =>
                  onOpenPlanAI({
                    mode: "planner",
                    tripId: d.id,
                    resumeDraft: true,
                  })
                }
                onOpenMenu={setMenuDraft}
              />
            ))}

            {/* Pagination Load More */}
            {hasMore && (
              <AppButton
                title={isLoadingMore ? "Loading..." : "Load More Trips"}
                variant="outline"
                disabled={isLoadingMore}
                onPress={() => loadData({ nextPage: page + 1 })}
              />
            )}
          </View>
        )}
      </ScrollView>

      {/* Contextual Action Sheet */}
      <TripActionMenuModal
        visible={Boolean(menuTrip || menuDraft)}
        trip={menuTrip}
        draft={menuDraft}
        isOfflineDownloaded={Boolean(menuTrip && downloadedRecords[menuTrip.id])}
        onClose={() => {
          setMenuTrip(null);
          setMenuDraft(null);
        }}
        onSelectTripAction={handleTripAction}
        onSelectDraftAction={handleDraftAction}
      />

      {shareSheetState && (
        <TripShareSheetModal
          visible
          record={shareSheetState.record}
          route={shareSheetState.route}
          finance={shareSheetState.finance}
          localCoverUri={shareSheetState.localCoverUri}
          isOfflineSnapshot={shareSheetState.isOfflineSnapshot}
          isOutdated={shareSheetState.isOutdated}
          isOnline={connectivity.isOnline}
          user={user}
          initialFormat={shareSheetState.format}
          onClose={() => setShareSheetState(null)}
        />
      )}

      {editingDatesTrip && (
        <EditTripDatesModal
          visible
          trip={editingDatesTrip}
          isSaving={isMutating}
          onClose={() => setEditingDatesTrip(null)}
          onSubmit={async (payload) => {
            const target = editingDatesTrip;
            setEditingDatesTrip(null);
            await runMutation(async () => {
              await TripManagementService.editDates(
                target.id,
                {
                  ...payload,
                  timezone,
                  expectedVersion: target.itineraryVersion,
                },
                user
              );
            });
          }}
        />
      )}

      {duplicatingTrip && (
        <DuplicateTripModal
          visible
          trip={duplicatingTrip}
          isSubmitting={isMutating}
          onClose={() => setDuplicatingTrip(null)}
          onConfirm={async (payload) => {
            const target = duplicatingTrip;
            setDuplicatingTrip(null);
            await runMutation(async () => {
              await TripManagementService.duplicateTrip(target.id, payload, user);
            });
          }}
        />
      )}

      {completingTrip && (
        <CompleteTripModal
          visible
          trip={completingTrip}
          isSubmitting={isMutating}
          onClose={() => setCompletingTrip(null)}
          onConfirm={async (visitedDestinations) => {
            const target = completingTrip;
            setCompletingTrip(null);
            await runMutation(async () => {
              await TripManagementService.transitionLifecycle(
                target.id,
                {
                  action: "complete",
                  timezone,
                  visitedDestinations,
                },
                user
              );
            });
          }}
        />
      )}

      {selectingDayTrip && (
        <SelectCurrentDayModal
          visible
          trip={selectingDayTrip}
          isSubmitting={isMutating}
          onClose={() => setSelectingDayTrip(null)}
          onSelectDay={async (dayNumber) => {
            const target = selectingDayTrip;
            setSelectingDayTrip(null);
            await runMutation(async () => {
              await TripManagementService.transitionLifecycle(
                target.id,
                {
                  action: "select_day",
                  selectedDay: dayNumber,
                  timezone,
                },
                user
              );
            });
          }}
        />
      )}

      {renamingTarget && (
        <SimpleRenameModal
          visible
          titleLabel={
            renamingTarget.kind === "draft" ? "Rename Draft" : "Rename Trip"
          }
          initialValue={renamingTarget.currentTitle}
          isSaving={isMutating}
          onClose={() => setRenamingTarget(null)}
          onSave={async (nextName) => {
            const target = renamingTarget;
            setRenamingTarget(null);
            await runMutation(async () => {
              if (target.kind === "draft") {
                await TripDraftService.renameDraft(user, target.id, nextName);
              } else {
                await AIGenerationService.updateItineraryMetadata(
                  target.id,
                  { customTitle: nextName },
                  user
                );
              }
            });
          }}
        />
      )}

      {confirmTarget && (
        <ConfirmDialog
          visible
          title={confirmTarget.title}
          message={confirmTarget.message}
          confirmLabel={confirmTarget.confirmLabel}
          confirmVariant={confirmTarget.danger ? "danger" : "primary"}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={confirmTarget.onConfirm}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    minHeight: 44,
  },
});
