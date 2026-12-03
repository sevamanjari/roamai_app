import { z } from "zod";
import { ALL_ADMIN_PERMISSIONS } from "../models/AdminModels.js";
import type { AdminPermission } from "../types/shared.js";
import { sanitizeUserText } from "./itineraryStateSchemas.js";

const cleanText = (v: string) => sanitizeUserText(v);

function cleanStr(min: number, max: number, message?: string) {
  return z
    .string()
    .trim()
    .min(min, message)
    .max(max, message)
    .transform((v): string => cleanText(v))
    .refine(
      (v) => v.length >= min && v.length <= max,
      message ?? `Must be between ${min} and ${max} characters.`
    );
}

const PermissionEnum = z.enum(
  ALL_ADMIN_PERMISSIONS as unknown as [AdminPermission, ...AdminPermission[]]
);

export const AdminLoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
  deviceLabel: z.string().trim().max(80).optional(),
});

export const AdminMfaVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Expected 6-digit authenticator code."),
});

export const AdminPasswordResetRequestSchema = z.object({
  email: z.string().trim().email().max(160),
});

export const AdminPasswordResetConfirmSchema = z.object({
  email: z.string().trim().email().max(160),
  resetCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Expected 6-digit reset code."),
  newPassword: z
    .string()
    .min(10, "Admin password must be at least 10 characters.")
    .max(128),
});

export const CreateAdminAccountSchema = z.object({
  email: z.string().trim().email().max(160),
  name: cleanStr(2, 80),
  password: z
    .string()
    .min(10, "Admin password must be at least 10 characters.")
    .max(128),
  roleSlug: z.enum([
    "super_admin",
    "operations_manager",
    "content_manager",
    "support_executive",
    "readonly_analyst",
  ]),
  extraPermissions: z.array(PermissionEnum).optional().default([]),
});

export const UpdateAdminRoleAssignmentSchema = z.object({
  roleSlug: z.enum([
    "super_admin",
    "operations_manager",
    "content_manager",
    "support_executive",
    "readonly_analyst",
  ]),
  extraPermissions: z.array(PermissionEnum).optional(),
  isActive: z.boolean().optional(),
  reason: cleanStr(3, 300),
});

export const UpdateRolePermissionsSchema = z.object({
  permissions: z.array(PermissionEnum),
  reason: cleanStr(3, 300),
});

export const SuspendUserSchema = z.object({
  reason: cleanStr(5, 400, "Suspension reason must be 5 to 400 characters."),
});

export const RestoreUserSchema = z.object({
  reason: cleanStr(3, 400),
});

export const UpdateUserLimitsSchema = z.object({
  dailyGenerationLimit: z.number().int().min(0).max(500).nullable(),
  dailyAssistantLimit: z.number().int().min(0).max(1000).nullable(),
  reason: cleanStr(3, 300),
});

export const DestinationUpsertSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, "Destination id must be lowercase alphanumeric/hyphenated.")
    .min(2)
    .max(60)
    .optional(),
  name: cleanStr(2, 80),
  cities: z.array(cleanStr(1, 80)).min(1).max(15),
  stateOrRegion: cleanStr(2, 80),
  region: cleanStr(2, 80),
  country: cleanStr(2, 80).default("India"),
  coverImage: z.string().trim().max(400_000).optional().default(""),
  imageAttribution: cleanStr(0, 200).nullable().optional().default(null),
  shortDescription: cleanStr(10, 600),
  categories: z.array(cleanStr(1, 60)).min(1).max(8),
  recommendedMonths: z
    .array(
      z.enum([
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ])
    )
    .min(1)
    .max(12),
  recommendedDuration: z.object({
    minDays: z.number().int().min(1).max(30),
    maxDays: z.number().int().min(1).max(30),
    label: cleanStr(2, 40),
  }),
  estimatedDailyExpenses: z
    .object({
      currency: z.literal("INR").default("INR"),
      minPerPersonPerDay: z.number().int().min(100).max(500_000),
      maxPerPersonPerDay: z.number().int().min(100).max(500_000),
      tier: z.enum(["budget", "moderate", "luxury"]),
      note: cleanStr(3, 240),
    })
    .optional(),
  coordinates: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  majorAttractions: z.array(cleanStr(1, 140)).min(1).max(20),
  travelTips: z.array(cleanStr(1, 240)).max(20).optional().default([]),
  travelConsiderations: z.array(cleanStr(1, 240)).max(20).optional().default([]),
  informationSources: z.array(cleanStr(1, 240)).max(15).optional().default([]),
  isFeatured: z.boolean().optional().default(false),
  displayPriority: z.number().int().min(1).max(10_000).optional().default(100),
  verifiedAt: z.string().datetime().nullable().optional(),
});

export const DestinationLifecycleSchema = z.object({
  status: z.enum(["draft", "published", "archived"]),
  reason: cleanStr(0, 300).optional(),
});

export const DestinationImageUploadSchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64Data: z.string().min(16).max(3_200_000),
  attribution: cleanStr(3, 200),
  rightsConfirmed: z.literal(true),
});

