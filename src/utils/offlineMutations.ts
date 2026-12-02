import type {
  ActivityCompletionStatus,
  CustomPackingItem,
  OfflineTripPackageDTO,
  PackingUpdateOperation,
  TripExpenseDTO,
  TripFinanceSnapshotDTO,
} from "../types/aiItinerary";
import type { ExpenseMutationInput } from "../services/financeService";

export const MAX_SYNC_RETRIES = 5;

export function computeNextBackoffMs(retryCount: number): number {
  const safeCount = Math.max(0, Math.min(retryCount, 8));
  return Math.min(300_000, 2000 * Math.pow(2, safeCount));
}

function computeLocalShares(
  input: ExpenseMutationInput,
  validParticipantIds: string[]
): TripExpenseDTO["shares"] {
  if (input.splitMethod === "personal") {
    return [{ participantId: input.paidByParticipantId, amountMinor: input.amountMinor }];
  }
  if (input.splitMethod === "exact" && input.exactShares?.length) {
    return input.exactShares.map((s) => ({
      participantId: s.participantId,
      amountMinor: s.amountMinor,
    }));
  }
  if (input.splitMethod === "percentage" && input.percentageShares?.length) {
    let allocated = 0;
    return input.percentageShares.map((p, idx, arr) => {
      const amt =
        idx === arr.length - 1
          ? Math.max(0, input.amountMinor - allocated)
          : Math.round((input.amountMinor * p.percentage) / 100);
      allocated += amt;
      return {
        participantId: p.participantId,
        amountMinor: amt,
        percentage: p.percentage,
      };
    });
  }

  const targets =
    input.participantIds && input.participantIds.length > 0
      ? input.participantIds
      : validParticipantIds;
  const count = Math.max(1, targets.length);
  const base = Math.floor(input.amountMinor / count);
  const rem = input.amountMinor - base * count;
  return targets.map((participantId, idx) => ({
    participantId,
    amountMinor: base + (idx < rem ? 1 : 0),
  }));
}

export function recalculateOfflineFinanceSnapshot(
  finance: TripFinanceSnapshotDTO,
  nextExpenses: TripExpenseDTO[]
): TripFinanceSnapshotDTO {
  const actualTotalMinor = nextExpenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const participantCount = Math.max(1, finance.participants.length);
  const actualPerPersonMinor = Math.round(actualTotalMinor / participantCount);
  const totalBudget = finance.budget.totalBudgetMinor;
  const remainingBudgetMinor = totalBudget - actualTotalMinor;
  const utilizationPercent =
    totalBudget > 0 ? Math.round((actualTotalMinor / totalBudget) * 100) : 0;

  const actualByCategory = new Map<string, number>();
  for (const exp of nextExpenses) {
    actualByCategory.set(
      exp.categoryId,
      (actualByCategory.get(exp.categoryId) ?? 0) + exp.amountMinor
    );
  }

  const categoryComparisons = finance.dashboard.categoryComparisons.map((cat) => {
    const actualMinor = actualByCategory.get(cat.categoryId) ?? 0;
    const remainingAllocatedMinor = cat.allocatedMinor - actualMinor;
    const utilPct =
      cat.allocatedMinor > 0
        ? Math.round((actualMinor / cat.allocatedMinor) * 100)
        : actualMinor > 0
          ? 100
          : 0;
    return {
      ...cat,
      actualMinor,
      remainingAllocatedMinor,
      utilizationPercent: utilPct,
      isOverspent: cat.allocatedMinor > 0 ? actualMinor > cat.allocatedMinor : actualMinor > 0,
    };
  });

  const dayActualMap = new Map<number, number>();
  for (const exp of nextExpenses) {
    if (exp.dayNumber !== null) {
      dayActualMap.set(
        exp.dayNumber,
        (dayActualMap.get(exp.dayNumber) ?? 0) + exp.amountMinor
      );
    }
  }
  const dayComparisons = finance.dashboard.dayComparisons.map((d) => {
    const spent = dayActualMap.get(d.dayNumber) ?? 0;
    return {
      ...d,
      actualSpentMinor: spent,
      perPersonActualMinor: Math.round(spent / participantCount),
    };
  });

  return {
    ...finance,
    expenses: nextExpenses,
    dashboard: {
      ...finance.dashboard,
      actualTotalMinor,
      actualPerPersonMinor,
      remainingBudgetMinor,
      utilizationPercent,
      categoryComparisons,
      dayComparisons,
    },
  };
}

export function applyLocalActivityState(
  pkg: OfflineTripPackageDTO,
  activityId: string,
  patch: { status?: ActivityCompletionStatus; note?: string | null },
  nowIso: string
): OfflineTripPackageDTO {
  const prevState = pkg.record.userState ?? {
    isSaved: false,
    customTitle: null,
    activityProgress: {},
    activityNotes: {},
    packingState: {},
    customPackingItems: [],
    updatedAt: nowIso,
  };

  const nextProgress = { ...prevState.activityProgress };
  if (patch.status !== undefined) {
    nextProgress[activityId] = patch.status;
  }

  const nextNotes = { ...prevState.activityNotes };
  if (patch.note !== undefined) {
    const cleaned = (patch.note ?? "").trim();
    if (cleaned) {
      nextNotes[activityId] = cleaned;
    } else {
      delete nextNotes[activityId];
    }
  }

  const nextUserState = {
    ...prevState,
    activityProgress: nextProgress,
    activityNotes: nextNotes,
    updatedAt: nowIso,
  };

  return {
    ...pkg,
    record: {
      ...pkg.record,
      userState: nextUserState,
    },
  };
}

