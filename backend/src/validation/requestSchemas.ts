import { z } from "zod";
import { envConfig } from "../config/env.js";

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

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function createTripPlanningRequestSchema(
  maxTripDays = envConfig.aiMaxTripDays
) {
  return z
    .object({
      requestId: z.string().min(1).max(100),
      accountId: z.string().min(1).max(120),
      mode: z.enum(["known", "discovery"]),
      origin: LocationStopSchema,
      destinations: z.array(LocationStopSchema).max(10),
      journeyType: z.enum(["round-trip", "one-way"]),
      dates: z.object({
        dateMode: z.enum(["fixed", "flexible"]),
        startDate: z.string().max(20),
        endDate: z.string().max(20),
        flexibleDays: z.number().int().min(1).max(maxTripDays),
        preferredMonth: z.string().max(20).nullable(),
        computedDays: z.number().int().min(1).max(maxTripDays),
      }),
      travellers: z
        .object({
          type: z.enum(["solo", "couple", "friends", "family"]),
          adults: z.number().int().min(1).max(20),
          children: z.number().int().min(0).max(12),
          childAgeGroups: z.array(z.enum(["0-2", "3-7", "8-12", "13-17"])).max(4),
          seniors: z.number().int().min(0).max(20),
          accessibilityNeeds: z.string().max(300),
          totalTravellers: z.number().int().min(1).max(32),
        })
        .refine((t) => t.seniors <= t.adults, {
          message: "Senior citizens count cannot exceed adults count.",
        })
        .refine((t) => t.adults + t.children === t.totalTravellers, {
          message: "totalTravellers must equal adults + children.",
        })
        .refine((t) => t.type !== "solo" || t.totalTravellers === 1, {
          message: "Solo travel must have exactly 1 traveller.",
        }),
      transport: z.object({
        mode: z.enum(["car", "bike", "train", "flight", "bus", "mixed"]),
        vehicleDetails: z.object({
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
            .optional(),
          fuelType: z
            .enum(["petrol", "diesel", "cng", "electric", "hybrid"])
            .optional(),
          mileageKmPerUnit: z.string().max(20).optional(),
          evRangeKm: z.string().max(20).optional(),
          chargingPreference: z
            .enum(["fast-dc", "overnight-hotel", "any"])
            .optional(),
          maxDrivingHoursPerDay: z.string().max(10).optional(),
        }),
        transitDetails: z.object({
          preferredClass: z
            .enum([
              "economy",
              "premium-economy",
              "business",
              "sleeper",
              "3ac",
              "2ac",
              "1ac",
              "chair-car",
            ])
            .optional(),
          journeyPreference: z.string().max(200).optional(),
        }),
        localTransport: z.enum([
          "public",
          "cab-auto",
          "rental-two-wheeler",
          "private-car",
          "walking-mix",
        ]),
      }),
      budget: z.object({
        currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]),
        scope: z.enum(["per-person", "total-trip"]),
        amount: z.number().positive().max(100_000_000),
        isFlexible: z.boolean(),
        includesTransport: z.boolean(),
        includesAccommodation: z.boolean(),
        accommodationPreference: z.enum([
          "budget",
          "comfort",
          "premium",
          "luxury",
          "not-required",
        ]),
        totalGroupBudget: z.number().positive().max(500_000_000),
      }),
      preferences: z.object({
        interests: z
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
          .min(1)
          .max(12),
        pace: z.enum(["relaxed", "balanced", "explore-maximum"]),
        dietaryPreferences: z.string().max(200),
        specialRequirements: z.string().max(300),
        additionalInstructions: z.string().max(600),
      }),
      createdAt: z.string().max(60),
    })
    .superRefine((req, ctx) => {
      if (req.mode === "known" && req.destinations.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["destinations"],
          message: "At least one destination is required in known destination mode.",
        });
      }
      if (req.dates.dateMode === "fixed") {
        if (
          !DATE_PATTERN.test(req.dates.startDate) ||
          !DATE_PATTERN.test(req.dates.endDate)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["dates"],
            message: "Fixed dates must use YYYY-MM-DD format.",
          });
        } else if (req.dates.endDate < req.dates.startDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["dates", "endDate"],
            message: "Return date cannot be earlier than departure date.",
          });
        }
      }
    });
}

export const DiscoveryRequestSchema = z.object({
  origin: LocationStopSchema,
  durationDays: z.number().int().min(1).max(envConfig.aiMaxTripDays),
  preferredMonth: z.string().max(20).nullable().optional(),
  budget: z.object({
    currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]),
    totalGroupBudget: z.number().positive().max(500_000_000),
    perPersonBudget: z.number().positive().max(100_000_000),
    isFlexible: z.boolean().optional(),
  }),
  interests: z.array(z.string().min(1).max(40)).min(1).max(12),
  transportMode: z.enum(["car", "bike", "train", "flight", "bus", "mixed"]),
  travellers: z
    .object({
      type: z.enum(["solo", "couple", "friends", "family"]),
      adults: z.number().int().min(1).max(20),
      children: z.number().int().min(0).max(12),
      seniors: z.number().int().min(0).max(20),
    })
    .refine((t) => t.seniors <= t.adults, {
      message: "Senior citizens count cannot exceed adults count.",
    }),
  additionalInstructions: z.string().max(400).optional(),
});

export type ValidatedDiscoveryRequest = z.infer<typeof DiscoveryRequestSchema>;
