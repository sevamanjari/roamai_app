import { z } from "zod";
import type { ShareSectionKey } from "../types/shared.js";

export const SHARE_SECTION_KEYS = [
  "overview",
  "itinerary",
  "route",
  "estimatedBudget",
  "recommendations",
  "packingChecklist",
  "actualExpenses",
  "personalNotes",
] as const satisfies readonly ShareSectionKey[];

export const CreateTripShareSchema = z.object({
  selectedSections: z
    .array(z.enum(SHARE_SECTION_KEYS))
    .min(1, "Select at least one section to share.")
    .max(SHARE_SECTION_KEYS.length)
    .optional(),
  expirationDays: z
    .union([z.literal(7), z.literal(30), z.literal(90), z.null()])
    .optional(),
});

export const OfflineSyncOperationSchema = z.object({
  operationId: z
    .string()
    .trim()
    .min(4)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+$/, "Invalid operationId format."),
  tripId: z.string().trim().min(1).max(120),
  type: z.enum([
    "expense_create",
    "expense_update",
    "expense_delete",
    "activity_status",
    "activity_note",
    "packing_update",
  ]),
  clientTimestamp: z.string().trim().min(10).max(60),
  baseItineraryVersion: z.number().int().positive().optional(),
  baseMetadataVersion: z.number().int().positive().optional(),
  payload: z.record(z.unknown()),
});

export const OfflineSyncBatchSchema = z.object({
  operations: z.array(OfflineSyncOperationSchema).min(1).max(100),
});

