import crypto from "node:crypto";
import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import {
  buildCategoryAllocationsFromAI,
  calculateParticipantBalances,
  calculateSettlementSuggestions,
  computeAndValidateShares,
  computeFinancialDashboard,
  computeRoadTripCosts,
  toMinorUnits,
} from "../services/financialEngine.js";
import type {
  TripFinanceSnapshotDTO,
} from "../types/shared.js";
import {
  CreateCustomCategorySchema,
  CreateExpenseSchema,
  ParticipantOperationSchema,
  RecordSettlementSchema,
  UpdateExpenseSchema,
  UpdateTripBudgetSchema,
} from "../validation/financeSchemas.js";

async function requireOwnedItinerary(
  repository: PlannerRepository,
  id: string,
  userId: string
): Promise<StoredItineraryRecord> {
  const rec = await repository.getItineraryById(id);
  if (!rec) {
    throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
  }
  if (rec.userId !== userId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this itinerary."
    );
  }
  return rec;
}

async function buildSnapshotAndPersistAlerts(
  repository: PlannerRepository,
  userId: string,
  rec: StoredItineraryRecord
): Promise<TripFinanceSnapshotDTO> {
  const state = await repository.getOrInitTripFinanceState(userId, rec);
  const { dashboard, newlyTriggeredThresholds } = computeFinancialDashboard({
    budget: state.budget,
    itinerary: rec.originalItinerary ?? rec.itinerary,
    categories: state.categories,
    participants: state.participants,
    expenses: state.expenses,
  });

  // Record newly crossed thresholds without bumping client version mismatch surprise
  let latestBudget = state.budget;
  if (newlyTriggeredThresholds.length > 0) {
    const mergedTriggered = Array.from(
      new Set([
        ...state.budget.alertsConfig.triggeredThresholds,
        ...newlyTriggeredThresholds,
      ])
    );
    const updatedRes = await repository.updateTripBudget(
      userId,
      rec.id,
      undefined,
      {
        alertsConfig: {
          ...state.budget.alertsConfig,
          triggeredThresholds: mergedTriggered,
        },
      }
    );
    if (updatedRes.budget) {
      latestBudget = updatedRes.budget;
    }
  }

  const balances = calculateParticipantBalances(
    state.participants,
    state.expenses,
    state.settlements
  );
  const settlementSuggestions = calculateSettlementSuggestions(balances);

  return {
    itineraryId: rec.id,
    budget: latestBudget,
    categories: state.categories,
    participants: state.participants,
    expenses: state.expenses,
    settlements: state.settlements,
    balances,
    settlementSuggestions,
    dashboard,
  };
}

