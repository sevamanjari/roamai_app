import mongoose, { Schema, type Document } from "mongoose";
import type {
  DevicePushTokenDTO,
  NotificationPreferenceDTO,
  TravelWeatherAlertDTO,
  TripWeatherSnapshotDTO,
  WeatherAlertSourceKind,
  WeatherAlertType,
} from "../types/shared.js";

/**
 * 1. WeatherCache — Geo-quantized provider response cache with TTL index.
 */
export interface WeatherCacheDocument extends Document {
  cacheKey: string;
  kind: "forecast" | "climate";
  provider: string;
  payload: unknown;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WeatherCacheSchema = new Schema<WeatherCacheDocument>(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    kind: { type: String, required: true, enum: ["forecast", "climate"] },
    provider: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

WeatherCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WeatherCacheModel =
  (mongoose.models.WeatherCache as mongoose.Model<WeatherCacheDocument>) ||
  mongoose.model<WeatherCacheDocument>("WeatherCache", WeatherCacheSchema);

/**
 * 2. TripWeatherSnapshot — Owned per-trip cached weather & impact assessment snapshot.
 */
export interface TripWeatherSnapshotDocument extends Document {
  userId: string;
  itineraryId: string;
  itineraryVersion: number;
  snapshot: TripWeatherSnapshotDTO;
  lastRefreshedAt: Date;
  nextRefreshDueAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TripWeatherSnapshotSchema = new Schema<TripWeatherSnapshotDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    itineraryVersion: { type: Number, required: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    lastRefreshedAt: { type: Date, required: true },
    nextRefreshDueAt: { type: Date, required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

TripWeatherSnapshotSchema.index(
  { userId: 1, itineraryId: 1 },
  { unique: true }
);

export const TripWeatherSnapshotModel =
  (mongoose.models
    .TripWeatherSnapshot as mongoose.Model<TripWeatherSnapshotDocument>) ||
  mongoose.model<TripWeatherSnapshotDocument>(
    "TripWeatherSnapshot",
    TripWeatherSnapshotSchema
  );

/**
 * 3. TravelWeatherAlert — Deduplicated user-facing weather & impact alerts.
 */
export interface TravelWeatherAlertDocument extends Document {
  alertId: string;
  userId: string;
  tripId: string;
  dedupKey: string;
  alertType: WeatherAlertType;
  sourceKind: WeatherAlertSourceKind;
  sourceLabel: string;
  severity: "info" | "warning" | "critical";
  affectedDestination: string;
  affectedDate: string | null;
  dayNumber: number | null;
  title: string;
  message: string;
  preparationGuidance: string[];
  isRead: boolean;
  resolvedAt: Date | null;
  lastNotifiedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TravelWeatherAlertSchema = new Schema<TravelWeatherAlertDocument>(
  {
    alertId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    tripId: { type: String, required: true, index: true },
    dedupKey: { type: String, required: true },
    alertType: { type: String, required: true },
    sourceKind: { type: String, required: true },
    sourceLabel: { type: String, required: true },
    severity: {
      type: String,
      required: true,
      enum: ["info", "warning", "critical"],
    },
    affectedDestination: { type: String, required: true },
    affectedDate: { type: String, default: null },
    dayNumber: { type: Number, default: null },
    title: { type: String, required: true },
    message: { type: String, required: true },
    preparationGuidance: { type: [String], default: [] },
    isRead: { type: Boolean, default: false, index: true },
    resolvedAt: { type: Date, default: null },
    lastNotifiedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

TravelWeatherAlertSchema.index({ userId: 1, dedupKey: 1 }, { unique: true });
TravelWeatherAlertSchema.index({ userId: 1, createdAt: -1 });

export const TravelWeatherAlertModel =
  (mongoose.models
    .TravelWeatherAlert as mongoose.Model<TravelWeatherAlertDocument>) ||
  mongoose.model<TravelWeatherAlertDocument>(
    "TravelWeatherAlert",
    TravelWeatherAlertSchema
  );

/**
 * 4. NotificationPreference — Account-scoped alert & quiet-hour settings.
 */
export interface NotificationPreferenceDocument extends Document {
  userId: string;
  pushEnabled: boolean;
  tripReminders: boolean;
  weatherAlerts: boolean;
  budgetAlerts: boolean;
  activityReminders: boolean;
  aiGenerationUpdates: boolean;
  appAnnouncements: boolean;
  promotionalNotifications: boolean;
  forecastAvailable: boolean;
  significantChanges: boolean;
  heavyPrecipitation: boolean;
  snowfall: boolean;
  extremeTemperatures: boolean;
  strongWinds: boolean;
  officialWarnings: boolean;
  activityDisruptions: boolean;
  preDepartureSummary: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationPreferenceSchema = new Schema<NotificationPreferenceDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    pushEnabled: { type: Boolean, default: false },
    tripReminders: { type: Boolean, default: true },
    weatherAlerts: { type: Boolean, default: true },
    budgetAlerts: { type: Boolean, default: true },
    activityReminders: { type: Boolean, default: true },
    aiGenerationUpdates: { type: Boolean, default: true },
    appAnnouncements: { type: Boolean, default: false },
    promotionalNotifications: { type: Boolean, default: false },
    forecastAvailable: { type: Boolean, default: true },
    significantChanges: { type: Boolean, default: true },
    heavyPrecipitation: { type: Boolean, default: true },
    snowfall: { type: Boolean, default: true },
    extremeTemperatures: { type: Boolean, default: true },
    strongWinds: { type: Boolean, default: true },
    officialWarnings: { type: Boolean, default: true },
    activityDisruptions: { type: Boolean, default: true },
    preDepartureSummary: { type: Boolean, default: true },
    quietHoursStart: { type: String, default: "22:00" },
    quietHoursEnd: { type: String, default: "07:00" },
  },
  { timestamps: true }
);

export const NotificationPreferenceModel =
  (mongoose.models
    .NotificationPreference as mongoose.Model<NotificationPreferenceDocument>) ||
  mongoose.model<NotificationPreferenceDocument>(
    "NotificationPreference",
    NotificationPreferenceSchema
  );

/**
 * 5. DevicePushToken — Protected per-account Expo push registration records.
 */
export interface DevicePushTokenDocument extends Document {
  userId: string;
  token: string;
  platform: "android" | "ios" | "web";
  deviceLabel?: string;
  isValid: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DevicePushTokenSchema = new Schema<DevicePushTokenDocument>(
  {
    userId: { type: String, required: true, index: true },
    token: { type: String, required: true },
    platform: {
      type: String,
      required: true,
      enum: ["android", "ios", "web"],
    },
    deviceLabel: { type: String },
    isValid: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

DevicePushTokenSchema.index({ userId: 1, token: 1 }, { unique: true });

export const DevicePushTokenModel =
  (mongoose.models.DevicePushToken as mongoose.Model<DevicePushTokenDocument>) ||
  mongoose.model<DevicePushTokenDocument>(
    "DevicePushToken",
    DevicePushTokenSchema
  );

/**
 * 6. WeatherMonitorLock — Persistent lease lock preventing duplicate worker sweeps.
 */
export interface WeatherMonitorLockDocument extends Document {
  lockId: string;
  lockedBy: string;
  leaseExpiresAt: Date;
  updatedAt: Date;
}

const WeatherMonitorLockSchema = new Schema<WeatherMonitorLockDocument>(
  {
    lockId: { type: String, required: true, unique: true },
    lockedBy: { type: String, required: true },
    leaseExpiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

export const WeatherMonitorLockModel =
  (mongoose.models
    .WeatherMonitorLock as mongoose.Model<WeatherMonitorLockDocument>) ||
  mongoose.model<WeatherMonitorLockDocument>(
    "WeatherMonitorLock",
    WeatherMonitorLockSchema
  );

export function createDefaultNotificationPreference(
  userId: string,
  now: Date = new Date()
): NotificationPreferenceDTO {
  return {
    userId,
    pushEnabled: false,
    tripReminders: true,
    weatherAlerts: true,
    budgetAlerts: true,
    activityReminders: true,
    aiGenerationUpdates: true,
    appAnnouncements: false,
    promotionalNotifications: false,
    forecastAvailable: true,
    significantChanges: true,
    heavyPrecipitation: true,
    snowfall: true,
    extremeTemperatures: true,
    strongWinds: true,
    officialWarnings: true,
    activityDisruptions: true,
    preDepartureSummary: true,
    quietHoursStart: "22:00",
    quietHoursEnd: "07:00",
    updatedAt: now.toISOString(),
  };
}

export function toNotificationPreferenceDTO(
  doc: NotificationPreferenceDocument
): NotificationPreferenceDTO {
  return {
    userId: doc.userId,
    pushEnabled: Boolean(doc.pushEnabled),
    tripReminders: doc.tripReminders ?? true,
    weatherAlerts: doc.weatherAlerts ?? true,
    budgetAlerts: doc.budgetAlerts ?? true,
    activityReminders: doc.activityReminders ?? true,
    aiGenerationUpdates: doc.aiGenerationUpdates ?? true,
    appAnnouncements: Boolean(doc.appAnnouncements),
    promotionalNotifications: Boolean(doc.promotionalNotifications),
    forecastAvailable: Boolean(doc.forecastAvailable),
    significantChanges: Boolean(doc.significantChanges),
    heavyPrecipitation: Boolean(doc.heavyPrecipitation),
    snowfall: Boolean(doc.snowfall),
    extremeTemperatures: Boolean(doc.extremeTemperatures),
    strongWinds: Boolean(doc.strongWinds),
    officialWarnings: Boolean(doc.officialWarnings),
    activityDisruptions: Boolean(doc.activityDisruptions),
    preDepartureSummary: Boolean(doc.preDepartureSummary),
    quietHoursStart: doc.quietHoursStart ?? null,
    quietHoursEnd: doc.quietHoursEnd ?? null,
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

export function toTravelWeatherAlertDTO(
  doc: TravelWeatherAlertDocument
): TravelWeatherAlertDTO {
  return {
    alertId: doc.alertId,
    tripId: doc.tripId,
    dedupKey: doc.dedupKey,
    alertType: doc.alertType,
    sourceKind: doc.sourceKind,
    sourceLabel: doc.sourceLabel,
    severity: doc.severity,
    affectedDestination: doc.affectedDestination,
    affectedDate: doc.affectedDate ?? null,
    dayNumber: doc.dayNumber ?? null,
    title: doc.title,
    message: doc.message,
    preparationGuidance: [...(doc.preparationGuidance ?? [])],
    isRead: Boolean(doc.isRead),
    resolvedAt: doc.resolvedAt ? new Date(doc.resolvedAt).toISOString() : null,
    createdAt: new Date(doc.createdAt).toISOString(),
    lastNotifiedAt: new Date(doc.lastNotifiedAt).toISOString(),
  };
}

export function toDevicePushTokenDTO(
  doc: DevicePushTokenDocument
): DevicePushTokenDTO {
  return {
    token: doc.token,
    platform: doc.platform,
    ...(doc.deviceLabel ? { deviceLabel: doc.deviceLabel } : {}),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

