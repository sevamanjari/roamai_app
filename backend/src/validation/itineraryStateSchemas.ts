import { z } from "zod";

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function sanitizeUserText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

export function isSafeRecordKey(key: string): boolean {
  return SAFE_KEY_PATTERN.test(key) && !RESERVED_KEYS.has(key);
}

export const UpdateMetadataSchema = z
  .object({
    isSaved: z.boolean().optional(),
    customTitle: z
      .string()
      .max(180)
      .transform(sanitizeUserText)
      .nullable()
      .optional(),
  })
  .refine(
    (data) => data.isSaved !== undefined || data.customTitle !== undefined,
    { message: "At least one metadata field must be provided." }
  )
  .refine(
    (data) =>
      data.customTitle === undefined ||
      data.customTitle === null ||
      data.customTitle.length === 0 ||
      data.customTitle.length <= 160,
    { message: "Trip title must be 160 characters or fewer." }
  );

export const UpdateActivityStateSchema = z
  .object({
    status: z.enum(["pending", "completed", "skipped"]).optional(),
    note: z
      .string()
      .max(1200)
      .transform(sanitizeUserText)
      .nullable()
      .optional(),
  })
  .refine((data) => data.status !== undefined || data.note !== undefined, {
    message: "At least one activity update (status or note) must be provided.",
  })
  .refine(
    (data) =>
      data.note === undefined ||
      data.note === null ||
      data.note.length <= 1000,
    { message: "Personal note must be 1000 characters or fewer." }
  );

export const UpdatePackingSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggleBuiltIn"),
    itemId: z.string().min(1).max(80),
    packed: z.boolean(),
  }),
  z.object({
    action: z.literal("addCustom"),
    item: z
      .string()
      .transform(sanitizeUserText)
      .refine((v) => v.length >= 1 && v.length <= 140, {
        message: "Packing item name must be 1 to 140 characters.",
      }),
    category: z
      .string()
      .transform(sanitizeUserText)
      .refine((v) => v.length >= 1 && v.length <= 60, {
        message: "Category must be 1 to 60 characters.",
      })
      .default("Personal"),
    essential: z.boolean().optional().default(false),
  }),
  z.object({
    action: z.literal("toggleCustom"),
    itemId: z.string().min(1).max(80),
    packed: z.boolean(),
  }),
  z.object({
    action: z.literal("removeCustom"),
    itemId: z.string().min(1).max(80),
  }),
  z.object({
    action: z.literal("resetAll"),
  }),
]);

export type PackingUpdateOperation = z.infer<typeof UpdatePackingSchema>;
