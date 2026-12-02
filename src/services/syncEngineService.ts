import * as Crypto from "expo-crypto";
import type {
  ActivityCompletionStatus,
  OfflineSyncBatchResponseDTO,
  OfflineTripPackageDTO,
  PackingUpdateOperation,
  PendingSyncOperationRecord,
  SyncOperationType,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import {
  applyLocalActivityState,
  applyLocalExpenseCreate,
  applyLocalExpenseDelete,
  applyLocalExpenseUpdate,
  applyLocalPackingOperation,
  computeNextBackoffMs,
  MAX_SYNC_RETRIES,
  validateExpenseInputLocally,
} from "../utils/offlineMutations";
import { backendRequest } from "./backendClient";
import type { ExpenseMutationInput } from "./financeService";
import { getConnectivityStatus } from "./networkMonitor";
import { OfflineDatabase } from "./offlineDatabase";
import { OfflineStorageService } from "./offlineStorageService";
import { getPlannerAccountId } from "./tripDraftService";

async function enqueueOperationWithLocalPackageUpdate(input: {
  user?: AuthUser | null;
  tripId: string;
  type: SyncOperationType;
  payload: Record<string, unknown>;
  mutatePackage: (
    pkg: OfflineTripPackageDTO,
    opId: string,
    nowIso: string
  ) => OfflineTripPackageDTO;
}): Promise<{
  operationId: string;
  updatedPkg: OfflineTripPackageDTO;
}> {
  const accountId = getPlannerAccountId(input.user);
  const existing = await OfflineDatabase.getTripPackage(accountId, input.tripId);
  if (!existing) {
    throw new Error(
      "Trip is not downloaded for offline editing. Connect to the internet or download the trip first."
    );
  }

  const operationId = `op-${Crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const updatedPkg = input.mutatePackage(existing.pkg, operationId, nowIso);

  const opRecord: PendingSyncOperationRecord = {
    operationId,
    accountId,
    tripId: input.tripId,
    type: input.type,
    payload: input.payload,
    clientTimestamp: nowIso,
    baseItineraryVersion: existing.pkg.itineraryVersion,
    baseMetadataVersion: existing.pkg.record.userState?.metadataVersion ?? 1,
    status: "pending",
    retryCount: 0,
    nextRetryAt: null,
    lastError: null,
    conflictMessage: null,
    serverSnapshotJson: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await OfflineDatabase.enqueueOperation(opRecord);
  await OfflineDatabase.saveTripPackage({
    accountId,
    pkg: updatedPkg,
    sizeBytes: existing.sizeBytes,
    coverImageLocalUri: existing.coverImageLocalUri,
    lastSyncedAt: existing.lastSyncedAt,
    isOutdated: existing.isOutdated,
  });

  return { operationId, updatedPkg };
}

export const SyncEngineService = {
  async queueOfflineActivityStatus(
    tripId: string,
    activityId: string,
    status: ActivityCompletionStatus,
    user?: AuthUser | null
  ) {
    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "activity_status",
      payload: { activityId, status },
      mutatePackage: (pkg, _opId, nowIso) =>
        applyLocalActivityState(pkg, activityId, { status }, nowIso),
    });
  },

  async queueOfflineActivityNote(
    tripId: string,
    activityId: string,
    note: string,
    user?: AuthUser | null
  ) {
    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "activity_note",
      payload: { activityId, note },
      mutatePackage: (pkg, _opId, nowIso) =>
        applyLocalActivityState(pkg, activityId, { note }, nowIso),
    });
  },

  async queueOfflinePackingUpdate(
    tripId: string,
    operation: PackingUpdateOperation,
    user?: AuthUser | null
  ) {
    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "packing_update",
      payload: operation as unknown as Record<string, unknown>,
      mutatePackage: (pkg, _opId, nowIso) =>
        applyLocalPackingOperation(pkg, operation, nowIso),
    });
  },

  async queueOfflineExpenseCreate(
    tripId: string,
    input: ExpenseMutationInput,
    user?: AuthUser | null
  ) {
    const accountId = getPlannerAccountId(user);
    const existing = await OfflineDatabase.getTripPackage(accountId, tripId);
    if (!existing) {
      throw new Error("Download this trip before adding expenses offline.");
    }
    const validationErr = validateExpenseInputLocally(
      input,
      existing.pkg.finance,
      existing.pkg.record.itinerary.totalDurationDays
    );
    if (validationErr) {
      throw new Error(validationErr);
    }

    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "expense_create",
      payload: {
        ...input,
      } as unknown as Record<string, unknown>,
      mutatePackage: (pkg, opId, nowIso) =>
        applyLocalExpenseCreate(pkg, input, opId, nowIso),
    });
  },

  async queueOfflineExpenseUpdate(
    tripId: string,
    expenseId: string,
    input: ExpenseMutationInput,
    user?: AuthUser | null
  ) {
    const accountId = getPlannerAccountId(user);
    const existing = await OfflineDatabase.getTripPackage(accountId, tripId);
    if (!existing) {
      throw new Error("Download this trip before editing expenses offline.");
    }
    const validationErr = validateExpenseInputLocally(
      input,
      existing.pkg.finance,
      existing.pkg.record.itinerary.totalDurationDays
    );
    if (validationErr) {
      throw new Error(validationErr);
    }
    const targetExpense = existing.pkg.finance.expenses.find(
      (e) => e.expenseId === expenseId
    );
    const expectedVersion =
      input.expectedVersion ?? targetExpense?.version ?? undefined;

    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "expense_update",
      payload: {
        ...input,
        expenseId,
        ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      } as unknown as Record<string, unknown>,
      mutatePackage: (pkg, _opId, nowIso) =>
        applyLocalExpenseUpdate(pkg, expenseId, input, nowIso),
    });
  },

  async queueOfflineExpenseDelete(
    tripId: string,
    expenseId: string,
    expectedVersion?: number,
    user?: AuthUser | null
  ) {
    return enqueueOperationWithLocalPackageUpdate({
      user,
      tripId,
      type: "expense_delete",
      payload: {
        expenseId,
        ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      },
      mutatePackage: (pkg) => applyLocalExpenseDelete(pkg, expenseId),
    });
  },

  async listQueue(user?: AuthUser | null, tripId?: string) {
    const accountId = getPlannerAccountId(user);
    return OfflineDatabase.listPendingOperations(accountId, tripId);
  },

  async syncPendingOperations(
    user?: AuthUser | null,
    options?: { forceRetry?: boolean; tripId?: string }
  ): Promise<{
    syncedCount: number;
    conflictCount: number;
    rejectedCount: number;
    skippedOffline: boolean;
    refreshedTripIds: string[];
  }> {
    const accountId = getPlannerAccountId(user);
    const net = await getConnectivityStatus();
    if (!net.isOnline) {
      return {
        syncedCount: 0,
        conflictCount: 0,
        rejectedCount: 0,
        skippedOffline: true,
        refreshedTripIds: [],
      };
    }

    const nowMs = Date.now();
    const allOps = await OfflineDatabase.listPendingOperations(
      accountId,
      options?.tripId
    );
    const dueOps = allOps.filter((op) => {
      if (op.status === "conflict" || op.status === "rejected") return false;
      if (!options?.forceRetry) {
        if (op.retryCount >= MAX_SYNC_RETRIES) return false;
        if (op.nextRetryAt && Date.parse(op.nextRetryAt) > nowMs) return false;
      }
      return true;
    });

    if (dueOps.length === 0) {
      return {
        syncedCount: 0,
        conflictCount: allOps.filter((o) => o.status === "conflict").length,
        rejectedCount: allOps.filter((o) => o.status === "rejected").length,
        skippedOffline: false,
        refreshedTripIds: [],
      };
    }

    for (const op of dueOps) {
      await OfflineDatabase.updateOperationStatus(accountId, op.operationId, {
        status: "syncing",
      });
    }

    let syncedCount = 0;
    let conflictCount = 0;
    let rejectedCount = 0;
    const refreshedTrips = new Set<string>();

    // Batch in chunks of 25 operations
    for (let i = 0; i < dueOps.length; i += 25) {
      const batch = dueOps.slice(i, i + 25);
      try {
        const res = await backendRequest<OfflineSyncBatchResponseDTO>(
          "/api/itineraries/offline/sync",
          {
            method: "POST",
            user,
            body: {
              operations: batch.map((op) => ({
                operationId: op.operationId,
                tripId: op.tripId,
                type: op.type,
                clientTimestamp: op.clientTimestamp,
                baseItineraryVersion: op.baseItineraryVersion,
                baseMetadataVersion: op.baseMetadataVersion,
                payload: op.payload,
              })),
            },
          }
        );

        for (const r of res.results) {
          if (r.status === "applied" || r.status === "duplicate") {
            syncedCount += 1;
            await OfflineDatabase.removeOperation(accountId, r.operationId);
          } else if (r.status === "conflict") {
            conflictCount += 1;
            await OfflineDatabase.updateOperationStatus(
              accountId,
              r.operationId,
              {
                status: "conflict",
                conflictMessage:
                  r.message || "Conflict detected with newer server data.",
                serverSnapshotJson: r.serverSnapshot
                  ? JSON.stringify(r.serverSnapshot)
                  : null,
              }
            );
          } else {
            rejectedCount += 1;
            await OfflineDatabase.updateOperationStatus(
              accountId,
              r.operationId,
              {
                status: "rejected",
                lastError: r.message || r.code || "Operation rejected by server.",
              }
            );
          }
        }

        res.refreshedTripIds.forEach((id) => refreshedTrips.add(id));
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Synchronization request failed.";
        for (const op of batch) {
          const nextRetryCount = op.retryCount + 1;
          const backoffMs = computeNextBackoffMs(nextRetryCount);
          const exhausted = nextRetryCount >= MAX_SYNC_RETRIES;
          await OfflineDatabase.updateOperationStatus(
            accountId,
            op.operationId,
            {
              status: exhausted ? "failed" : "pending",
              retryCount: nextRetryCount,
              nextRetryAt: new Date(Date.now() + backoffMs).toISOString(),
              lastError: msg,
            }
          );
        }
      }
    }

    // Refresh downloaded packages cleanly when no remaining pending/conflict ops block them
    for (const tripId of refreshedTrips) {
      const remaining = await OfflineDatabase.listPendingOperations(
        accountId,
        tripId
      );
      if (remaining.length === 0) {
        await OfflineStorageService.downloadTripForOffline(tripId, user).catch(
          () => {}
        );
      }
    }

    return {
      syncedCount,
      conflictCount,
      rejectedCount,
      skippedOffline: false,
      refreshedTripIds: Array.from(refreshedTrips),
    };
  },

  async resolveConflictUseServer(
    user: AuthUser | null | undefined,
    operationId: string,
    tripId: string
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    await OfflineDatabase.removeOperation(accountId, operationId);
    const remaining = await OfflineDatabase.listPendingOperations(
      accountId,
      tripId
    );
    if (remaining.length === 0) {
      await OfflineStorageService.downloadTripForOffline(tripId, user).catch(
        () => {}
      );
    }
  },

  async resolveConflictKeepMine(
    user: AuthUser | null | undefined,
    op: PendingSyncOperationRecord
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    let serverVersion: number | undefined;
    if (op.serverSnapshotJson) {
      try {
        const snap = JSON.parse(op.serverSnapshotJson) as {
          version?: number;
          metadataVersion?: number;
        };
        if (typeof snap.version === "number") serverVersion = snap.version;
      } catch {}
    }

    // Replace old conflicted op with a fresh operationId targeting latest server version
    await OfflineDatabase.removeOperation(accountId, op.operationId);
    const replacementOp: PendingSyncOperationRecord = {
      ...op,
      operationId: `op-${Crypto.randomUUID()}`,
      status: "pending",
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      conflictMessage: null,
      serverSnapshotJson: null,
      payload:
        serverVersion !== undefined
          ? { ...op.payload, expectedVersion: serverVersion }
          : op.payload,
      updatedAt: new Date().toISOString(),
    };
    await OfflineDatabase.enqueueOperation(replacementOp);
    await this.syncPendingOperations(user, {
      forceRetry: true,
      tripId: op.tripId,
    });
  },
};

