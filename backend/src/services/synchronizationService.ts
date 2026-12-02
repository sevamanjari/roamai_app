import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import { computeAndValidateShares } from "./financialEngine.js";
import type {
  OfflineSyncBatchResponseDTO,
  OfflineSyncOperationInput,
  SyncOperationResultDTO,
  SyncOperationType,
} from "../types/shared.js";
import {
  CreateExpenseSchema,
  UpdateExpenseSchema,
} from "../validation/financeSchemas.js";
import {
  isSafeRecordKey,
  UpdateActivityStateSchema,
  UpdatePackingSchema,
} from "../validation/itineraryStateSchemas.js";
import { z } from "zod";

const OPERATION_PRIORITY: Record<SyncOperationType, number> = {
  activity_status: 1,
  activity_note: 2,
  packing_update: 3,
  expense_create: 4,
  expense_update: 5,
  expense_delete: 6,
};

const ExpenseDeletePayloadSchema = z.object({
  expenseId: z.string().trim().min(1).max(120),
  expectedVersion: z.number().int().positive().optional(),
});

const ActivityIdPayloadSchema = z.object({
  activityId: z.string().trim().min(1).max(120),
});

function sortOperationsByDependency(
  operations: OfflineSyncOperationInput[]
): OfflineSyncOperationInput[] {
  return [...operations].sort((a, b) => {
    const pDiff =
      (OPERATION_PRIORITY[a.type] ?? 99) - (OPERATION_PRIORITY[b.type] ?? 99);
    if (pDiff !== 0) return pDiff;
    return a.clientTimestamp.localeCompare(b.clientTimestamp);
  });
}

function findActivityInItinerary(
  rec: StoredItineraryRecord,
  activityId: string
): boolean {
  return rec.itinerary.days.some((day) =>
    day.activities.some((act) => act.id === activityId)
  );
}

export const SynchronizationService = {
  async processBatch(input: {
    repository: PlannerRepository;
    userId: string;
    operations: OfflineSyncOperationInput[];
  }): Promise<OfflineSyncBatchResponseDTO> {
    const ordered = sortOperationsByDependency(input.operations);
    const results: SyncOperationResultDTO[] = [];
    const refreshedTripIds = new Set<string>();

    for (const op of ordered) {
      const result = await processSingleOperation(
        input.repository,
        input.userId,
        op
      );
      results.push(result);
      if (result.status === "applied") {
        refreshedTripIds.add(op.tripId);
      }
    }

    return {
      processedAt: new Date().toISOString(),
      results,
      refreshedTripIds: Array.from(refreshedTripIds),
    };
  },
};

