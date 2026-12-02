import { z } from "zod";
import { sanitizeUserText } from "./itineraryStateSchemas.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const LifecycleTransitionSchema = z.object({
  action: z.enum([
    "start",
    "complete",
    "cancel",
    "reopen_planned",
    "select_day",
  ]),
  timezone: z.string().min(1).max(80).optional(),
  selectedDay: z.number().int().min(1).max(60).optional(),
  visitedDestinations: z
    .array(
      z
        .string()
        .transform(sanitizeUserText)
        .refine((v) => v.length >= 1 && v.length <= 120)
    )
    .max(20)
    .optional(),
  expectedMetadataVersion: z.number().int().positive().optional(),
});

export const ArchiveToggleSchema = z.object({
  archived: z.boolean(),
});

export const EditTripDatesSchema = z
  .object({
    dateMode: z.enum(["fixed", "flexible"]),
    startDate: z.string().regex(DATE_PATTERN).nullable().optional(),
    endDate: z.string().regex(DATE_PATTERN).nullable().optional(),
    preferredMonth: z
      .string()
      .max(40)
      .transform(sanitizeUserText)
      .nullable()
      .optional(),
    flexibleDays: z.number().int().min(1).max(30).optional(),
    timezone: z.string().min(1).max(80).optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine(
    (d) =>
      d.dateMode !== "fixed" || (Boolean(d.startDate) && Boolean(d.endDate)),
    { message: "Fixed dates require both startDate and endDate." }
  );

export const DuplicateTripSchema = z.object({
  title: z
    .string()
    .max(160)
    .transform(sanitizeUserText)
    .optional(),
  copyPersonalNotes: z.boolean().optional().default(false),
});

export const TripHubQuerySchema = z.object({
  filter: z
    .enum([
      "all",
      "upcoming",
      "ongoing",
      "drafts",
      "completed",
      "saved",
      "archived",
    ])
    .optional()
    .default("all"),
  sort: z
    .enum([
      "updated_desc",
      "departure_asc",
      "created_desc",
      "completed_desc",
    ])
    .optional()
    .default("updated_desc"),
  search: z
    .string()
    .max(100)
    .transform(sanitizeUserText)
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  timezone: z.string().min(1).max(80).optional(),
});

export const UpsertDraftSchema = z.object({
  title: z
    .string()
    .max(140)
    .transform(sanitizeUserText)
    .optional(),
  currentStep: z.number().int().min(1).max(7),
  state: z.record(z.unknown()),
});

export const RenameDraftSchema = z.object({
  title: z
    .string()
    .transform(sanitizeUserText)
    .refine((v) => v.length >= 1 && v.length <= 140, {
      message: "Draft title must be 1 to 140 characters.",
    }),
});
