import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  ArrowLeft,
  HardDrive,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  AlertTriangle,
  CheckCircle2,
  FileDown,
} from "lucide-react-native";
import SurfaceCard from "../components/SurfaceCard";
import AppButton from "../components/AppButton";
import ConfirmDialog from "../components/plan/ConfirmDialog";
import type {
  OfflineDownloadRecord,
  PendingSyncOperationRecord,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { useConnectivityStatus } from "../services/networkMonitor";
import { OfflineStorageService } from "../services/offlineStorageService";
import { SyncEngineService } from "../services/syncEngineService";
import { PdfExportService } from "../services/pdfExportService";
import { DEFAULT_SHARE_SECTIONS } from "../utils/tripShareBuilders";
import { useTheme } from "../theme";

interface OfflineStorageScreenProps {
  user?: AuthUser | null;
  onBack: () => void;
  onOpenTrip?: (tripId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OfflineStorageScreen({
  user = null,
  onBack,
  onOpenTrip,
}: OfflineStorageScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const connectivity = useConnectivityStatus();

  const [downloads, setDownloads] = useState<OfflineDownloadRecord[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [queueOps, setQueueOps] = useState<PendingSyncOperationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [busyTripId, setBusyTripId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadStorageData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [dl, q] = await Promise.all([
        OfflineStorageService.listDownloads(user),
        SyncEngineService.listQueue(user),
      ]);
      setDownloads(dl.items);
      setTotalBytes(dl.totalBytes);
      setQueueOps(q);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to read offline storage usage."
      );
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    Promise.resolve()
      .then(() => loadStorageData())
      .catch(() => {});
  }, [loadStorageData]);

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await SyncEngineService.syncPendingOperations(user, {
        forceRetry: true,
      });
      if (res.skippedOffline) {
        setErrorMsg("Device appears offline. Connect to synchronize changes.");
      } else {
        setStatusMsg(
          `Synced ${res.syncedCount} operation(s)${res.conflictCount > 0 ? ` · ${res.conflictCount} conflict(s) need attention` : ""}.`
        );
      }
      await loadStorageData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Synchronization failed."
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRefreshTrip = async (tripId: string) => {
    setBusyTripId(tripId);
    setErrorMsg(null);
    try {
      await OfflineStorageService.downloadTripForOffline(tripId, user);
      setStatusMsg("Offline trip refreshed with latest server snapshot.");
      await loadStorageData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to refresh offline trip."
      );
    } finally {
      setBusyTripId(null);
    }
  };

  const handleOfflinePdf = async (item: OfflineDownloadRecord) => {
    setBusyTripId(item.tripId);
    setErrorMsg(null);
    try {
      const stored = await OfflineStorageService.getDownloadedTrip(
        item.tripId,
        user
      );
      if (!stored) throw new Error("Offline trip package missing.");
      const artifact = await PdfExportService.generatePdfFile({
        record: stored.pkg.record,
        format: "detailed",
        selectedSections: DEFAULT_SHARE_SECTIONS,
        route: stored.pkg.route,
        finance: stored.pkg.finance,
        localCoverUri: stored.coverImageLocalUri,
        isOfflineSnapshot: true,
        isOutdated: stored.isOutdated || item.pendingOpsCount > 0,
      });
      await PdfExportService.sharePdf(artifact);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to export offline PDF."
      );
    } finally {
      setBusyTripId(null);
    }
  };

  const handleRemoveTrip = (item: OfflineDownloadRecord) => {
    const hasUnsynced = item.pendingOpsCount > 0 || item.conflictOpsCount > 0;
    setConfirmState({
      title: hasUnsynced
        ? "Discard Unsynchronized Changes?"
        : "Remove Offline Download?",
      message: hasUnsynced
        ? `"${item.title}" has ${item.pendingOpsCount + item.conflictOpsCount} unsynchronized local change(s). Removing the offline copy discards those pending changes locally. Your server trip will NOT be deleted.`
        : `Remove offline files for "${item.title}" (${formatBytes(item.sizeBytes)})? Your trip remains saved in your account.`,
      confirmLabel: hasUnsynced ? "Discard & Remove" : "Remove Offline",
      onConfirm: async () => {
        setConfirmState(null);
        setBusyTripId(item.tripId);
        try {
          await OfflineStorageService.removeDownload(item.tripId, user, {
            allowDiscardPending: true,
          });
          await loadStorageData();
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : "Unable to remove download."
          );
        } finally {
          setBusyTripId(null);
        }
      },
    });
  };

  const handleClearSynced = () => {
    setConfirmState({
      title: "Clear Synchronized Downloads?",
      message:
        "Removes all offline trip copies that have no pending changes. Trips with unsynchronized changes are kept safely, and server trips are never deleted.",
      confirmLabel: "Clear Synced",
      onConfirm: async () => {
        setConfirmState(null);
        const res = await OfflineStorageService.clearSynchronizedDownloads(user);
        setStatusMsg(
          `Removed ${res.removedCount} synced trip(s)${res.skippedPendingCount > 0 ? ` (${res.skippedPendingCount} kept due to pending changes)` : ""}.`
        );
        await loadStorageData();
      },
    });
  };

  const conflictOps = queueOps.filter(
    (o) => o.status === "conflict" || o.status === "rejected"
  );
  const pendingCount = queueOps.filter(
    (o) =>
      o.status === "pending" ||
      o.status === "syncing" ||
      o.status === "failed"
  ).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.topBar,
          {
            minHeight: sizes.headerMinHeight,
            paddingHorizontal: spacing.sm,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to profile"
          style={styles.backBtn}
        >
          <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Offline Storage &amp; Sync
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Downloaded trips, storage usage, and pending sync
          </Text>
        </View>
      </View>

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
        {/* Summary Card */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.rowBetween}>
            <View style={[styles.row, { gap: 8 }]}>
              <HardDrive size={20} color={colors.primary} />
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {formatBytes(totalBytes)} Used
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: connectivity.isOnline
                    ? colors.successSoft
                    : colors.warningSoft,
                  borderRadius: radius.pill,
                },
              ]}
            >
              {connectivity.isOnline ? (
                <Wifi size={13} color={colors.success} />
              ) : (
                <WifiOff size={13} color={colors.warning} />
              )}
              <Text
                style={[
                  typography.caption,
                  {
                    color: connectivity.isOnline
                      ? colors.success
                      : colors.warning,
                    fontWeight: "700",
                  },
                ]}
              >
                {connectivity.isOnline ? "Online" : "Offline Mode"}
              </Text>
            </View>
          </View>

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {downloads.length} downloaded trip
            {downloads.length === 1 ? "" : "s"} · {pendingCount} pending sync ·{" "}
            {conflictOps.length} needing attention. Removing local downloads
            never deletes server trips.
          </Text>

          <View style={[styles.row, { gap: 8 }]}>
            <AppButton
              title={isSyncing ? "Syncing..." : "Sync Pending"}
              onPress={handleSyncNow}
              disabled={isSyncing || pendingCount === 0}
              iconLeft={
                isSyncing ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <RefreshCw size={15} color={colors.onPrimary} />
                )
              }
              style={{ flex: 1 }}
            />
            <AppButton
              title="Clear Synced"
              variant="secondary"
              onPress={handleClearSynced}
              disabled={downloads.length === 0}
              style={{ flex: 1 }}
            />
          </View>
        </SurfaceCard>

        {statusMsg && (
          <SurfaceCard
            style={{
              backgroundColor: colors.successSoft,
              borderColor: colors.success,
            }}
          >
            <View style={[styles.row, { gap: 8 }]}>
              <CheckCircle2 size={16} color={colors.success} />
              <Text style={[typography.caption, { color: colors.success, flex: 1 }]}>
                {statusMsg}
              </Text>
            </View>
          </SurfaceCard>
        )}

        {errorMsg && (
          <SurfaceCard
            style={{
              backgroundColor: colors.errorSoft,
              borderColor: colors.error,
            }}
          >
            <View style={[styles.row, { gap: 8 }]}>
              <AlertTriangle size={16} color={colors.error} />
              <Text style={[typography.caption, { color: colors.error, flex: 1 }]}>
                {errorMsg}
              </Text>
            </View>
          </SurfaceCard>
        )}

        {/* Sync Conflicts / Rejected Items */}
        {conflictOps.length > 0 && (
          <SurfaceCard
            style={{
              borderColor: colors.warning,
              gap: spacing.sm,
            }}
          >
            <Text style={[typography.h3, { color: colors.warning }]}>
              Sync Conflicts &amp; Rejected Operations ({conflictOps.length})
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Choose how to resolve conflicting edits so financial data is never
              silently overwritten.
            </Text>
            {conflictOps.map((op) => (
              <View
                key={op.operationId}
                style={[
                  styles.conflictBox,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    padding: spacing.sm,
                    gap: 6,
                  },
                ]}
              >
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  {op.type.replace(/_/g, " ").toUpperCase()} · {op.status.toUpperCase()}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {op.conflictMessage || op.lastError || "Version conflict detected."}
                </Text>
                <View style={[styles.row, { gap: 8 }]}>
                  <AppButton
                    title={op.status === "rejected" ? "Dismiss" : "Use Server"}
                    variant="secondary"
                    onPress={async () => {
                      await SyncEngineService.resolveConflictUseServer(
                        user,
                        op.operationId,
                        op.tripId
                      );
                      await loadStorageData();
                    }}
                    style={{ flex: 1 }}
                  />
                  {op.status === "conflict" && (
                    <AppButton
                      title="Keep Mine"
                      onPress={async () => {
                        await SyncEngineService.resolveConflictKeepMine(
                          user,
                          op
                        );
                        await loadStorageData();
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              </View>
            ))}
          </SurfaceCard>
        )}

        {/* Downloaded Trips List */}
        {isLoading ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : downloads.length === 0 ? (
          <SurfaceCard style={{ alignItems: "center", gap: spacing.xs }}>
            <HardDrive size={28} color={colors.textMuted} />
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              No Offline Trips Yet
            </Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, textAlign: "center" },
              ]}
            >
              Open any itinerary or tap the three-dot menu in My Trips to
              download a trip package for offline access.
            </Text>
          </SurfaceCard>
        ) : (
          downloads.map((item) => {
            const busy = busyTripId === item.tripId;
            return (
              <SurfaceCard key={item.tripId} style={{ gap: spacing.xs }}>
                <View style={styles.rowBetween}>
                  <TouchableOpacity
                    onPress={() => onOpenTrip?.(item.tripId)}
                    style={{ flex: 1 }}
                  >
                    <Text
                      style={[typography.h3, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {item.destinationLabel}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[typography.label, { color: colors.primary }]}>
                    {formatBytes(item.sizeBytes)}
                  </Text>
                </View>

                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  v{item.itineraryVersion} · Last synced{" "}
                  {item.lastSyncedAt.slice(0, 16).replace("T", " ")}
                  {item.isOutdated ? " · Update available" : ""}
                </Text>

                {(item.pendingOpsCount > 0 || item.conflictOpsCount > 0) && (
                  <Text style={[typography.caption, { color: colors.warning }]}>
                    {item.pendingOpsCount} pending · {item.conflictOpsCount} conflict(s)
                  </Text>
                )}

                <View style={[styles.row, { gap: 8, marginTop: 4 }]}>
                  <TouchableOpacity
                    onPress={() => handleRefreshTrip(item.tripId)}
                    disabled={busy || !connectivity.isOnline}
                    style={[
                      styles.smallBtn,
                      {
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                      },
                    ]}
                  >
                    <RefreshCw size={14} color={colors.primary} />
                    <Text
                      style={[typography.caption, { color: colors.primary }]}
                    >
                      Refresh
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleOfflinePdf(item)}
                    disabled={busy}
                    style={[
                      styles.smallBtn,
                      {
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                      },
                    ]}
                  >
                    <FileDown size={14} color={colors.secondary} />
                    <Text
                      style={[typography.caption, { color: colors.secondary }]}
                    >
                      PDF
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleRemoveTrip(item)}
                    disabled={busy}
                    style={[
                      styles.smallBtn,
                      {
                        borderColor: colors.error,
                        borderRadius: radius.sm,
                      },
                    ]}
                  >
                    <Trash2 size={14} color={colors.error} />
                    <Text style={[typography.caption, { color: colors.error }]}>
                      Remove
                    </Text>
                  </TouchableOpacity>
                </View>
              </SurfaceCard>
            );
          })
        )}
      </ScrollView>

      {confirmState && (
        <ConfirmDialog
          visible
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          confirmVariant="danger"
          onCancel={() => setConfirmState(null)}
          onConfirm={confirmState.onConfirm}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    gap: 8,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  conflictBox: {
    borderWidth: 1,
  },
  smallBtn: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
});
