import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import type {
  OfflineDownloadRecord,
  OfflineTripPackageDTO,
  TripVersionCheckDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { resolveItineraryCoverImage } from "../utils/itineraryHelpers";
import { backendRequest } from "./backendClient";
import { OfflineDatabase } from "./offlineDatabase";
import { getPlannerAccountId } from "./tripDraftService";

const MIN_REQUIRED_BUFFER_BYTES = 5 * 1024 * 1024; // Reserve 5 MB safety buffer

export interface DownloadProgressInfo {
  stage: "fetching" | "assets" | "committing" | "completed";
  percent: number;
  label: string;
}

function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
  }
  return bytes;
}

function getTripAssetDir(accountId: string, tripId: string): Directory {
  const safeAcc = accountId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const safeTrip = tripId.replace(/[^a-zA-Z0-9._-]/g, "_");
  return new Directory(Paths.document, "roamai_offline", safeAcc, safeTrip);
}

function cleanupTripFiles(accountId: string, tripId: string): void {
  if (Platform.OS === "web") return;
  try {
    const dir = getTripAssetDir(accountId, tripId);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal cleanup
  }
}

export const OfflineStorageService = {
  async downloadTripForOffline(
    tripId: string,
    user?: AuthUser | null,
    options?: {
      signal?: AbortSignal;
      onProgress?: (progress: DownloadProgressInfo) => void;
    }
  ): Promise<OfflineDownloadRecord> {
    const accountId = getPlannerAccountId(user);
    const { signal, onProgress } = options ?? {};

    if (signal?.aborted) {
      throw new Error("Download cancelled.");
    }

    onProgress?.({
      stage: "fetching",
      percent: 20,
      label: "Downloading itinerary, route summary, and budget...",
    });

    const pkg = await backendRequest<OfflineTripPackageDTO>(
      `/api/itineraries/${encodeURIComponent(tripId)}/offline-package`,
      { method: "GET", user, signal }
    );

    if (signal?.aborted) {
      throw new Error("Download cancelled.");
    }

    const serializedSize =
      utf8ByteLength(JSON.stringify(pkg.record)) +
      utf8ByteLength(JSON.stringify(pkg.finance)) +
      utf8ByteLength(JSON.stringify(pkg.summary)) +
      (pkg.route ? utf8ByteLength(JSON.stringify(pkg.route)) : 0);

    // Check available device storage before writing assets & SQLite row
    if (Platform.OS !== "web") {
      try {
        const freeBytes = Paths.availableDiskSpace;
        if (
          typeof freeBytes === "number" &&
          freeBytes > 0 &&
          freeBytes < serializedSize + MIN_REQUIRED_BUFFER_BYTES
        ) {
          throw new Error(
            "Insufficient device storage space to save this trip offline."
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes("Insufficient")) {
          throw err;
        }
      }
    }

    // Stage optional destination cover image atomically into cache first
    let coverLocalUri: string | null = null;
    let coverBytes = 0;
    const coverInfo = resolveItineraryCoverImage(pkg.record);
    let stagedFile: File | null = null;

    if (coverInfo.imageUrl && Platform.OS !== "web") {
      onProgress?.({
        stage: "assets",
        percent: 55,
        label: "Caching cover image for offline PDFs...",
      });
      try {
        const stageDir = new Directory(Paths.cache, "roamai_stage");
        if (!stageDir.exists) stageDir.create();
        const stageTarget = new File(
          stageDir,
          `${tripId.replace(/[^a-zA-Z0-9._-]/g, "_")}-cover.jpg`
        );
        if (stageTarget.exists) stageTarget.delete();
        stagedFile = await File.downloadFileAsync(
          coverInfo.imageUrl,
          stageTarget,
          { idempotent: true }
        );
        if (signal?.aborted) {
          if (stagedFile.exists) stagedFile.delete();
          throw new Error("Download cancelled.");
        }
      } catch (err) {
        if (err instanceof Error && err.message === "Download cancelled.") {
          throw err;
        }
        // Graceful image fallback: offline download succeeds even if optional image fails
        stagedFile = null;
      }
    }

    onProgress?.({
      stage: "committing",
      percent: 85,
      label: "Saving atomic offline package...",
    });

    try {
      if (stagedFile && stagedFile.exists && Platform.OS !== "web") {
        const destDir = getTripAssetDir(accountId, tripId);
        if (!destDir.exists) destDir.create();
        const destFile = new File(destDir, "cover.jpg");
        if (destFile.exists) destFile.delete();
        stagedFile.move(destFile);
        coverLocalUri = destFile.uri;
        coverBytes = destFile.size || 0;
      }

      const nowIso = new Date().toISOString();
      await OfflineDatabase.saveTripPackage({
        accountId,
        pkg,
        sizeBytes: serializedSize + coverBytes,
        coverImageLocalUri: coverLocalUri,
        lastSyncedAt: nowIso,
        isOutdated: false,
      });

      onProgress?.({
        stage: "completed",
        percent: 100,
        label: "Available offline",
      });

      const list = await OfflineDatabase.listDownloadRecords(accountId);
      const saved = list.find((item) => item.tripId === tripId);
      if (!saved) {
        throw new Error("Failed to verify saved offline package.");
      }
      return saved;
    } catch (err) {
      if (stagedFile && stagedFile.exists) {
        try {
          stagedFile.delete();
        } catch {}
      }
      cleanupTripFiles(accountId, tripId);
      throw err;
    }
  },

  async getDownloadedTrip(tripId: string, user?: AuthUser | null) {
    const accountId = getPlannerAccountId(user);
    return OfflineDatabase.getTripPackage(accountId, tripId);
  },

  async listDownloads(user?: AuthUser | null): Promise<{
    items: OfflineDownloadRecord[];
    totalBytes: number;
  }> {
    const accountId = getPlannerAccountId(user);
    const items = await OfflineDatabase.listDownloadRecords(accountId);
    const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
    return { items, totalBytes };
  },

  async checkServerVersion(
    tripId: string,
    user?: AuthUser | null
  ): Promise<TripVersionCheckDTO> {
    const accountId = getPlannerAccountId(user);
    const status = await backendRequest<TripVersionCheckDTO>(
      `/api/itineraries/${encodeURIComponent(tripId)}/version-check`,
      { method: "GET", user }
    );
    const local = await OfflineDatabase.getTripPackage(accountId, tripId);
    if (local) {
      const outdated =
        status.isDeleted ||
        status.itineraryVersion > local.pkg.itineraryVersion ||
        status.serverUpdatedAt > local.pkg.serverUpdatedAt ||
        status.budgetVersion > local.pkg.finance.budget.version;
      await OfflineDatabase.markTripOutdated(accountId, tripId, outdated);
    }
    return status;
  },

  async removeDownload(
    tripId: string,
    user?: AuthUser | null,
    options?: { allowDiscardPending?: boolean }
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    const pending = await OfflineDatabase.listPendingOperations(
      accountId,
      tripId
    );
    const unsynced = pending.filter(
      (op) =>
        op.status === "pending" ||
        op.status === "syncing" ||
        op.status === "failed" ||
        op.status === "conflict"
    );
    if (unsynced.length > 0 && !options?.allowDiscardPending) {
      throw new Error(
        `This offline trip has ${unsynced.length} unsynchronized local change(s). Confirm removal to discard them.`
      );
    }
    await OfflineDatabase.deleteTripPackage(accountId, tripId);
    cleanupTripFiles(accountId, tripId);
  },

  async clearSynchronizedDownloads(
    user?: AuthUser | null
  ): Promise<{ removedCount: number; skippedPendingCount: number }> {
    const accountId = getPlannerAccountId(user);
    const list = await OfflineDatabase.listDownloadRecords(accountId);
    let removedCount = 0;
    let skippedPendingCount = 0;
    for (const item of list) {
      if (item.pendingOpsCount > 0 || item.conflictOpsCount > 0) {
        skippedPendingCount += 1;
        continue;
      }
      await OfflineDatabase.deleteTripPackage(accountId, item.tripId);
      cleanupTripFiles(accountId, item.tripId);
      removedCount += 1;
    }
    return { removedCount, skippedPendingCount };
  },
};

