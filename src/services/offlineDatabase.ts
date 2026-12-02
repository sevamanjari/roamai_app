import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import type {
  OfflineDownloadRecord,
  OfflineTripPackageDTO,
  PendingSyncOperationRecord,
  SyncOperationType,
} from "../types/aiItinerary";

const WEB_TRIPS_KEY_PREFIX = "@roamai_web_offline_trips_v1_";
const WEB_QUEUE_KEY_PREFIX = "@roamai_web_offline_queue_v1_";

interface OfflineTripRow {
  trip_id: string;
  account_id: string;
  title: string;
  destination_label: string;
  itinerary_version: number;
  metadata_version: number;
  budget_version: number;
  downloaded_at: string;
  last_synced_at: string;
  server_updated_at: string;
  is_outdated: number;
  size_bytes: number;
  cover_image_local_uri: string | null;
  record_json: string;
  route_json: string | null;
  finance_json: string;
  summary_json: string;
}

interface PendingOpRow {
  operation_id: string;
  account_id: string;
  trip_id: string;
  op_type: SyncOperationType;
  payload_json: string;
  client_timestamp: string;
  base_itinerary_version: number;
  base_metadata_version: number;
  status: PendingSyncOperationRecord["status"];
  retry_count: number;
  next_retry_at: string | null;
  last_error: string | null;
  conflict_message: string | null;
  server_snapshot_json: string | null;
  created_at: string;
  updated_at: string;
}

const dbHandles = new Map<string, SQLite.SQLiteDatabase>();

/**
 * Ensures each signed-in account gets a protected vault marker in SecureStore (Keychain / Keystore)
 * while keeping auth bearer tokens strictly excluded from ordinary SQLite tables.
 */
async function ensureAccountSecurityVault(accountId: string): Promise<void> {
  if (Platform.OS === "web") return;
  const keyName = `roamai_offline_vault_${accountId.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  try {
    const existing = await SecureStore.getItemAsync(keyName);
    if (!existing) {
      await SecureStore.setItemAsync(keyName, Crypto.randomUUID());
    }
  } catch {
    // Non-fatal fallback if SecureStore is unavailable on a simulator/headless device
  }
}

async function getNativeDb(accountId: string): Promise<SQLite.SQLiteDatabase> {
  const safeName = accountId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const existing = dbHandles.get(safeName);
  if (existing) return existing;

  await ensureAccountSecurityVault(safeName);

  // Isolate each account in its own database file to prevent cross-account leakage.
  const db = await SQLite.openDatabaseAsync(`roamai_offline_${safeName}.db`);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS offline_trips (
      trip_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      title TEXT NOT NULL,
      destination_label TEXT NOT NULL,
      itinerary_version INTEGER NOT NULL,
      metadata_version INTEGER NOT NULL,
      budget_version INTEGER NOT NULL,
      downloaded_at TEXT NOT NULL,
      last_synced_at TEXT NOT NULL,
      server_updated_at TEXT NOT NULL,
      is_outdated INTEGER NOT NULL DEFAULT 0,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      cover_image_local_uri TEXT,
      record_json TEXT NOT NULL,
      route_json TEXT,
      finance_json TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      PRIMARY KEY (account_id, trip_id)
    );
    CREATE TABLE IF NOT EXISTS offline_sync_queue (
      operation_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      trip_id TEXT NOT NULL,
      op_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      client_timestamp TEXT NOT NULL,
      base_itinerary_version INTEGER NOT NULL,
      base_metadata_version INTEGER NOT NULL,
      status TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      last_error TEXT,
      conflict_message TEXT,
      server_snapshot_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (account_id, operation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_offline_queue_trip ON offline_sync_queue (account_id, trip_id, status);
  `);

  dbHandles.set(safeName, db);
  return db;
}

