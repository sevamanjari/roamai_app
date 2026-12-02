import { z } from "zod";
import { sanitizeUserText } from "./itineraryStateSchemas.js";

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const ASSISTANT_INTENTS = [
  "general_question",
  "activity_modification",
  "day_modification",
  "destination_modification",
  "budget_optimization",
  "route_optimization",
  "transportation_modification",
  "accommodation_modification",
  "trip_extension",
  "trip_shortening",
  "preference_modification",
  "clarification_required",
] as const;

export const ALLOWED_MODIFICATION_OPS = [
  "add_activity",
  "replace_activity",
  "remove_activity",
  "adjust_activity_timing",
  "modify_day",
  "add_destination",
  "remove_destination",
  "extend_trip",
  "shorten_trip",
  "update_accommodation",
  "update_transportation",
  "optimize_budget",
  "optimize_route",
] as const;

export const AssistantContextInputSchema = z
  .object({
    entrySource: z
      .enum(["itinerary", "day", "activity", "budget", "route"])
      .default("itinerary"),
    selectedDayNumber: z.number().int().min(1).max(60).nullable().optional(),
    selectedActivityId: z.string().min(1).max(120).nullable().optional(),
    selectedActivityName: z.string().min(1).max(160).nullable().optional(),
    focusNote: z
      .string()
      .max(240)
      .transform(sanitizeUserText)
      .optional(),
  })
  .optional();

export function createSendAssistantMessageSchema(maxInstructionChars: number) {
  return z.object({
    conversationId: z.string().min(1).max(120).optional(),
    instruction: z
      .string()
      .transform(sanitizeUserText)
      .refine((v) => v.length >= 1, {
        message: "Please enter a question or modification instruction.",
      })
      .refine((v) => v.length <= maxInstructionChars, {
        message: `Instruction exceeds the maximum limit of ${maxInstructionChars} characters.`,
      }),
    context: AssistantContextInputSchema,
    idempotencyKey: z.string().min(1).max(120).optional(),
  });
}

export const CreateConversationSchema = z.object({
  title: z
    .string()
    .max(80)
    .transform(sanitizeUserText)
    .optional(),
});

export const ApplyProposalSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  confirmConflicts: z.boolean().optional().default(false),
});

export const RejectProposalSchema = z.object({
  reason: z
    .string()
    .max(300)
    .transform(sanitizeUserText)
    .optional(),
});

// ============================================================
// AI Output Validation Schemas
// ============================================================

export const AssistantIntentRawSchema = z.object({
  intent: z.enum(ASSISTANT_INTENTS),
  confidence: z.number().min(0).max(1).default(0.8),
  needsClarification: z.boolean().default(false),
  clarificationQuestions: z.array(z.string().min(3).max(220)).max(3).default([]),
  affectedDays: z.array(z.number().int().min(1).max(60)).max(30).default([]),
  targetActivityId: z.string().max(120).nullable().optional(),
  explicitConfirmationForCompleted: z.boolean().default(false),
  reasoning: z.string().max(240).optional(),
});

export const AssistantQARawSchema = z.object({
  answer: z.string().min(5).max(2400),
  verifiedFactsUsed: z.array(z.string().min(2).max(240)).max(8).default([]),
  generalSuggestionsNote: z.string().max(400).default(""),
  limitations: z.array(z.string().min(2).max(240)).max(6).default([]),
  followUpSuggestions: z.array(z.string().min(3).max(90)).max(4).default([]),
});