export const UpdateAIConfigSchema = z.object({
  approvedAiModel: z
    .enum([
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash",
    ])
    .optional(),
  dailyItineraryGenerationLimit: z.number().int().min(1).max(200).optional(),
  dailyAssistantRequestLimit: z.number().int().min(1).max(500).optional(),
  maxTripDays: z.number().int().min(1).max(30).optional(),
  aiMaxInputChars: z.number().int().min(100).max(4000).optional(),
  aiMaxOutputTokens: z.number().int().min(512).max(16384).optional(),
  aiRequestTimeoutMs: z.number().int().min(5000).max(120000).optional(),
  aiMaxRetries: z.number().int().min(0).max(5).optional(),
  aiGenerationEnabled: z.boolean().optional(),
  aiAssistantEnabled: z.boolean().optional(),
  aiDiscoveryEnabled: z.boolean().optional(),
  reason: cleanStr(3, 300),
});

export const CreatePromptDraftSchema = z.object({
  feature: z.enum(["discovery", "itinerary", "assistant"]),
  version: z.string().trim().min(2).max(40),
  title: cleanStr(3, 100),
  editableGuidance: cleanStr(10, 2000),
  changeNote: cleanStr(3, 300),
});

export const UpsertPricingVersionSchema = z.object({
  provider: z.enum([
    "gemini",
    "geoapify",
    "google_maps",
    "open_meteo",
    "openweather",
    "curated",
  ]),
  service: z.enum(["ai", "maps", "geocoding", "routing", "weather"]),
  modelOrTier: cleanStr(2, 80),
  unitType: z.enum(["per_1m_tokens", "per_1k_requests", "per_request"]),
  inputRate: z.number().min(0).max(1000).nullable(),
  outputRate: z.number().min(0).max(1000).nullable(),
  flatRequestRate: z.number().min(0).max(1000).nullable(),
  pricingAvailable: z.boolean(),
  effectiveFrom: z.string().datetime(),
  notes: cleanStr(0, 300).optional().default(""),
});

export const InvoiceReconciliationSchema = z.object({
  provider: z.enum([
    "gemini",
    "geoapify",
    "google_maps",
    "open_meteo",
    "openweather",
    "curated",
  ]),
  billingPeriod: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Expected YYYY-MM billing period."),
  actualBilledUsd: z.number().min(0).max(1_000_000),
  invoiceReference: cleanStr(2, 100),
  notes: cleanStr(0, 300).optional().default(""),
});

export const UpdateCostControlsSchema = z.object({
  dailyEstimatedSpendLimitUsd: z.number().min(0).max(100_000).nullable().optional(),
  monthlyEstimatedSpendLimitUsd: z.number().min(0).max(1_000_000).nullable().optional(),
  warningThresholdPct: z.number().int().min(10).max(100).optional(),
  emergencyAiDisabled: z.boolean().optional(),
  emergencyDisableReason: cleanStr(0, 300).nullable().optional(),
  exceededPolicy: z
    .enum(["warn_only", "throttle_ai", "disable_new_generation"])
    .optional(),
  reason: cleanStr(3, 300),
});

export const AdminUpdateTicketSchema = z.object({
  status: z
    .enum([
      "submitted",
      "open",
      "in_review",
      "in_progress",
      "awaiting_user",
      "resolved",
      "closed",
    ])
    .optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  assignedAdminId: z.string().trim().max(80).nullable().optional(),
  replyMessage: cleanStr(1, 2000).optional(),
  internalNote: cleanStr(1, 2000).optional(),
  notifyUser: z.boolean().optional().default(true),
});

export const CreateAnnouncementSchema = z.object({
  title: cleanStr(3, 120),
  body: cleanStr(5, 1000),
  audience: z.enum(["all_opted_in", "active_last_30d", "upcoming_trip_owners"]),
  scheduledFor: z.string().datetime().nullable().optional().default(null),
  testModeOnly: z.boolean().optional().default(true),
});

export const SendAnnouncementSchema = z.object({
  confirmMassDelivery: z.literal(true),
});

export const UpdateAppConfigSchema = z.object({
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: cleanStr(5, 300).optional(),
  minSupportedAppVersion: z.string().trim().regex(/^\d+\.\d+\.\d+$/).optional(),
  recommendedAppVersion: z.string().trim().regex(/^\d+\.\d+\.\d+$/).optional(),
  weatherRefreshIntervalMinutes: z.number().int().min(15).max(1440).optional(),
  notificationDailyCapPerUser: z.number().int().min(1).max(50).optional(),
  defaultCurrency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]).optional(),
  defaultLanguage: z.enum(["en", "hi"]).optional(),
  featureFlags: z
    .object({
      aiGenerationEnabled: z.boolean().optional(),
      aiAssistantEnabled: z.boolean().optional(),
      aiDiscoveryEnabled: z.boolean().optional(),
      exploreRemoteCatalogueEnabled: z.boolean().optional(),
      weatherMonitoringEnabled: z.boolean().optional(),
      tripSharingEnabled: z.boolean().optional(),
      offlineSyncEnabled: z.boolean().optional(),
      analyticsCollectionEnabled: z.boolean().optional(),
    })
    .optional(),
  changeNote: cleanStr(3, 300),
});

export const TrackAnalyticsEventSchema = z.object({
  eventName: z.enum([
    "user_registered",
    "first_trip_created",
    "itinerary_generated",
    "itinerary_failed",
    "ai_modified",
    "trip_saved",
    "journey_started",
    "journey_completed",
    "pdf_exported",
    "trip_shared",
    "offline_downloaded",
  ]),
  metadata: z
    .record(
      z.string().max(40),
      z.union([z.string().max(120), z.number(), z.boolean(), z.null()])
    )
    .optional()
    .default({}),
});
