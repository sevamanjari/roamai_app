import type {
  BudgetCategoryAllocation,
  CurrencyCode,
  ExpensePaymentMethod,
  ExpenseSplitMethod,
  TripExpenseDTO,
  TripFinanceSnapshotDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest } from "./backendClient";

export interface ExpenseMutationInput {
  currency?: CurrencyCode;
  amountMinor: number;
  categoryId: string;
  description: string;
  expenseDate: string;
  dayNumber: number | null;
  paidByParticipantId: string;
  paymentMethod: ExpensePaymentMethod;
  splitMethod: ExpenseSplitMethod;
  participantIds?: string[];
  exactShares?: { participantId: string; amountMinor: number }[];
  percentageShares?: { participantId: string; percentage: number }[];
  notes?: string;
  idempotencyKey?: string;
  expectedVersion?: number;
}

export const FinanceService = {
  async getTripFinance(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<TripFinanceSnapshotDTO> {
    return backendRequest<TripFinanceSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/finance`,
      { method: "GET", user }
    );
  },

  async updateBudget(
    itineraryId: string,
    payload: {
      expectedVersion?: number;
      totalBudgetMinor?: number;
      emergencyReserveMinor?: number;
      categoryAllocations?: BudgetCategoryAllocation[];
      resetToAiEstimate?: boolean;
      alertsConfig?: {
        enabled?: boolean;
        thresholds?: number[];
        acknowledgeThreshold?: number;
      };
      roadTripAssumptions?: {
        distanceKm?: number | null;
        mileageKmPerUnit?: number | null;
        fuelPriceMinor?: number | null;
        vehicleCount?: number;
        isElectric?: boolean;
        evEfficiencyKmPerKwh?: number | null;
        tollEstimateMinor?: number | null;
        parkingEstimateMinor?: number | null;
      };
    },
    user?: AuthUser | null
  ): Promise<TripFinanceSnapshotDTO> {
    return backendRequest<TripFinanceSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/budget`,
      { method: "PATCH", user, body: payload }
    );
  },

  async createCustomCategory(
    itineraryId: string,
    payload: {
      name: string;
      parentCategoryId?: string | null;
      iconKey?: string;
      includedInBudget?: boolean;
    },
    user?: AuthUser | null
  ): Promise<TripFinanceSnapshotDTO> {
    return backendRequest<TripFinanceSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/budget/categories`,
      { method: "POST", user, body: payload }
    );
  },

  async manageParticipants(
    itineraryId: string,
    payload:
      | { action: "add"; name: string }
      | { action: "rename"; participantId: string; name: string }
      | { action: "remove"; participantId: string },
    user?: AuthUser | null
  ): Promise<TripFinanceSnapshotDTO> {
    return backendRequest<TripFinanceSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/budget/participants`,
      { method: "PATCH", user, body: payload }
    );
  },

  async createExpense(
    itineraryId: string,
    payload: ExpenseMutationInput,
    user?: AuthUser | null
  ): Promise<{ expense: TripExpenseDTO; finance: TripFinanceSnapshotDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/expenses`,
      {
        method: "POST",
        user,
        headers: payload.idempotencyKey
          ? { "Idempotency-Key": payload.idempotencyKey }
          : {},
        body: payload,
      }
    );
  },

  async updateExpense(
    itineraryId: string,
    expenseId: string,
    payload: ExpenseMutationInput,
    user?: AuthUser | null
  ): Promise<{ expense: TripExpenseDTO; finance: TripFinanceSnapshotDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/expenses/${encodeURIComponent(expenseId)}`,
      { method: "PATCH", user, body: payload }
    );
  },

  async deleteExpense(
    itineraryId: string,
    expenseId: string,
    user?: AuthUser | null
  ): Promise<{ deleted: boolean; finance: TripFinanceSnapshotDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/expenses/${encodeURIComponent(expenseId)}`,
      { method: "DELETE", user }
    );
  },

  async recordSettlement(
    itineraryId: string,
    payload: {
      currency?: CurrencyCode;
      fromParticipantId: string;
      toParticipantId: string;
      amountMinor: number;
      settlementDate: string;
      note?: string;
      idempotencyKey?: string;
    },
    user?: AuthUser | null
  ): Promise<{ finance: TripFinanceSnapshotDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/settlements`,
      {
        method: "POST",
        user,
        headers: payload.idempotencyKey
          ? { "Idempotency-Key": payload.idempotencyKey }
          : {},
        body: payload,
      }
    );
  },
};