export const AssistantActivityPayloadSchema = z.object({
  id: z.string().min(1).max(100).optional(),
  name: z.string().min(2).max(140),
  description: z.string().min(4).max(400),
  category: z.string().min(1).max(60),
  location: z.string().min(1).max(160),
  schedule: z.object({
    period: z.enum(["morning", "afternoon", "evening", "night"]),
    startTime: z
      .string()
      .regex(TIME_PATTERN, "Expected HH:MM 24h time")
      .optional(),
    endTime: z
      .string()
      .regex(TIME_PATTERN, "Expected HH:MM 24h time")
      .optional(),
  }),
  estimatedDurationMinutes: z.number().int().positive().max(1440).nullable(),
  estimatedCost: z
    .object({
      amount: z.number().nonnegative().nullable(),
      currency: z.string().min(1).max(10),
      scope: z.enum(["per-person", "group", "unknown"]),
      note: z.string().max(160).optional(),
    })
    .optional(),
  isMandatory: z.boolean().default(false),
});

export const AssistantModificationOpSchema = z.object({
  op: z.enum(ALLOWED_MODIFICATION_OPS),
  dayNumber: z.number().int().min(1).max(60).optional(),
  targetActivityId: z.string().min(1).max(120).optional(),
  targetActivityName: z.string().min(1).max(160).optional(),
  newActivity: AssistantActivityPayloadSchema.optional(),
  timing: z
    .object({
      period: z.enum(["morning", "afternoon", "evening", "night"]).optional(),
      startTime: z
        .string()
        .regex(TIME_PATTERN, "Expected HH:MM 24h time")
        .optional(),
      endTime: z
        .string()
        .regex(TIME_PATTERN, "Expected HH:MM 24h time")
        .optional(),
    })
    .optional(),
  dayUpdate: z
    .object({
      title: z.string().min(2).max(160).optional(),
      theme: z.string().min(2).max(120).optional(),
      primaryDestination: z.string().min(1).max(120).optional(),
      overnightStay: z
        .object({
          area: z.string().min(1).max(140),
          style: z.string().min(1).max(100),
          estimatedCostPerNight: z.number().nonnegative().nullable().optional(),
          note: z.string().max(200).optional(),
        })
        .optional(),
    })
    .optional(),
  destinationName: z.string().min(1).max(120).optional(),
  insertAfterDestination: z.string().max(120).nullable().optional(),
  deltaDays: z.number().int().min(-10).max(10).optional(),
  newDayTemplate: z
    .object({
      title: z.string().min(2).max(160),
      theme: z.string().min(2).max(120),
      primaryDestination: z.string().min(1).max(120),
      activities: z.array(AssistantActivityPayloadSchema).min(1).max(6),
      overnightStay: z
        .object({
          area: z.string().min(1).max(140),
          style: z.string().min(1).max(100),
          estimatedCostPerNight: z.number().nonnegative().nullable().optional(),
          note: z.string().max(200).optional(),
        })
        .optional(),
    })
    .optional(),
  removeDayNumbers: z.array(z.number().int().min(1).max(60)).max(10).optional(),
  accommodationPreference: z
    .enum(["budget", "comfort", "premium", "luxury", "not-required"])
    .optional(),
  transportMode: z
    .enum(["car", "bike", "train", "flight", "bus", "mixed"])
    .optional(),
  localTransport: z
    .enum([
      "private-car",
      "rental-two-wheeler",
      "public-transit",
      "cabs-autos",
      "walking",
    ])
    .optional(),
  routeDestinationOrder: z
    .array(z.string().min(1).max(120))
    .min(1)
    .max(12)
    .optional(),
  reason: z.string().min(2).max(260),
});

export const AssistantModificationRawSchema = z.object({
  summary: z.string().min(4).max(320),
  assistantReply: z.string().min(4).max(1400),
  needsClarification: z.boolean().default(false),
  clarificationQuestions: z.array(z.string().min(3).max(220)).max(3).default([]),
  operations: z.array(AssistantModificationOpSchema).max(12).default([]),
  warnings: z.array(z.string().min(2).max(240)).max(8).default([]),
  limitations: z.array(z.string().min(2).max(240)).max(6).default([]),
  alternativeSuggestions: z.array(z.string().min(3).max(240)).max(5).default([]),
});