export function applyLocalPackingOperation(
  pkg: OfflineTripPackageDTO,
  operation: PackingUpdateOperation,
  nowIso: string
): OfflineTripPackageDTO {
  const prevState = pkg.record.userState ?? {
    isSaved: false,
    customTitle: null,
    activityProgress: {},
    activityNotes: {},
    packingState: {},
    customPackingItems: [],
    updatedAt: nowIso,
  };

  const nextPackingState = { ...prevState.packingState };
  let nextCustom: CustomPackingItem[] = [...(prevState.customPackingItems ?? [])];

  switch (operation.action) {
    case "toggleBuiltIn":
      nextPackingState[operation.itemId] = operation.packed;
      break;
    case "addCustom":
      nextCustom.push({
        id: `local-pack-${nowIso}-${Math.random().toString(36).slice(2, 6)}`,
        item: operation.item.trim(),
        category: operation.category.trim(),
        essential: Boolean(operation.essential),
        packed: false,
      });
      break;
    case "toggleCustom":
      nextCustom = nextCustom.map((item) =>
        item.id === operation.itemId ? { ...item, packed: operation.packed } : item
      );
      break;
    case "removeCustom":
      nextCustom = nextCustom.filter((item) => item.id !== operation.itemId);
      break;
    case "resetAll":
      Object.keys(nextPackingState).forEach((k) => {
        nextPackingState[k] = false;
      });
      nextCustom = nextCustom.map((item) => ({ ...item, packed: false }));
      break;
  }

  return {
    ...pkg,
    record: {
      ...pkg.record,
      userState: {
        ...prevState,
        packingState: nextPackingState,
        customPackingItems: nextCustom,
        updatedAt: nowIso,
      },
    },
  };
}

export function validateExpenseInputLocally(
  input: ExpenseMutationInput,
  finance: TripFinanceSnapshotDTO,
  maxDays: number
): string | null {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    return "Expense amount must be greater than zero.";
  }
  if (!input.description.trim()) {
    return "Expense description is required.";
  }
  if (input.currency && input.currency !== finance.budget.currency) {
    return `Trip uses ${finance.budget.currency}; mixed currencies are not supported.`;
  }
  if (!finance.categories.some((c) => c.categoryId === input.categoryId)) {
    return "Selected category does not exist.";
  }
  if (
    !finance.participants.some(
      (p) => p.participantId === input.paidByParticipantId
    )
  ) {
    return "Selected payer does not belong to this trip.";
  }
  if (
    input.dayNumber !== null &&
    (input.dayNumber < 1 || input.dayNumber > maxDays)
  ) {
    return `Travel day must be between 1 and ${maxDays}.`;
  }
  return null;
}

export function applyLocalExpenseCreate(
  pkg: OfflineTripPackageDTO,
  input: ExpenseMutationInput,
  operationId: string,
  nowIso: string
): OfflineTripPackageDTO {
  const shares = computeLocalShares(
    input,
    pkg.finance.participants.map((p) => p.participantId)
  );
  const created: TripExpenseDTO = {
    expenseId: `local-${operationId}`,
    itineraryId: pkg.itineraryId,
    currency: pkg.finance.budget.currency,
    amountMinor: input.amountMinor,
    categoryId: input.categoryId,
    description: input.description.trim(),
    expenseDate: input.expenseDate,
    dayNumber: input.dayNumber,
    paidByParticipantId: input.paidByParticipantId,
    paymentMethod: input.paymentMethod,
    splitMethod: input.splitMethod,
    shares,
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ...pkg,
    finance: recalculateOfflineFinanceSnapshot(pkg.finance, [
      created,
      ...pkg.finance.expenses,
    ]),
  };
}

export function applyLocalExpenseUpdate(
  pkg: OfflineTripPackageDTO,
  expenseId: string,
  input: ExpenseMutationInput,
  nowIso: string
): OfflineTripPackageDTO {
  const shares = computeLocalShares(
    input,
    pkg.finance.participants.map((p) => p.participantId)
  );
  const nextExpenses = pkg.finance.expenses.map((exp) =>
    exp.expenseId === expenseId
      ? {
          ...exp,
          amountMinor: input.amountMinor,
          categoryId: input.categoryId,
          description: input.description.trim(),
          expenseDate: input.expenseDate,
          dayNumber: input.dayNumber,
          paidByParticipantId: input.paidByParticipantId,
          paymentMethod: input.paymentMethod,
          splitMethod: input.splitMethod,
          shares,
          ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
          updatedAt: nowIso,
        }
      : exp
  );

  return {
    ...pkg,
    finance: recalculateOfflineFinanceSnapshot(pkg.finance, nextExpenses),
  };
}

export function applyLocalExpenseDelete(
  pkg: OfflineTripPackageDTO,
  expenseId: string
): OfflineTripPackageDTO {
  const nextExpenses = pkg.finance.expenses.filter(
    (e) => e.expenseId !== expenseId
  );
  return {
    ...pkg,
    finance: recalculateOfflineFinanceSnapshot(pkg.finance, nextExpenses),
  };
}

