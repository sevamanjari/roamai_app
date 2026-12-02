import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AuthUser, ExistingTripSummary } from "../types/navigation";
import type {
  AIGenerationSubmissionResult,
  TripDraftRecord,
  TripPlanningState,
} from "../types/tripPlanning";
import { backendRequest } from "./backendClient";

const LEGACY_DRAFT_KEY_PREFIX = "@roamai_plan_draft_v1_";
const DRAFTS_KEY_PREFIX = "@roamai_plan_drafts_v2_";
const SUBMITTED_KEY_PREFIX = "@roamai_plan_submitted_v1_";

/**
 * Returns a stable, isolated storage identifier per account so drafts never leak across users.
 */
export function getPlannerAccountId(user?: AuthUser | null): string {
  if (!user || user.isGuest || !user.email) {
    return "guest";
  }
  return user.email.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "_");
}

function getDraftsKey(accountId: string): string {
  return `${DRAFTS_KEY_PREFIX}${accountId}`;
}

function getLegacyDraftKey(accountId: string): string {
  return `${LEGACY_DRAFT_KEY_PREFIX}${accountId}`;
}

function getSubmittedKey(accountId: string): string {
  return `${SUBMITTED_KEY_PREFIX}${accountId}`;
}

export function deriveDraftDefaultTitle(draft: {
  title?: string;
  state: TripPlanningState;
}): string {
  const custom = draft.title?.trim();
  if (custom) return custom;
  if (draft.state.mode === "discovery") {
    return draft.state.origin?.name
      ? `Discovery from ${draft.state.origin.name}`
      : "AI Destination Discovery";
  }
  const dests = draft.state.destinations.map((d) => d.name).filter(Boolean);
  if (dests.length > 0) {
    return dests.join(" → ");
  }
  if (draft.state.origin?.name) {
    return `Trip from ${draft.state.origin.name}`;
  }
  return "Untitled Trip Draft";
}

export function toExistingTripSummary(
  draft: TripDraftRecord | null
): ExistingTripSummary | null {
  if (!draft) return null;
  const title = deriveDraftDefaultTitle(draft);
  return {
    id: draft.id,
    title,
    destination: title,
    dateRange: `Step ${draft.currentStep} of 7 • Draft`,
    status: "draft",
    source: "draft",
  };
}

async function readLocalDrafts(accountId: string): Promise<TripDraftRecord[]> {
  try {
    const rawList = await AsyncStorage.getItem(getDraftsKey(accountId));
    let drafts: TripDraftRecord[] = rawList
      ? (JSON.parse(rawList) as TripDraftRecord[])
      : [];

    if (!Array.isArray(drafts)) drafts = [];
    drafts = drafts.filter((d) => d && d.accountId === accountId);

    // One-time migration from single v1 draft if v2 is empty
    if (drafts.length === 0) {
      const legacyRaw = await AsyncStorage.getItem(getLegacyDraftKey(accountId));
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw) as TripDraftRecord;
        if (legacy && legacy.accountId === accountId) {
          drafts = [legacy];
          await AsyncStorage.setItem(
            getDraftsKey(accountId),
            JSON.stringify(drafts)
          );
          await AsyncStorage.removeItem(getLegacyDraftKey(accountId));
        }
      }
    }

    return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

async function writeLocalDrafts(
  accountId: string,
  drafts: TripDraftRecord[]
): Promise<void> {
  await AsyncStorage.setItem(
    getDraftsKey(accountId),
    JSON.stringify(drafts.slice(0, 20))
  );
}

function canSyncWithBackend(user?: AuthUser | null): boolean {
  return Boolean(user && !user.isGuest && user.email);
}

