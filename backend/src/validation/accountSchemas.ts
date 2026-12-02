import { z } from "zod";

const CoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const LocationStopSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  stateOrRegion: z.string().trim().max(120).optional(),
  country: z.string().trim().max(100).optional(),
  destinationId: z.string().trim().max(80).optional(),
  coordinates: CoordinatesSchema.optional(),
  source: z.enum(["curated", "manual"]),
  isMandatory: z.boolean(),
});

export const UpdateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s\-()]{6,20}$/, "Enter a valid phone number.")
    .nullable()
    .optional(),
  defaultDepartureCity: z.string().trim().max(120).nullable().optional(),
});

export const RequestEmailChangeSchema = z.object({
  newEmail: z.string().trim().email().max(160),
  confirmCurrentEmail: z.string().trim().email().max(160),
});

export const ConfirmEmailChangeSchema = z.object({
  verificationCode: z.string().trim().min(4).max(32),
});

export const UploadAvatarSchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64Data: z.string().min(16).max(3_200_000),
  fileName: z.string().trim().max(120).optional(),
});

export const UpdateTravelPreferencesSchema = z.object({
  defaultDepartureLocation: LocationStopSchema.nullable().optional(),
  preferredTravelStyle: z
    .enum(["solo", "couple", "friends", "family"])
    .nullable()
    .optional(),
  preferredTransportMode: z
    .enum(["car", "bike", "train", "flight", "bus", "mixed"])
    .nullable()
    .optional(),
  vehicleType: z
    .enum([
      "hatchback",
      "sedan",
      "suv",
      "mpv",
      "cruiser",
      "adventure-bike",
      "scooter",
    ])
    .nullable()
    .optional(),
  fuelType: z
    .enum(["petrol", "diesel", "cng", "electric", "hybrid"])
    .nullable()
    .optional(),
  vehicleEfficiencyKmPerUnit: z.string().trim().max(24).nullable().optional(),
  maxDailyDrivingHours: z.number().min(1).max(16).nullable().optional(),
  accommodationCategory: z
    .enum(["budget", "comfort", "premium", "luxury", "not-required"])
    .nullable()
    .optional(),
  preferredDailyBudgetPerPersonMinor: z
    .number()
    .int()
    .min(0)
    .max(500_000_000)
    .nullable()
    .optional(),
  preferredBudgetCurrency: z
    .enum(["INR", "USD", "EUR", "GBP", "AED"])
    .optional(),
  travelInterests: z
    .array(
      z.enum([
        "Nature",
        "Mountains",
        "Beaches",
        "Adventure",
        "Spiritual",
        "Heritage",
        "Wildlife",
        "Food",
        "Shopping",
        "Snowfall",
        "Hidden Gems",
        "Relaxation",
      ])
    )
    .max(12)
    .optional(),
  travelPace: z
    .enum(["relaxed", "balanced", "explore-maximum"])
    .nullable()
    .optional(),
  dietaryPreferences: z.string().trim().max(240).optional(),
  accessibilityRequirements: z.string().trim().max(300).optional(),
  walkingPreference: z
    .enum([
      "public",
      "cab-auto",
      "rental-two-wheeler",
      "private-car",
      "walking-mix",
    ])
    .nullable()
    .optional(),
  additionalTravelInstructions: z.string().trim().max(500).optional(),
});

export const UpdateApplicationPreferencesSchema = z.object({
  language: z.enum(["en", "hi"]).optional(),
  preferredCurrency: z
    .enum(["INR", "USD", "EUR", "GBP", "AED"])
    .optional(),
  distanceUnit: z.enum(["km", "mi"]).optional(),
  temperatureUnit: z.enum(["C", "F"]).optional(),
  timeFormat: z.enum(["24h", "12h"]).optional(),
  dateFormat: z.enum(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]).optional(),
  fuelEfficiencyUnit: z.enum(["km/L", "L/100km", "mpg"]).optional(),
  appearanceMode: z.enum(["light", "dark", "system"]).optional(),
});

export const UpdatePrivacyPreferencesSchema = z.object({
  aiPersonalizationEnabled: z.boolean().optional(),
  analyticsOptIn: z.boolean().optional(),
});

export const CreateSupportTicketSchema = z.object({
  category: z.enum([
    "bug_report",
    "feature_request",
    "account_help",
    "trip_issue",
    "feedback",
  ]),
  subject: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(2000),
  attachmentMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  attachmentBase64: z.string().min(16).max(1_800_000).optional(),
  attachmentName: z.string().trim().max(120).optional(),
  diagnosticsIncluded: z.boolean().optional(),
  diagnosticsSummary: z.record(z.string().max(120)).optional(),
});

export const DeleteAccountSchema = z.object({
  confirmEmail: z.string().trim().email().max(160),
  confirmPhrase: z.literal("DELETE"),
  reason: z.string().trim().max(300).optional(),
});