async function processSingleOperation(
  repository: PlannerRepository,
  userId: string,
  op: OfflineSyncOperationInput
): Promise<SyncOperationResultDTO> {
  // 1. Idempotency guard: if operationId was already processed for this user, return deterministic duplicate.
  const previous = await repository.getProcessedSyncOperation(
    userId,
    op.operationId
  );
  if (previous) {
    return {
      ...previous,
      status: "duplicate",
    };
  }

  // 2. Ownership & existence check — deleted trips must NEVER be recreated from offline queue.
  const rec = await repository.getItineraryById(op.tripId);
  if (!rec) {
    const res: SyncOperationResultDTO = {
      operationId: op.operationId,
      tripId: op.tripId,
      type: op.type,
      status: "rejected",
      code: "TRIP_DELETED",
      message:
        "This trip no longer exists on the server. Offline changes cannot recreate a deleted trip.",
    };
    await repository.saveProcessedSyncOperation({
      userId,
      operationId: op.operationId,
      tripId: op.tripId,
      operationType: op.type,
      clientTimestamp: op.clientTimestamp,
      result: res,
    });
    return res;
  }

  if (rec.userId !== userId) {
    return {
      operationId: op.operationId,
      tripId: op.tripId,
      type: op.type,
      status: "rejected",
      code: "FORBIDDEN",
      message: "You do not have permission to modify this trip.",
    };
  }

  let outcome: SyncOperationResultDTO;

  try {
    if (op.type === "activity_status" || op.type === "activity_note") {
      const { activityId } = ActivityIdPayloadSchema.parse(op.payload);
      const parsed = {
        activityId,
        ...UpdateActivityStateSchema.parse(op.payload),
      };
      if (!isSafeRecordKey(parsed.activityId)) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "rejected",
          code: "INVALID_ACTIVITY_ID",
          message: "Invalid activity identifier.",
        };
      } else if (!findActivityInItinerary(rec, parsed.activityId)) {
        const currentUserState = await repository.getItineraryUserState(
          userId,
          rec.id
        );
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "conflict",
          code: "ACTIVITY_REMOVED",
          message:
            "This activity was removed in a newer version of the itinerary.",
          serverVersion: rec.itineraryVersion ?? 1,
          serverSnapshot: currentUserState,
        };
      } else if (op.type === "activity_note") {
        const currentUserState = await repository.getItineraryUserState(
          userId,
          rec.id
        );
        const serverNote = currentUserState.activityNotes[parsed.activityId] ?? "";
        const serverUpdatedMs = Date.parse(currentUserState.updatedAt);
        const clientMs = Date.parse(op.clientTimestamp);
        const baseMetaStale =
          op.baseMetadataVersion !== undefined &&
          (currentUserState.metadataVersion ?? 1) > op.baseMetadataVersion;
        const nextNote = (parsed.note ?? "").trim();

        if (
          baseMetaStale &&
          serverNote.trim().length > 0 &&
          serverNote.trim() !== nextNote &&
          Number.isFinite(serverUpdatedMs) &&
          Number.isFinite(clientMs) &&
          serverUpdatedMs > clientMs
        ) {
          outcome = {
            operationId: op.operationId,
            tripId: op.tripId,
            type: op.type,
            status: "conflict",
            code: "NOTE_VERSION_CONFLICT",
            message:
              "This activity note was updated on the server more recently.",
            serverVersion: currentUserState.metadataVersion ?? 1,
            serverSnapshot: {
              activityId: parsed.activityId,
              serverNote,
              updatedAt: currentUserState.updatedAt,
            },
          };
        } else {
          const updatedState = await repository.updateActivityState(
            userId,
            rec.id,
            parsed.activityId,
            { note: parsed.note }
          );
          outcome = {
            operationId: op.operationId,
            tripId: op.tripId,
            type: op.type,
            status: "applied",
            serverVersion: updatedState.metadataVersion ?? 1,
            resolvedEntityId: parsed.activityId,
          };
        }
      } else {
        // Low-risk activity status change: deterministic application
        const updatedState = await repository.updateActivityState(
          userId,
          rec.id,
          parsed.activityId,
          { status: parsed.status }
        );
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "applied",
          serverVersion: updatedState.metadataVersion ?? 1,
          resolvedEntityId: parsed.activityId,
        };
      }
    } else if (op.type === "packing_update") {
      const parsed = UpdatePackingSchema.parse(op.payload);
      if (parsed.action === "toggleBuiltIn") {
        const validBuiltInIds = new Set(
          rec.itinerary.packingChecklist.map((_, index) => `ai-${index}`)
        );
        if (
          !isSafeRecordKey(parsed.itemId) ||
          !validBuiltInIds.has(parsed.itemId)
        ) {
          outcome = {
            operationId: op.operationId,
            tripId: op.tripId,
            type: op.type,
            status: "rejected",
            code: "INVALID_PACKING_ITEM_ID",
            message: "Packing item no longer exists in the itinerary checklist.",
          };
        } else {
          const updatedState = await repository.updatePackingState(
            userId,
            rec.id,
            parsed
          );
          outcome = {
            operationId: op.operationId,
            tripId: op.tripId,
            type: op.type,
            status: "applied",
            serverVersion: updatedState.metadataVersion ?? 1,
          };
        }
      } else {
        const updatedState = await repository.updatePackingState(
          userId,
          rec.id,
          parsed
        );
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "applied",
          serverVersion: updatedState.metadataVersion ?? 1,
        };
      }
    } else if (op.type === "expense_create") {
      const parsed = CreateExpenseSchema.parse(op.payload);
      const financeState = await repository.getOrInitTripFinanceState(
        userId,
        rec
      );
      const tripCurrency = financeState.budget.currency;
      const validCatIds = new Set(
        financeState.categories.map((c) => c.categoryId)
      );
      const validPartIds = new Set(
        financeState.participants.map((p) => p.participantId)
      );

      if (parsed.currency && parsed.currency !== tripCurrency) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "rejected",
          code: "CURRENCY_MISMATCH",
          message: `Trip uses ${tripCurrency}; cannot mix ${parsed.currency}.`,
        };
      } else if (!validCatIds.has(parsed.categoryId)) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "rejected",
          code: "INVALID_CATEGORY_ID",
          message: "Expense category does not exist on this trip.",
        };
      } else if (!validPartIds.has(parsed.paidByParticipantId)) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "rejected",
          code: "UNKNOWN_PAYER",
          message: "Selected payer no longer exists on this trip.",
        };
      } else if (
        parsed.dayNumber !== null &&
        parsed.dayNumber > rec.itinerary.totalDurationDays
      ) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "rejected",
          code: "INVALID_TRAVEL_DAY",
          message: `Travel day ${parsed.dayNumber} exceeds trip duration.`,
        };
      } else {
        const shares = computeAndValidateShares({
          amountMinor: parsed.amountMinor,
          splitMethod: parsed.splitMethod,
          participantIds: parsed.participantIds,
          exactShares: parsed.exactShares,
          percentageShares: parsed.percentageShares,
          validParticipantIds: validPartIds,
        });
        const created = await repository.createExpense({
          userId,
          itineraryId: rec.id,
          currency: tripCurrency,
          amountMinor: parsed.amountMinor,
          categoryId: parsed.categoryId,
          description: parsed.description,
          expenseDate: parsed.expenseDate,
          dayNumber: parsed.dayNumber,
          paidByParticipantId: parsed.paidByParticipantId,
          paymentMethod: parsed.paymentMethod,
          splitMethod: parsed.splitMethod,
          shares,
          notes: parsed.notes,
          idempotencyKey: op.operationId,
        });
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: created.duplicate ? "duplicate" : "applied",
          serverVersion: created.expense.version,
          resolvedEntityId: created.expense.expenseId,
        };
      }
    } else if (op.type === "expense_update") {
      const expenseId =
        typeof op.payload.expenseId === "string"
          ? op.payload.expenseId.trim()
          : "";
      const parsed = UpdateExpenseSchema.parse(op.payload);
      const financeState = await repository.getOrInitTripFinanceState(
        userId,
        rec
      );
      const existing = financeState.expenses.find(
        (e) => e.expenseId === expenseId
      );

      if (!existing) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "conflict",
          code: "EXPENSE_DELETED",
          message:
            "This expense was deleted on the server while you edited it offline.",
        };
      } else if (
        parsed.expectedVersion !== undefined &&
        parsed.expectedVersion !== existing.version
      ) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "conflict",
          code: "EXPENSE_VERSION_CONFLICT",
          message:
            "This expense was modified on the server; review before overwriting.",
          serverVersion: existing.version,
          serverSnapshot: existing,
        };
      } else {
        const validCatIds = new Set(
          financeState.categories.map((c) => c.categoryId)
        );
        const validPartIds = new Set(
          financeState.participants.map((p) => p.participantId)
        );
        if (
          !validCatIds.has(parsed.categoryId) ||
          !validPartIds.has(parsed.paidByParticipantId)
        ) {
          outcome = {
            operationId: op.operationId,
            tripId: op.tripId,
            type: op.type,
            status: "rejected",
            code: "INVALID_EXPENSE_REFERENCE",
            message: "Expense category or payer no longer exists on this trip.",
          };
        } else {
          const shares = computeAndValidateShares({
            amountMinor: parsed.amountMinor,
            splitMethod: parsed.splitMethod,
            participantIds: parsed.participantIds,
            exactShares: parsed.exactShares,
            percentageShares: parsed.percentageShares,
            validParticipantIds: validPartIds,
          });
          const res = await repository.updateExpense(
            userId,
            rec.id,
            expenseId,
            parsed.expectedVersion,
            {
              amountMinor: parsed.amountMinor,
              categoryId: parsed.categoryId,
              description: parsed.description,
              expenseDate: parsed.expenseDate,
              dayNumber: parsed.dayNumber,
              paidByParticipantId: parsed.paidByParticipantId,
              paymentMethod: parsed.paymentMethod,
              splitMethod: parsed.splitMethod,
              shares,
              notes: parsed.notes,
            }
          );
          if (res.conflict || !res.expense) {
            outcome = {
              operationId: op.operationId,
              tripId: op.tripId,
              type: op.type,
              status: "conflict",
              code: "EXPENSE_VERSION_CONFLICT",
              message:
                "Concurrent financial edit detected; explicit resolution required.",
              serverSnapshot: existing,
            };
          } else {
            outcome = {
              operationId: op.operationId,
              tripId: op.tripId,
              type: op.type,
              status: "applied",
              serverVersion: res.expense.version,
              resolvedEntityId: res.expense.expenseId,
            };
          }
        }
      }
    } else if (op.type === "expense_delete") {
      const parsed = ExpenseDeletePayloadSchema.parse(op.payload);
      const financeState = await repository.getOrInitTripFinanceState(
        userId,
        rec
      );
      const existing = financeState.expenses.find(
        (e) => e.expenseId === parsed.expenseId
      );

      if (!existing) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "applied",
          message: "Expense was already deleted on server.",
          resolvedEntityId: parsed.expenseId,
        };
      } else if (
        parsed.expectedVersion !== undefined &&
        parsed.expectedVersion !== existing.version
      ) {
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "conflict",
          code: "EXPENSE_VERSION_CONFLICT",
          message:
            "This expense was edited on the server after you marked it for deletion.",
          serverVersion: existing.version,
          serverSnapshot: existing,
        };
      } else {
        await repository.deleteExpense(userId, rec.id, parsed.expenseId);
        outcome = {
          operationId: op.operationId,
          tripId: op.tripId,
          type: op.type,
          status: "applied",
          resolvedEntityId: parsed.expenseId,
        };
      }
    } else {
      outcome = {
        operationId: op.operationId,
        tripId: op.tripId,
        type: op.type,
        status: "rejected",
        code: "UNSUPPORTED_OPERATION",
        message: `Unsupported sync operation "${op.type}".`,
      };
    }
  } catch (err) {
    outcome = {
      operationId: op.operationId,
      tripId: op.tripId,
      type: op.type,
      status: "rejected",
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid sync operation payload.",
    };
  }

  await repository.saveProcessedSyncOperation({
    userId,
    operationId: op.operationId,
    tripId: op.tripId,
    operationType: op.type,
    clientTimestamp: op.clientTimestamp,
    result: outcome,
  });

  return outcome;
}
