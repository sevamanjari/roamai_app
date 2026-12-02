import { z } from "zod";
import { sanitizeUserText } from "./itineraryStateSchemas.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const UpdateTripBudgetSchema = z
  .object({
    expectedVersion: z.number().int().positive().optional(),
    totalBudgetMinor: z.number().int().min(0).max(1_000_000_000).optional(),
    emergencyReserveMinor: z.number().int().min(0).max(1_000_000_000).optional(),
    categoryAllocations: z
      .array(
        z.object({
          categoryId: z.string().min(1).max(80),
          allocatedMinor: z.number().int().min(0).max(1_000_000_000),
        })
      )
      .max(40)
      .optional(),
    resetToAiEstimate: z.boolean().optional(),
    alertsConfig: z
      .object({
        enabled: z.boolean().optional(),
        thresholds: z
          .array(z.number().int().min(10).max(200))
          .max(5)
          .optional(),
        acknowledgeThreshold: z.number().int().min(10).max(200).optional(),
      })
      .optional(),
    roadTripAssumptions: z
      .object({
        distanceKm: z.number().min(0).max(100000).nullable().optional(),
        mileageKmPerUnit: z.number().positive().max(500).nullable().optional(),
        fuelPriceMinor: z.number().int().min(0).max(1_000_000).nullable().optional(),
        vehicleCount: z.number().int().min(1).max(20).optional(),
        isElectric: z.boolean().optional(),
        evEfficiencyKmPerKwh: z.number().positive().max(50).nullable().optional(),
        tollEstimateMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
        parkingEstimateMinor: z
          .number()
          .int()
          .min(0)
          .max(100_000_000)
          .nullable()
          .optional(),
      })
      .optional(),
  })
  .refine(
    (d) =>
      d.totalBudgetMinor !== undefined ||
      d.emergencyReserveMinor !== undefined ||
      d.categoryAllocations !== undefined ||
      d.resetToAiEstimate !== undefined ||
      d.alertsConfig !== undefined ||
      d.roadTripAssumptions !== undefined,
    { message: "At least one budget update field must be supplied." }
  );

export const CreateCustomCategorySchema = z.object({
  name: z
    .string()
    .transform(sanitizeUserText)
    .refine((v) => v.length >= 1 && v.length <= 50, {
      message: "Category name must be 1 to 50 characters.",
    }),
  parentCategoryId: z.string().min(1).max(80).nullable().optional(),
  iconKey: z.string().min(1).max(30).optional().default("tag"),
  includedInBudget: z.boolean().optional().default(true),
});

export const ParticipantOperationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: z
      .string()
      .transform(sanitizeUserText)
      .refine((v) => v.length >= 1 && v.length <= 60, {
        message: "Participant name must be 1 to 60 characters.",
      }),
  }),
  z.object({
    action: z.literal("rename"),
    participantId: z.string().min(1).max(80),
    name: z
      .string()
      .transform(sanitizeUserText)
      .refine((v) => v.length >= 1 && v.length <= 60, {
        message: "Participant name must be 1 to 60 characters.",
      }),
  }),
  z.object({
    action: z.literal("remove"),
    participantId: z.string().min(1).max(80),
  }),
]);

export const CreateExpenseSchema = z.object({
  currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]).optional(),
  amountMinor: z.number().int().positive().max(1_000_000_000),
  categoryId: z.string().min(1).max(80),
  description: z
    .string()
    .transform(sanitizeUserText)
    .refine((v) => v.length >= 1 && v.length <= 160, {
      message: "Description must be 1 to 160 characters.",
    }),
  expenseDate: z.string().regex(DATE_PATTERN, "Expected YYYY-MM-DD date."),
  dayNumber: z.number().int().min(1).max(60).nullable().optional().default(null),
  paidByParticipantId: z.string().min(1).max(80),
  paymentMethod: z
    .enum(["cash", "upi", "card", "bank_transfer", "other"])
    .optional()
    .default("upi"),
  splitMethod: z.enum(["equal", "exact", "percentage", "personal"]),
  participantIds: z.array(z.string().min(1).max(80)).max(40).optional(),
  exactShares: z
    .array(
      z.object({
        participantId: z.string().min(1).max(80),
        amountMinor: z.number().int().min(0).max(1_000_000_000),
      })
    )
    .max(40)
    .optional(),
  percentageShares: z
    .array(
      z.object({
        participantId: z.string().min(1).max(80),
        percentage: z.number().min(0).max(100),
      })
    )
    .max(40)
    .optional(),
  notes: z
    .string()
    .max(500)
    .transform(sanitizeUserText)
    .optional(),
  idempotencyKey: z.string().min(1).max(120).optional(),
});

export const UpdateExpenseSchema = CreateExpenseSchema.extend({
  expectedVersion: z.number().int().positive().optional(),
});

export const RecordSettlementSchema = z
  .object({
    currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]).optional(),
    fromParticipantId: z.string().min(1).max(80),
    toParticipantId: z.string().min(1).max(80),
    amountMinor: z.number().int().positive().max(1_000_000_000),
    settlementDate: z.string().regex(DATE_PATTERN, "Expected YYYY-MM-DD date."),
    note: z
      .string()
      .max(300)
      .transform(sanitizeUserText)
      .optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
  })
  .refine((d) => d.fromParticipantId !== d.toParticipantId, {
    message: "Payer and recipient of a settlement must be different participants.",
  });