export function createBudgetRouter(deps: { repository: PlannerRepository }) {
  const router = Router();

  // GET /api/itineraries/:id/finance (full budget + expenses + split dashboard)
  router.get(
    "/:id/finance",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/budget
  router.patch(
    "/:id/budget",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = UpdateTripBudgetSchema.parse(req.body);
        const state = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );

        const validCatIds = new Set(state.categories.map((c) => c.categoryId));
        const originalAi = rec.originalItinerary ?? rec.itinerary;

        let nextTotal = parsed.totalBudgetMinor;
        let nextEmergency = parsed.emergencyReserveMinor;
        let nextAllocations = parsed.categoryAllocations;
        let nextRoadTrip = state.budget.roadTripAssumptions;
        let nextAlerts = state.budget.alertsConfig;

        if (parsed.resetToAiEstimate) {
          const aiAlloc = buildCategoryAllocationsFromAI(
            originalAi,
            state.categories
          );
          nextTotal = toMinorUnits(
            originalAi.budgetBreakdown.requestedGroupBudget
          );
          nextEmergency = aiAlloc.emergencyReserveMinor;
          nextAllocations = aiAlloc.allocations;
        } else if (nextAllocations) {
          for (const alloc of nextAllocations) {
            if (!validCatIds.has(alloc.categoryId)) {
              throw new HttpError(
                400,
                "INVALID_CATEGORY_ID",
                `Unknown category "${alloc.categoryId}".`
              );
            }
          }
          // Keep emergencyReserveMinor synchronized if emergency category allocation was updated
          const emergencyEntry = nextAllocations.find(
            (a) => a.categoryId === "emergency"
          );
          if (emergencyEntry && nextEmergency === undefined) {
            nextEmergency = emergencyEntry.allocatedMinor;
          }
        } else if (nextEmergency !== undefined) {
          // Reflect emergency reserve edits in categoryAllocations as well
          nextAllocations = state.budget.categoryAllocations.map((a) =>
            a.categoryId === "emergency"
              ? { ...a, allocatedMinor: nextEmergency! }
              : a
          );
        }

        if (parsed.roadTripAssumptions) {
          const rt = parsed.roadTripAssumptions;
          nextRoadTrip = computeRoadTripCosts({
            distanceKm:
              rt.distanceKm !== undefined
                ? rt.distanceKm
                : nextRoadTrip.distanceKm,
            distanceSource:
              rt.distanceKm !== undefined
                ? rt.distanceKm === null
                  ? "unavailable"
                  : "manual"
                : nextRoadTrip.distanceSource,
            mileageKmPerUnit:
              rt.mileageKmPerUnit !== undefined
                ? rt.mileageKmPerUnit
                : nextRoadTrip.mileageKmPerUnit,
            fuelPriceMinor:
              rt.fuelPriceMinor !== undefined
                ? rt.fuelPriceMinor
                : nextRoadTrip.fuelPriceMinor,
            fuelPriceSource:
              rt.fuelPriceMinor !== undefined
                ? rt.fuelPriceMinor === null
                  ? "unavailable"
                  : "manual"
                : nextRoadTrip.fuelPriceSource,
            vehicleCount: rt.vehicleCount ?? nextRoadTrip.vehicleCount,
            isElectric: rt.isElectric ?? nextRoadTrip.isElectric,
            evEfficiencyKmPerKwh:
              rt.evEfficiencyKmPerKwh !== undefined
                ? rt.evEfficiencyKmPerKwh
                : nextRoadTrip.evEfficiencyKmPerKwh,
            tollEstimateMinor:
              rt.tollEstimateMinor !== undefined
                ? rt.tollEstimateMinor
                : nextRoadTrip.tollEstimateMinor,
            tollSource:
              rt.tollEstimateMinor !== undefined
                ? rt.tollEstimateMinor === null
                  ? "unavailable"
                  : "manual"
                : nextRoadTrip.tollSource,
            parkingEstimateMinor:
              rt.parkingEstimateMinor !== undefined
                ? rt.parkingEstimateMinor
                : nextRoadTrip.parkingEstimateMinor,
            parkingSource:
              rt.parkingEstimateMinor !== undefined
                ? rt.parkingEstimateMinor === null
                  ? "unavailable"
                  : "manual"
                : nextRoadTrip.parkingSource,
          });
        }

        if (parsed.alertsConfig) {
          nextAlerts = {
            enabled: parsed.alertsConfig.enabled ?? nextAlerts.enabled,
            thresholds: parsed.alertsConfig.thresholds ?? nextAlerts.thresholds,
            triggeredThresholds:
              parsed.alertsConfig.acknowledgeThreshold !== undefined
                ? Array.from(
                    new Set([
                      ...nextAlerts.triggeredThresholds,
                      parsed.alertsConfig.acknowledgeThreshold,
                    ])
                  )
                : nextAlerts.triggeredThresholds,
          };
        }

        const updateRes = await deps.repository.updateTripBudget(
          userId,
          rec.id,
          parsed.expectedVersion,
          {
            totalBudgetMinor: nextTotal,
            emergencyReserveMinor: nextEmergency,
            categoryAllocations: nextAllocations,
            roadTripAssumptions: nextRoadTrip,
            alertsConfig: nextAlerts,
          }
        );

        if (updateRes.conflict) {
          throw new HttpError(
            409,
            "BUDGET_VERSION_CONFLICT",
            "Budget was modified concurrently; please refresh and retry."
          );
        }

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/budget/categories
  router.post(
    "/:id/budget/categories",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = CreateCustomCategorySchema.parse(req.body);
        const state = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );

        const validIds = new Set(state.categories.map((c) => c.categoryId));
        if (parsed.parentCategoryId && !validIds.has(parsed.parentCategoryId)) {
          throw new HttpError(
            400,
            "INVALID_PARENT_CATEGORY",
            "Selected parent category does not exist."
          );
        }

        const duplicateName = state.categories.some(
          (c) => c.name.toLowerCase() === parsed.name.toLowerCase()
        );
        if (duplicateName) {
          throw new HttpError(
            409,
            "DUPLICATE_CATEGORY",
            `Category "${parsed.name}" already exists.`
          );
        }

        const slug = parsed.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 24);
        const categoryId = `custom-${slug || "cat"}-${crypto
          .randomUUID()
          .slice(0, 4)}`;

        await deps.repository.createCustomCategory(userId, rec.id, {
          categoryId,
          name: parsed.name,
          parentCategoryId: parsed.parentCategoryId ?? null,
          iconKey: parsed.iconKey,
          isSystem: false,
          includedInBudget: parsed.includedInBudget,
          sortOrder: state.categories.length + 1,
        });

        await deps.repository.updateTripBudget(userId, rec.id, undefined, {
          categoryAllocations: [
            ...state.budget.categoryAllocations,
            { categoryId, allocatedMinor: 0 },
          ],
        });

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(201).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/budget/participants
  router.patch(
    "/:id/budget/participants",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = ParticipantOperationSchema.parse(req.body);
        await deps.repository.getOrInitTripFinanceState(userId, rec);

        if (parsed.action === "add") {
          await deps.repository.addParticipant(userId, rec.id, parsed.name);
        } else if (parsed.action === "rename") {
          const updated = await deps.repository.renameParticipant(
            userId,
            rec.id,
            parsed.participantId,
            parsed.name
          );
          if (!updated) {
            throw new HttpError(
              404,
              "PARTICIPANT_NOT_FOUND",
              "Participant not found."
            );
          }
        } else if (parsed.action === "remove") {
          const outcome = await deps.repository.removeParticipant(
            userId,
            rec.id,
            parsed.participantId
          );
          if (outcome.isOwner) {
            throw new HttpError(
              400,
              "CANNOT_REMOVE_OWNER",
              "Trip organizer participant cannot be removed."
            );
          }
          if (outcome.hasRecords) {
            throw new HttpError(
              409,
              "PARTICIPANT_HAS_RECORDS",
              "Cannot remove a participant referenced in existing expenses or settlements."
            );
          }
          if (!outcome.deleted) {
            throw new HttpError(
              404,
              "PARTICIPANT_NOT_FOUND",
              "Participant not found."
            );
          }
        }

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/expenses
  router.post(
    "/:id/expenses",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = CreateExpenseSchema.parse(req.body);
        const state = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );

        const tripCurrency = state.budget.currency;
        if (parsed.currency && parsed.currency !== tripCurrency) {
          throw new HttpError(
            400,
            "CURRENCY_MISMATCH",
            `Trip uses ${tripCurrency}; mixing expenses in ${parsed.currency} is not supported.`
          );
        }

        const validCatIds = new Set(state.categories.map((c) => c.categoryId));
        if (!validCatIds.has(parsed.categoryId)) {
          throw new HttpError(
            400,
            "INVALID_CATEGORY_ID",
            "Selected expense category does not exist."
          );
        }

        const validPartIds = new Set(
          state.participants.map((p) => p.participantId)
        );
        if (!validPartIds.has(parsed.paidByParticipantId)) {
          throw new HttpError(
            400,
            "UNKNOWN_PAYER",
            "Selected payer does not belong to this trip."
          );
        }

        if (
          parsed.dayNumber !== null &&
          parsed.dayNumber > rec.itinerary.totalDurationDays
        ) {
          throw new HttpError(
            400,
            "INVALID_TRAVEL_DAY",
            `Travel day ${parsed.dayNumber} exceeds trip duration (${rec.itinerary.totalDurationDays} days).`
          );
        }

        const shares = computeAndValidateShares({
          amountMinor: parsed.amountMinor,
          splitMethod: parsed.splitMethod,
          participantIds: parsed.participantIds,
          exactShares: parsed.exactShares,
          percentageShares: parsed.percentageShares,
          validParticipantIds: validPartIds,
        });

        const headerKey = req.headers["idempotency-key"];
        const idempotencyKey =
          parsed.idempotencyKey ||
          (typeof headerKey === "string" && headerKey.trim()
            ? headerKey.trim().slice(0, 120)
            : undefined);

        const created = await deps.repository.createExpense({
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
          idempotencyKey,
        });

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(created.duplicate ? 200 : 201).json({
          success: true,
          duplicate: created.duplicate,
          data: {
            expense: created.expense,
            finance: snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/expenses/:expenseId
  router.patch(
    "/:id/expenses/:expenseId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = UpdateExpenseSchema.parse(req.body);
        const state = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );

        const tripCurrency = state.budget.currency;
        if (parsed.currency && parsed.currency !== tripCurrency) {
          throw new HttpError(
            400,
            "CURRENCY_MISMATCH",
            `Trip uses ${tripCurrency}; mixing currencies is not supported.`
          );
        }

        const validCatIds = new Set(state.categories.map((c) => c.categoryId));
        if (!validCatIds.has(parsed.categoryId)) {
          throw new HttpError(
            400,
            "INVALID_CATEGORY_ID",
            "Selected expense category does not exist."
          );
        }

        const validPartIds = new Set(
          state.participants.map((p) => p.participantId)
        );
        if (!validPartIds.has(parsed.paidByParticipantId)) {
          throw new HttpError(
            400,
            "UNKNOWN_PAYER",
            "Selected payer does not belong to this trip."
          );
        }

        const shares = computeAndValidateShares({
          amountMinor: parsed.amountMinor,
          splitMethod: parsed.splitMethod,
          participantIds: parsed.participantIds,
          exactShares: parsed.exactShares,
          percentageShares: parsed.percentageShares,
          validParticipantIds: validPartIds,
        });

        const result = await deps.repository.updateExpense(
          userId,
          rec.id,
          req.params.expenseId,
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

        if (result.conflict) {
          throw new HttpError(
            409,
            "EXPENSE_VERSION_CONFLICT",
            "Expense was modified concurrently; please refresh and retry."
          );
        }
        if (!result.expense) {
          throw new HttpError(404, "EXPENSE_NOT_FOUND", "Expense not found.");
        }

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(200).json({
          success: true,
          data: {
            expense: result.expense,
            finance: snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /api/itineraries/:id/expenses/:expenseId
  router.delete(
    "/:id/expenses/:expenseId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const deleted = await deps.repository.deleteExpense(
          userId,
          rec.id,
          req.params.expenseId
        );
        if (!deleted) {
          throw new HttpError(404, "EXPENSE_NOT_FOUND", "Expense not found.");
        }

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(200).json({
          success: true,
          data: {
            deleted: true,
            finance: snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/settlements
  router.post(
    "/:id/settlements",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = RecordSettlementSchema.parse(req.body);
        const state = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );

        const tripCurrency = state.budget.currency;
        if (parsed.currency && parsed.currency !== tripCurrency) {
          throw new HttpError(
            400,
            "CURRENCY_MISMATCH",
            `Trip uses ${tripCurrency}; settlements in ${parsed.currency} cannot be recorded.`
          );
        }

        const validPartIds = new Set(
          state.participants.map((p) => p.participantId)
        );
        if (
          !validPartIds.has(parsed.fromParticipantId) ||
          !validPartIds.has(parsed.toParticipantId)
        ) {
          throw new HttpError(
            400,
            "UNKNOWN_PARTICIPANT",
            "Settlement participants must belong to this trip."
          );
        }

        const headerKey = req.headers["idempotency-key"];
        const idempotencyKey =
          parsed.idempotencyKey ||
          (typeof headerKey === "string" && headerKey.trim()
            ? headerKey.trim().slice(0, 120)
            : undefined);

        const created = await deps.repository.createSettlement({
          userId,
          itineraryId: rec.id,
          currency: tripCurrency,
          fromParticipantId: parsed.fromParticipantId,
          toParticipantId: parsed.toParticipantId,
          amountMinor: parsed.amountMinor,
          settlementDate: parsed.settlementDate,
          note: parsed.note,
          idempotencyKey,
        });

        const snapshot = await buildSnapshotAndPersistAlerts(
          deps.repository,
          userId,
          rec
        );
        res.status(created.duplicate ? 200 : 201).json({
          success: true,
          duplicate: created.duplicate,
          data: {
            settlement: created.settlement,
            finance: snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