function rowToPackage(row: OfflineTripRow): OfflineTripPackageDTO {
  const record = JSON.parse(row.record_json);
  const route = row.route_json ? JSON.parse(row.route_json) : null;
  const finance = JSON.parse(row.finance_json);
  const summary = JSON.parse(row.summary_json);
  return {
    packageVersion: 1,
    itineraryId: row.trip_id,
    accountId: row.account_id,
    itineraryVersion: row.itinerary_version,
    contentHash: "",
    downloadedAt: row.downloaded_at,
    serverUpdatedAt: row.server_updated_at,
    record,
    route,
    finance,
    summary,
  };
}

function rowToPendingOp(row: PendingOpRow): PendingSyncOperationRecord {
  return {
    operationId: row.operation_id,
    accountId: row.account_id,
    tripId: row.trip_id,
    type: row.op_type,
    payload: JSON.parse(row.payload_json),
    clientTimestamp: row.client_timestamp,
    baseItineraryVersion: row.base_itinerary_version,
    baseMetadataVersion: row.base_metadata_version,
    status: row.status,
    retryCount: row.retry_count,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error,
    conflictMessage: row.conflict_message,
    serverSnapshotJson: row.server_snapshot_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Web fallback storage helpers using AsyncStorage
async function readWebMap<T>(key: string): Promise<Record<string, T>> {
  const raw = await AsyncStorage.getItem(key);
  return raw ? (JSON.parse(raw) as Record<string, T>) : {};
}

async function writeWebMap<T>(key: string, data: Record<string, T>): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(data));
}

