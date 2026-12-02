import mongoose, { Schema, type Document } from "mongoose";
import type {
  BudgetAlertsConfig,
  BudgetCategoryAllocation,
  CurrencyCode,
  ExpenseCategoryDTO,
  ExpensePaymentMethod,
  ExpenseSettlementDTO,
  ExpenseShareAllocation,
  ExpenseSplitMethod,
  RoadTripCostAssumptions,
  TripBudgetDTO,
  TripExpenseDTO,
  TripParticipantDTO,
} from "../types/shared.js";

/**
 * 1. TripBudget Model — Editable user spending budget separate from original AI estimates.
 */
export interface TripBudgetDocument extends Document {
  userId: string;
  itineraryId: string;
  currency: CurrencyCode;
  minorUnitScale: number;
  totalBudgetMinor: number;
  emergencyReserveMinor: number;
  categoryAllocations: BudgetCategoryAllocation[];
  roadTripAssumptions: RoadTripCostAssumptions;
  alertsConfig: BudgetAlertsConfig;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const TripBudgetSchema = new Schema<TripBudgetDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    currency: { type: String, required: true, default: "INR" },
    minorUnitScale: { type: Number, required: true, default: 100 },
    totalBudgetMinor: { type: Number, required: true, min: 0 },
    emergencyReserveMinor: { type: Number, required: true, min: 0, default: 0 },
    categoryAllocations: { type: [Object], default: [] },
    roadTripAssumptions: { type: Schema.Types.Mixed, required: true },
    alertsConfig: {
      type: Schema.Types.Mixed,
      required: true,
      default: { enabled: true, thresholds: [50, 80, 100], triggeredThresholds: [] },
    },
    version: { type: Number, required: true, default: 1 },
  },
  { timestamps: true }
);

TripBudgetSchema.index({ userId: 1, itineraryId: 1 }, { unique: true });

export const TripBudgetModel =
  (mongoose.models.TripBudget as mongoose.Model<TripBudgetDocument>) ||
  mongoose.model<TripBudgetDocument>("TripBudget", TripBudgetSchema);

/**
 * 2. ExpenseCategory Model — Hierarchical system & custom categories per trip.
 */
export interface ExpenseCategoryDocument extends Document {
  userId: string;
  itineraryId: string;
  categoryId: string;
  name: string;
  parentCategoryId: string | null;
  iconKey: string;
  isSystem: boolean;
  includedInBudget: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const ExpenseCategorySchema = new Schema<ExpenseCategoryDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    categoryId: { type: String, required: true },
    name: { type: String, required: true },
    parentCategoryId: { type: String, default: null },
    iconKey: { type: String, required: true, default: "tag" },
    isSystem: { type: Boolean, required: true, default: false },
    includedInBudget: { type: Boolean, required: true, default: true },
    sortOrder: { type: Number, required: true, default: 100 },
  },
  { timestamps: true }
);

ExpenseCategorySchema.index(
  { userId: 1, itineraryId: 1, categoryId: 1 },
  { unique: true }
);

export const ExpenseCategoryModel =
  (mongoose.models.ExpenseCategory as mongoose.Model<ExpenseCategoryDocument>) ||
  mongoose.model<ExpenseCategoryDocument>(
    "ExpenseCategory",
    ExpenseCategorySchema
  );

/**
 * 3. TripParticipant Model — Trip-scoped financial participants (no accounts required).
 */
export interface TripParticipantDocument extends Document {
  userId: string;
  itineraryId: string;
  participantId: string;
  name: string;
  isOwner: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TripParticipantSchema = new Schema<TripParticipantDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    participantId: { type: String, required: true },
    name: { type: String, required: true },
    isOwner: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

TripParticipantSchema.index(
  { userId: 1, itineraryId: 1, participantId: 1 },
  { unique: true }
);

export const TripParticipantModel =
  (mongoose.models.TripParticipant as mongoose.Model<TripParticipantDocument>) ||
  mongoose.model<TripParticipantDocument>(
    "TripParticipant",
    TripParticipantSchema
  );

/**
 * 4. TripExpense Model — Actual spending ledger in integer minor units.
 */
export interface TripExpenseDocument extends Document {
  userId: string;
  itineraryId: string;
  expenseId: string;
  currency: CurrencyCode;
  amountMinor: number;
  categoryId: string;
  description: string;
  expenseDate: string;
  dayNumber: number | null;
  paidByParticipantId: string;
  paymentMethod: ExpensePaymentMethod;
  splitMethod: ExpenseSplitMethod;
  shares: ExpenseShareAllocation[];
  notes?: string;
  idempotencyKey?: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const TripExpenseSchema = new Schema<TripExpenseDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    expenseId: { type: String, required: true },
    currency: { type: String, required: true, default: "INR" },
    amountMinor: { type: Number, required: true, min: 1 },
    categoryId: { type: String, required: true },
    description: { type: String, required: true },
    expenseDate: { type: String, required: true },
    dayNumber: { type: Number, default: null },
    paidByParticipantId: { type: String, required: true },
    paymentMethod: {
      type: String,
      required: true,
      enum: ["cash", "upi", "card", "bank_transfer", "other"],
      default: "upi",
    },
    splitMethod: {
      type: String,
      required: true,
      enum: ["equal", "exact", "percentage", "personal"],
      default: "equal",
    },
    shares: { type: [Object], required: true, default: [] },
    notes: { type: String },
    idempotencyKey: { type: String },
    version: { type: Number, required: true, default: 1 },
  },
  { timestamps: true }
);

