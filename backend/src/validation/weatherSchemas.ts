import { z } from "zod";

export const CoordinatesQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  locationName: z.string().trim().min(1).max(160).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const ClimateQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  month: z.coerce.number().int().min(1).max(12),
  locationName: z.string().trim().min(1).max(160).optional(),
});

export const UpdateNotificationPreferencesSchema = z.object({
  pushEnabled: z.boolean().optional(),
  tripReminders: z.boolean().optional(),
  weatherAlerts: z.boolean().optional(),
  budgetAlerts: z.boolean().optional(),
  activityReminders: z.boolean().optional(),
  aiGenerationUpdates: z.boolean().optional(),
  appAnnouncements: z.boolean().optional(),
  promotionalNotifications: z.boolean().optional(),
  forecastAvailable: z.boolean().optional(),
  significantChanges: z.boolean().optional(),
  heavyPrecipitation: z.boolean().optional(),
  snowfall: z.boolean().optional(),
  extremeTemperatures: z.boolean().optional(),
  strongWinds: z.boolean().optional(),
  officialWarnings: z.boolean().optional(),
  activityDisruptions: z.boolean().optional(),
  preDepartureSummary: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
  quietHoursEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
});

export const RegisterPushTokenSchema = z.object({
  token: z.string().trim().min(10).max(300),
  platform: z.enum(["android", "ios", "web"]),
  deviceLabel: z.string().trim().max(100).optional(),
});

export const RemovePushTokenSchema = z.object({
  token: z.string().trim().min(10).max(300),
});