export const OfflineDatabase = {
  async closeAccountDatabase(accountId: string): Promise<void> {
    const safeName = accountId.replace(/[^a-zA-Z0-9._-]/g, "_");
    const db = dbHandles.get(safeName);
    if (db) {
      await db.closeAsync().catch(() => {});
      dbHandles.delete(safeName);
    }
  },

  async saveTripPackage(input: {
    accountId: string;
    pkg: OfflineTripPackageDTO;
    sizeBytes: number;
    coverImageLocalUri: string | null;
    lastSyncedAt: string;
    isOutdated?: boolean;
  }): Promise<void> {
    const { accountId, pkg, sizeBytes, coverImageLocalUri, lastSyncedAt, isOutdated = false } = input;
    const title =
      pkg.record.userState?.customTitle?.trim() || pkg.record.itinerary.title;
    const destLabel =
      pkg.record.itinerary.destinationSequence.join(" -> ") || "Custom Trip";
    const metaVer = pkg.record.userState?.metadataVersion ?? 1;
    const budgetVer = pkg.finance.budget.version ?? 1;

    if (Platform.OS === "web") {
      const map = await readWebMap<{
        pkg: OfflineTripPackageDTO;
        sizeBytes: number;
        coverImageLocalUri: string | null;
        lastSyncedAt: string;
        isOutdated: boolean;
      }>(`${WEB_TRIPS_KEY_PREFIX}${accountId}`);
      map[pkg.itineraryId] = {
        pkg,
        sizeBytes,
        coverImageLocalUri,
        lastSyncedAt,
        isOutdated,
      };
      await writeWebMap(`${WEB_TRIPS_KEY_PREFIX}${accountId}`, map);
      return;
    }

    const db = await getNativeDb(accountId);
    const recordJson = JSON.stringify(pkg.record);
    const routeJson = pkg.route ? JSON.stringify(pkg.route) : null;
    const financeJson = JSON.stringify(pkg.finance);
    const summaryJson = JSON.stringify(pkg.summary);

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO offline_trips (
          trip_id, account_id, title, destination_label,
          itinerary_version, metadata_version, budget_version,
          downloaded_at, last_synced_at, server_updated_at,
          is_outdated, size_bytes, cover_image_local_uri,
          record_json, route_json, finance_json, summary_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        pkg.itineraryId,
        accountId,
        title,
        destLabel,
        pkg.itineraryVersion,
        metaVer,
        budgetVer,
        pkg.downloadedAt,
        lastSyncedAt,
        pkg.serverUpdatedAt,
        isOutdated ? 1 : 0,
        sizeBytes,
        coverImageLocalUri,
        recordJson,
        routeJson,
        financeJson,
        summaryJson
      );
    });
  },

  async getTripPackage(
    accountId: string,
    tripId: string
  ): Promise<{
    pkg: OfflineTripPackageDTO;
    lastSyncedAt: string;
    isOutdated: boolean;
    sizeBytes: number;
    coverImageLocalUri: string | null;
  } | null> {
    if (Platform.OS === "web") {
      const map = await readWebMap<{
        pkg: OfflineTripPackageDTO;
        sizeBytes: number;
        coverImageLocalUri: string | null;
        lastSyncedAt: string;
        isOutdated: boolean;
      }>(`${WEB_TRIPS_KEY_PREFIX}${accountId}`);
      return map[tripId] ?? null;
    }

    const db = await getNativeDb(accountId);
    const row = await db.getFirstAsync<OfflineTripRow>(
      `SELECT * FROM offline_trips WHERE account_id = ? AND trip_id = ?`,
      accountId,
      tripId
    );
    if (!row) return null;
    return {
      pkg: rowToPackage(row),
      lastSyncedAt: row.last_synced_at,
      isOutdated: row.is_outdated === 1,
      sizeBytes: row.size_bytes,
      coverImageLocalUri: row.cover_image_local_uri,
    };
  },

  async markTripOutdated(
    accountId: string,
    tripId: string,
    isOutdated: boolean
  ): Promise<void> {
    if (Platform.OS === "web") {
      const map = await readWebMap<{
        pkg: OfflineTripPackageDTO;
        sizeBytes: number;
        coverImageLocalUri: string | null;
        lastSyncedAt: string;
        isOutdated: boolean;
      }>(`${WEB_TRIPS_KEY_PREFIX}${accountId}`);
      if (map[tripId]) {
        map[tripId].isOutdated = isOutdated;
        await writeWebMap(`${WEB_TRIPS_KEY_PREFIX}${accountId}`, map);
      }
      return;
    }

    const db = await getNativeDb(accountId);
    await db.runAsync(
      `UPDATE offline_trips SET is_outdated = ? WHERE account_id = ? AND trip_id = ?`,
      isOutdated ? 1 : 0,
      accountId,
      tripId
    );
  },

  async deleteTripPackage(accountId: string, tripId: string): Promise<void> {
    if (Platform.OS === "web") {
      const map = await readWebMap(`${WEB_TRIPS_KEY_PREFIX}${accountId}`);
      delete map[tripId];
      await writeWebMap(`${WEB_TRIPS_KEY_PREFIX}${accountId}`, map);
      const q = await readWebMap<PendingSyncOperationRecord>(
        `${WEB_QUEUE_KEY_PREFIX}${accountId}`
      );
      Object.keys(q).forEach((opId) => {
        if (q[opId].tripId === tripId) delete q[opId];
      });
      await writeWebMap(`${WEB_QUEUE_KEY_PREFIX}${accountId}`, q);
      return;
    }

    const db = await getNativeDb(accountId);
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `DELETE FROM offline_trips WHERE account_id = ? AND trip_id = ?`,
        accountId,
        tripId
      );
      await db.runAsync(
        `DELETE FROM offline_sync_queue WHERE account_id = ? AND trip_id = ?`,
        accountId,
        tripId
      );
    });
  },

  async listDownloadRecords(accountId: string): Promise<OfflineDownloadRecord[]> {
    const queue = await this.listPendingOperations(accountId);
    const countsByTrip = new Map<string, { pending: number; conflict: number }>();
    for (const op of queue) {
      const entry = countsByTrip.get(op.tripId) ?? { pending: 0, conflict: 0 };
      if (op.status === "conflict") entry.conflict += 1;
      else if (op.status === "pending" || op.status === "syncing" || op.status === "failed") {
        entry.pending += 1;
      }
      countsByTrip.set(op.tripId, entry);
    }

    if (Platform.OS === "web") {
      const map = await readWebMap<{
        pkg: OfflineTripPackageDTO;
        sizeBytes: number;
        coverImageLocalUri: string | null;
        lastSyncedAt: string;
        isOutdated: boolean;
      }>(`${WEB_TRIPS_KEY_PREFIX}${accountId}`);
      return Object.values(map).map((item) => {
        const counts = countsByTrip.get(item.pkg.itineraryId) ?? {
          pending: 0,
          conflict: 0,
        };
        const title =
          item.pkg.record.userState?.customTitle?.trim() ||
          item.pkg.record.itinerary.title;
        return {
          tripId: item.pkg.itineraryId,
          accountId,
          title,
          destinationLabel:
            item.pkg.record.itinerary.destinationSequence.join(" → "),
          itineraryVersion: item.pkg.itineraryVersion,
          metadataVersion: item.pkg.record.userState?.metadataVersion ?? 1,
          budgetVersion: item.pkg.finance.budget.version ?? 1,
          downloadedAt: item.pkg.downloadedAt,
          lastSyncedAt: item.lastSyncedAt,
          serverUpdatedAt: item.pkg.serverUpdatedAt,
          isOutdated: item.isOutdated,
          sizeBytes: item.sizeBytes,
          coverImageLocalUri: item.coverImageLocalUri,
          status:
            counts.conflict > 0
              ? "conflict"
              : counts.pending > 0
                ? "sync_pending"
                : "downloaded",
          pendingOpsCount: counts.pending,
          conflictOpsCount: counts.conflict,
        };
      });
    }

    const db = await getNativeDb(accountId);
    const rows = await db.getAllAsync<OfflineTripRow>(
      `SELECT * FROM offline_trips WHERE account_id = ? ORDER BY downloaded_at DESC`,
      accountId
    );
    return rows.map((row) => {
      const counts = countsByTrip.get(row.trip_id) ?? {
        pending: 0,
        conflict: 0,
      };
      return {
        tripId: row.trip_id,
        accountId: row.account_id,
        title: row.title,
        destinationLabel: row.destination_label.replace(/ -> /g, " → "),
        itineraryVersion: row.itinerary_version,
        metadataVersion: row.metadata_version,
        budgetVersion: row.budget_version,
        downloadedAt: row.downloaded_at,
        lastSyncedAt: row.last_synced_at,
        serverUpdatedAt: row.server_updated_at,
        isOutdated: row.is_outdated === 1,
        sizeBytes: row.size_bytes,
        coverImageLocalUri: row.cover_image_local_uri,
        status:
          counts.conflict > 0
            ? "conflict"
            : counts.pending > 0
              ? "sync_pending"
              : "downloaded",
        pendingOpsCount: counts.pending,
        conflictOpsCount: counts.conflict,
      };
    });
  },

  async enqueueOperation(op: PendingSyncOperationRecord): Promise<void> {
    if (Platform.OS === "web") {
      const map = await readWebMap<PendingSyncOperationRecord>(
        `${WEB_QUEUE_KEY_PREFIX}${op.accountId}`
      );
      map[op.operationId] = op;
      await writeWebMap(`${WEB_QUEUE_KEY_PREFIX}${op.accountId}`, map);
      return;
    }

    const db = await getNativeDb(op.accountId);
    await db.runAsync(
      `INSERT OR REPLACE INTO offline_sync_queue (
        operation_id, account_id, trip_id, op_type, payload_json,
        client_timestamp, base_itinerary_version, base_metadata_version,
        status, retry_count, next_retry_at, last_error,
        conflict_message, server_snapshot_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      op.operationId,
      op.accountId,
      op.tripId,
      op.type,
      JSON.stringify(op.payload),
      op.clientTimestamp,
      op.baseItineraryVersion,
      op.baseMetadataVersion,
      op.status,
      op.retryCount,
      op.nextRetryAt,
      op.lastError,
      op.conflictMessage,
      op.serverSnapshotJson,
      op.createdAt,
      op.updatedAt
    );
  },

  async listPendingOperations(
    accountId: string,
    tripId?: string
  ): Promise<PendingSyncOperationRecord[]> {
    if (Platform.OS === "web") {
      const map = await readWebMap<PendingSyncOperationRecord>(
        `${WEB_QUEUE_KEY_PREFIX}${accountId}`
      );
      return Object.values(map)
        .filter((o) => (!tripId ? true : o.tripId === tripId))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }

    const db = await getNativeDb(accountId);
    const rows = tripId
      ? await db.getAllAsync<PendingOpRow>(
          `SELECT * FROM offline_sync_queue WHERE account_id = ? AND trip_id = ? ORDER BY created_at ASC`,
          accountId,
          tripId
        )
      : await db.getAllAsync<PendingOpRow>(
          `SELECT * FROM offline_sync_queue WHERE account_id = ? ORDER BY created_at ASC`,
          accountId
        );
    return rows.map(rowToPendingOp);
  },

  async updateOperationStatus(
    accountId: string,
    operationId: string,
    patch: {
      status: PendingSyncOperationRecord["status"];
      retryCount?: number;
      nextRetryAt?: string | null;
      lastError?: string | null;
      conflictMessage?: string | null;
      serverSnapshotJson?: string | null;
    }
  ): Promise<void> {
    const now = new Date().toISOString();
    if (Platform.OS === "web") {
      const map = await readWebMap<PendingSyncOperationRecord>(
        `${WEB_QUEUE_KEY_PREFIX}${accountId}`
      );
      if (map[operationId]) {
        map[operationId] = {
          ...map[operationId],
          ...patch,
          updatedAt: now,
        };
        await writeWebMap(`${WEB_QUEUE_KEY_PREFIX}${accountId}`, map);
      }
      return;
    }

    const db = await getNativeDb(accountId);
    await db.runAsync(
      `UPDATE offline_sync_queue
       SET status = ?,
           retry_count = COALESCE(?, retry_count),
           next_retry_at = ?,
           last_error = ?,
           conflict_message = ?,
           server_snapshot_json = ?,
           updated_at = ?
       WHERE account_id = ? AND operation_id = ?`,
      patch.status,
      patch.retryCount ?? null,
      patch.nextRetryAt ?? null,
      patch.lastError ?? null,
      patch.conflictMessage ?? null,
      patch.serverSnapshotJson ?? null,
      now,
      accountId,
      operationId
    );
  },

  async removeOperation(accountId: string, operationId: string): Promise<void> {
    if (Platform.OS === "web") {
      const map = await readWebMap<PendingSyncOperationRecord>(
        `${WEB_QUEUE_KEY_PREFIX}${accountId}`
      );
      delete map[operationId];
      await writeWebMap(`${WEB_QUEUE_KEY_PREFIX}${accountId}`, map);
      return;
    }

    const db = await getNativeDb(accountId);
    await db.runAsync(
      `DELETE FROM offline_sync_queue WHERE account_id = ? AND operation_id = ?`,
      accountId,
      operationId
    );
  },

  /**
   * Permanently removes all local offline SQLite / AsyncStorage rows for a deleted account.
   */
  async purgeAccountLocalData(accountId: string): Promise<void> {
    if (Platform.OS === "web") {
      await AsyncStorage.multiRemove([
        `${WEB_TRIPS_KEY_PREFIX}${accountId}`,
        `${WEB_QUEUE_KEY_PREFIX}${accountId}`,
      ]).catch(() => {});
      return;
    }

    const safeName = accountId.replace(/[^a-zA-Z0-9._-]/g, "_");
    try {
      const db = await getNativeDb(accountId);
      await db.runAsync(
        `DELETE FROM offline_trips WHERE account_id = ?`,
        accountId
      );
      await db.runAsync(
        `DELETE FROM offline_sync_queue WHERE account_id = ?`,
        accountId
      );
    } catch {
      // Ignore if DB does not exist
    } finally {
      await OfflineDatabase.closeAccountDatabase(accountId);
      await SecureStore.deleteItemAsync(
        `roamai_offline_vault_${safeName}`
      ).catch(() => {});
    }
  },
};