export const TripDraftService = {
  async listDrafts(
    user?: AuthUser | null,
    options?: { syncBackend?: boolean }
  ): Promise<TripDraftRecord[]> {
    const accountId = getPlannerAccountId(user);
    const localDrafts = await readLocalDrafts(accountId);

    if (options?.syncBackend !== false && canSyncWithBackend(user)) {
      try {
        const remote = await backendRequest<TripDraftRecord[]>(
          "/api/itineraries/drafts",
          { method: "GET", user }
        );
        if (Array.isArray(remote)) {
          const mergedMap = new Map<string, TripDraftRecord>();
          for (const item of localDrafts) {
            mergedMap.set(item.id, item);
          }
          for (const rem of remote) {
            const normalized: TripDraftRecord = {
              id: rem.id,
              accountId,
              ...(rem.title ? { title: rem.title } : {}),
              currentStep: rem.currentStep,
              state: rem.state,
              updatedAt: rem.updatedAt,
            };
            const prev = mergedMap.get(rem.id);
            if (!prev || normalized.updatedAt > prev.updatedAt) {
              mergedMap.set(rem.id, normalized);
            }
          }
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
          );
          await writeLocalDrafts(accountId, merged);
          return merged;
        }
      } catch {
        // Offline / backend unreachable silently falls back to isolated local drafts
      }
    }

    return localDrafts;
  },

  async loadDraft(user?: AuthUser | null): Promise<TripDraftRecord | null> {
    const drafts = await this.listDrafts(user, { syncBackend: false });
    return drafts[0] ?? null;
  },

  async loadDraftById(
    user: AuthUser | null | undefined,
    draftId: string
  ): Promise<TripDraftRecord | null> {
    const drafts = await this.listDrafts(user);
    return drafts.find((d) => d.id === draftId) ?? null;
  },

  async saveDraft(
    user: AuthUser | null | undefined,
    draft: Omit<TripDraftRecord, "accountId" | "updatedAt">
  ): Promise<TripDraftRecord> {
    const accountId = getPlannerAccountId(user);
    const existing = await readLocalDrafts(accountId);
    const prevMatch = existing.find((d) => d.id === draft.id);

    const record: TripDraftRecord = {
      ...draft,
      ...(draft.title !== undefined
        ? { title: draft.title }
        : prevMatch?.title
          ? { title: prevMatch.title }
          : {}),
      accountId,
      updatedAt: new Date().toISOString(),
    };

    const nextList = [
      record,
      ...existing.filter((d) => d.id !== record.id),
    ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    await writeLocalDrafts(accountId, nextList);

    if (canSyncWithBackend(user)) {
      backendRequest(
        `/api/itineraries/drafts/${encodeURIComponent(record.id)}`,
        {
          method: "PUT",
          user,
          body: {
            ...(record.title ? { title: record.title } : {}),
            currentStep: record.currentStep,
            state: record.state,
          },
        }
      ).catch(() => {});
    }

    return record;
  },

  async renameDraft(
    user: AuthUser | null | undefined,
    draftId: string,
    title: string
  ): Promise<TripDraftRecord | null> {
    const cleaned = title.trim();
    if (!cleaned) return null;
    const accountId = getPlannerAccountId(user);
    const existing = await readLocalDrafts(accountId);
    const target = existing.find((d) => d.id === draftId);
    if (!target) return null;

    const updated: TripDraftRecord = {
      ...target,
      title: cleaned,
      updatedAt: new Date().toISOString(),
    };
    const nextList = existing.map((d) => (d.id === draftId ? updated : d));
    await writeLocalDrafts(accountId, nextList);

    if (canSyncWithBackend(user)) {
      backendRequest(
        `/api/itineraries/drafts/${encodeURIComponent(draftId)}`,
        {
          method: "PATCH",
          user,
          body: { title: cleaned },
        }
      ).catch(() => {});
    }
    return updated;
  },

  async deleteDraft(
    user: AuthUser | null | undefined,
    draftId: string
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    const existing = await readLocalDrafts(accountId);
    const filtered = existing.filter((d) => d.id !== draftId);
    await writeLocalDrafts(accountId, filtered);

    if (canSyncWithBackend(user)) {
      backendRequest(
        `/api/itineraries/drafts/${encodeURIComponent(draftId)}`,
        { method: "DELETE", user }
      ).catch(() => {});
    }
  },

  async clearDraft(user?: AuthUser | null, draftId?: string): Promise<void> {
    const accountId = getPlannerAccountId(user);
    if (draftId) {
      await this.deleteDraft(user, draftId);
      return;
    }
    const existing = await readLocalDrafts(accountId);
    if (existing.length > 0) {
      await this.deleteDraft(user, existing[0].id);
    }
  },

  async saveSubmittedRequest(
    user: AuthUser | null | undefined,
    submission: AIGenerationSubmissionResult
  ): Promise<void> {
    const accountId = getPlannerAccountId(user);
    const key = getSubmittedKey(accountId);
    const existingRaw = await AsyncStorage.getItem(key);
    const existing: AIGenerationSubmissionResult[] = existingRaw
      ? (JSON.parse(existingRaw) as AIGenerationSubmissionResult[])
      : [];
    const updated = [submission, ...existing].slice(0, 10);
    await AsyncStorage.setItem(key, JSON.stringify(updated));
  },

  async getSubmittedRequests(
    user?: AuthUser | null
  ): Promise<AIGenerationSubmissionResult[]> {
    const accountId = getPlannerAccountId(user);
    try {
      const raw = await AsyncStorage.getItem(getSubmittedKey(accountId));
      return raw ? (JSON.parse(raw) as AIGenerationSubmissionResult[]) : [];
    } catch {
      return [];
    }
  },
};