TripExpenseSchema.index(
  { userId: 1, itineraryId: 1, expenseId: 1 },
  { unique: true }
);
TripExpenseSchema.index(
  { userId: 1, itineraryId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  }
);
TripExpenseSchema.index({ userId: 1, itineraryId: 1, expenseDate: -1 });

export const TripExpenseModel =
  (mongoose.models.TripExpense as mongoose.Model<TripExpenseDocument>) ||
  mongoose.model<TripExpenseDocument>("TripExpense", TripExpenseSchema);

/**
 * 5. ExpenseSettlement Model — Repayments that settle participant balances without inflating trip expenses.
 */
export interface ExpenseSettlementDocument extends Document {
  userId: string;
  itineraryId: string;
  settlementId: string;
  currency: CurrencyCode;
  fromParticipantId: string;
  toParticipantId: string;
  amountMinor: number;
  settlementDate: string;
  note?: string;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExpenseSettlementSchema = new Schema<ExpenseSettlementDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    settlementId: { type: String, required: true },
    currency: { type: String, required: true, default: "INR" },
    fromParticipantId: { type: String, required: true },
    toParticipantId: { type: String, required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    settlementDate: { type: String, required: true },
    note: { type: String },
    idempotencyKey: { type: String },
  },
  { timestamps: true }
);

ExpenseSettlementSchema.index(
  { userId: 1, itineraryId: 1, settlementId: 1 },
  { unique: true }
);
ExpenseSettlementSchema.index(
  { userId: 1, itineraryId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  }
);

export const ExpenseSettlementModel =
  (mongoose.models
    .ExpenseSettlement as mongoose.Model<ExpenseSettlementDocument>) ||
  mongoose.model<ExpenseSettlementDocument>(
    "ExpenseSettlement",
    ExpenseSettlementSchema
  );

export function toTripBudgetDTO(doc: unknown): TripBudgetDTO {
  const raw = doc as TripBudgetDocument;
  return {
    userId: raw.userId,
    itineraryId: raw.itineraryId,
    currency: raw.currency,
    minorUnitScale: raw.minorUnitScale ?? 100,
    totalBudgetMinor: raw.totalBudgetMinor,
    emergencyReserveMinor: raw.emergencyReserveMinor ?? 0,
    categoryAllocations: (raw.categoryAllocations ?? []).map((a) => ({ ...a })),
    roadTripAssumptions: { ...raw.roadTripAssumptions },
    alertsConfig: {
      enabled: Boolean(raw.alertsConfig?.enabled ?? true),
      thresholds: [...(raw.alertsConfig?.thresholds ?? [50, 80, 100])],
      triggeredThresholds: [...(raw.alertsConfig?.triggeredThresholds ?? [])],
    },
    version: raw.version ?? 1,
    updatedAt:
      raw.updatedAt instanceof Date
        ? raw.updatedAt.toISOString()
        : String(raw.updatedAt),
  };
}

export function toExpenseCategoryDTO(doc: unknown): ExpenseCategoryDTO {
  const raw = doc as ExpenseCategoryDocument;
  return {
    categoryId: raw.categoryId,
    name: raw.name,
    parentCategoryId: raw.parentCategoryId ?? null,
    iconKey: raw.iconKey,
    isSystem: raw.isSystem,
    includedInBudget: raw.includedInBudget,
    sortOrder: raw.sortOrder,
  };
}

export function toTripParticipantDTO(doc: unknown): TripParticipantDTO {
  const raw = doc as TripParticipantDocument;
  return {
    participantId: raw.participantId,
    name: raw.name,
    isOwner: raw.isOwner,
    createdAt:
      raw.createdAt instanceof Date
        ? raw.createdAt.toISOString()
        : String(raw.createdAt),
    updatedAt:
      raw.updatedAt instanceof Date
        ? raw.updatedAt.toISOString()
        : String(raw.updatedAt),
  };
}

export function toTripExpenseDTO(doc: unknown): TripExpenseDTO {
  const raw = doc as TripExpenseDocument;
  return {
    expenseId: raw.expenseId,
    itineraryId: raw.itineraryId,
    currency: raw.currency,
    amountMinor: raw.amountMinor,
    categoryId: raw.categoryId,
    description: raw.description,
    expenseDate: raw.expenseDate,
    dayNumber: raw.dayNumber ?? null,
    paidByParticipantId: raw.paidByParticipantId,
    paymentMethod: raw.paymentMethod,
    splitMethod: raw.splitMethod,
    shares: (raw.shares ?? []).map((s) => ({ ...s })),
    ...(raw.notes ? { notes: raw.notes } : {}),
    version: raw.version ?? 1,
    createdAt:
      raw.createdAt instanceof Date
        ? raw.createdAt.toISOString()
        : String(raw.createdAt),
    updatedAt:
      raw.updatedAt instanceof Date
        ? raw.updatedAt.toISOString()
        : String(raw.updatedAt),
  };
}

export function toExpenseSettlementDTO(doc: unknown): ExpenseSettlementDTO {
  const raw = doc as ExpenseSettlementDocument;
  return {
    settlementId: raw.settlementId,
    itineraryId: raw.itineraryId,
    currency: raw.currency,
    fromParticipantId: raw.fromParticipantId,
    toParticipantId: raw.toParticipantId,
    amountMinor: raw.amountMinor,
    settlementDate: raw.settlementDate,
    ...(raw.note ? { note: raw.note } : {}),
    createdAt:
      raw.createdAt instanceof Date
        ? raw.createdAt.toISOString()
        : String(raw.createdAt),
  };
}
