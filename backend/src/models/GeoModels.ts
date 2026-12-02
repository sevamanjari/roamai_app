import mongoose, { Schema, type Document } from "mongoose";
import type {
  FeasibilityReport,
  GeoPoint,
  ItineraryRouteRecord,
  OptimizationStopRef,
  ResolvedLocation,
  RouteOptimizationProposal,
  RouteSegment,
  RouteVerificationStatus,
  RoutingTransportMode,
  DayRouteSummary,
} from "../types/shared.js";

/**
 * 1. Resolved Location Cache (only populated for providers permitting caching).
 */
export interface ResolvedLocationCacheDocument extends Document {
  lookupKey: string;
  location: ResolvedLocation;
  dataSource: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ResolvedLocationCacheSchema = new Schema<ResolvedLocationCacheDocument>(
  {
    lookupKey: { type: String, required: true, unique: true, index: true },
    location: { type: Schema.Types.Mixed, required: true },
    dataSource: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const ResolvedLocationCacheModel =
  (mongoose.models
    .ResolvedLocationCache as mongoose.Model<ResolvedLocationCacheDocument>) ||
  mongoose.model<ResolvedLocationCacheDocument>(
    "ResolvedLocationCache",
    ResolvedLocationCacheSchema
  );

/**
 * 2. Route Segment Cache (only populated for providers permitting caching).
 */
export interface RouteSegmentCacheDocument extends Document {
  segmentKey: string;
  originKey: string;
  destinationKey: string;
  mode: RoutingTransportMode;
  distanceMeters: number | null;
  durationSeconds: number | null;
  encodedPolyline: string | null;
  polylinePoints: GeoPoint[];
  tollEstimate: RouteSegment["tollEstimate"];
  providerName: string;
  verificationStatus: RouteVerificationStatus;
  attributionText: string;
  calculatedAt: Date;
  expiresAt: Date;
}

const RouteSegmentCacheSchema = new Schema<RouteSegmentCacheDocument>(
  {
    segmentKey: { type: String, required: true, unique: true, index: true },
    originKey: { type: String, required: true },
    destinationKey: { type: String, required: true },
    mode: { type: String, required: true },
    distanceMeters: { type: Number, default: null },
    durationSeconds: { type: Number, default: null },
    encodedPolyline: { type: String, default: null },
    polylinePoints: { type: [Object], default: [] },
    tollEstimate: { type: Schema.Types.Mixed, default: null },
    providerName: { type: String, required: true },
    verificationStatus: { type: String, required: true },
    attributionText: { type: String, required: true },
    calculatedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const RouteSegmentCacheModel =
  (mongoose.models
    .RouteSegmentCache as mongoose.Model<RouteSegmentCacheDocument>) ||
  mongoose.model<RouteSegmentCacheDocument>(
    "RouteSegmentCache",
    RouteSegmentCacheSchema
  );

/**
 * 3. Persisted Itinerary Route & Feasibility Assessment (per itineraryId + version).
 */
export interface ItineraryRouteDocument extends Document {
  userId: string;
  itineraryId: string;
  itineraryVersion: number;
  mode: RoutingTransportMode;
  waypoints: ResolvedLocation[];
  segments: RouteSegment[];
  daySummaries: DayRouteSummary[];
  totalDistanceMeters: number | null;
  totalDrivingSeconds: number | null;
  totalActivityAndRestSeconds: number;
  totalJourneySeconds: number | null;
  verificationStatus: RouteVerificationStatus;
  feasibility: FeasibilityReport;
  attributionText: string;
  limitations: string[];
  calculatedAt: Date;
}

const ItineraryRouteSchema = new Schema<ItineraryRouteDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, unique: true, index: true },
    itineraryVersion: { type: Number, required: true, default: 1 },
    mode: { type: String, required: true },
    waypoints: { type: [Object], default: [] },
    segments: { type: [Object], default: [] },
    daySummaries: { type: [Object], default: [] },
    totalDistanceMeters: { type: Number, default: null },
    totalDrivingSeconds: { type: Number, default: null },
    totalActivityAndRestSeconds: { type: Number, required: true, default: 0 },
    totalJourneySeconds: { type: Number, default: null },
    verificationStatus: { type: String, required: true },
    feasibility: { type: Schema.Types.Mixed, required: true },
    attributionText: { type: String, required: true },
    limitations: { type: [String], default: [] },
    calculatedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

export function toItineraryRouteRecord(doc: unknown): ItineraryRouteRecord {
  const raw = doc as unknown as Record<string, unknown>;
  return {
    id: String(raw._id ?? raw.id ?? raw.itineraryId),
    userId: String(raw.userId),
    itineraryId: String(raw.itineraryId),
    itineraryVersion: Number(raw.itineraryVersion ?? 1),
    mode: raw.mode as RoutingTransportMode,
    waypoints: (raw.waypoints as ResolvedLocation[]) ?? [],
    segments: (raw.segments as RouteSegment[]) ?? [],
    daySummaries: (raw.daySummaries as DayRouteSummary[]) ?? [],
    totalDistanceMeters:
      typeof raw.totalDistanceMeters === "number"
        ? raw.totalDistanceMeters
        : null,
    totalDrivingSeconds:
      typeof raw.totalDrivingSeconds === "number"
        ? raw.totalDrivingSeconds
        : null,
    totalActivityAndRestSeconds: Number(raw.totalActivityAndRestSeconds ?? 0),
    totalJourneySeconds:
      typeof raw.totalJourneySeconds === "number"
        ? raw.totalJourneySeconds
        : null,
    verificationStatus: raw.verificationStatus as RouteVerificationStatus,
    feasibility: raw.feasibility as FeasibilityReport,
    attributionText: String(raw.attributionText ?? ""),
    limitations: Array.isArray(raw.limitations)
      ? (raw.limitations as string[])
      : [],
    calculatedAt:
      raw.calculatedAt instanceof Date
        ? raw.calculatedAt.toISOString()
        : String(raw.calculatedAt),
  };
}

export const ItineraryRouteModel =
  (mongoose.models.ItineraryRoute as mongoose.Model<ItineraryRouteDocument>) ||
  mongoose.model<ItineraryRouteDocument>(
    "ItineraryRoute",
    ItineraryRouteSchema
  );

/**
 * 4. Persisted Route Optimization Proposals (version-checked before applying).
 */
export interface RouteOptimizationProposalDocument extends Document {
  proposalId: string;
  userId: string;
  itineraryId: string;
  baseItineraryVersion: number;
  status: "pending" | "applied" | "rejected" | "stale";
  algorithmUsed: RouteOptimizationProposal["algorithmUsed"];
  matrixVerified: boolean;
  originalStops: OptimizationStopRef[];
  proposedStops: OptimizationStopRef[];
  estimatedDistanceDeltaMeters: number | null;
  estimatedDurationDeltaSeconds: number | null;
  affectedDays: number[];
  constraintsRespected: string[];
  note: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RouteOptimizationProposalSchema =
  new Schema<RouteOptimizationProposalDocument>(
    {
      proposalId: { type: String, required: true, unique: true, index: true },
      userId: { type: String, required: true, index: true },
      itineraryId: { type: String, required: true, index: true },
      baseItineraryVersion: { type: Number, required: true },
      status: {
        type: String,
        enum: ["pending", "applied", "rejected", "stale"],
        default: "pending",
      },
      algorithmUsed: { type: String, required: true },
      matrixVerified: { type: Boolean, required: true },
      originalStops: { type: [Object], default: [] },
      proposedStops: { type: [Object], default: [] },
      estimatedDistanceDeltaMeters: { type: Number, default: null },
      estimatedDurationDeltaSeconds: { type: Number, default: null },
      affectedDays: { type: [Number], default: [] },
      constraintsRespected: { type: [String], default: [] },
      note: { type: String, required: true },
      expiresAt: { type: Date, required: true, index: { expires: 0 } },
    },
    { timestamps: true }
  );

export const RouteOptimizationProposalModel =
  (mongoose.models
    .RouteOptimizationProposal as mongoose.Model<RouteOptimizationProposalDocument>) ||
  mongoose.model<RouteOptimizationProposalDocument>(
    "RouteOptimizationProposal",
    RouteOptimizationProposalSchema
  );

/**
 * 5. External Geo/Maps Provider Usage Tracking (cost control & daily credit enforcement).
 */
export interface ProviderUsageDocument extends Document {
  userId: string;
  dateKey: string;
  provider: string;
  operation:
    | "autocomplete"
    | "geocode"
    | "place_details"
    | "nearby"
    | "route"
    | "matrix"
    | "weather_forecast"
    | "weather_climate"
    | "weather_refresh";
  creditsUsed: number;
  cacheHit: boolean;
  latencyMs: number;
  status: "success" | "failed" | "rate_limited";
  createdAt: Date;
}

const ProviderUsageSchema = new Schema<ProviderUsageDocument>(
  {
    userId: { type: String, required: true, index: true },
    dateKey: { type: String, required: true },
    provider: { type: String, required: true },
    operation: {
      type: String,
      required: true,
      enum: [
        "autocomplete",
        "geocode",
        "place_details",
        "nearby",
        "route",
        "matrix",
        "weather_forecast",
        "weather_climate",
        "weather_refresh",
      ],
    },
    creditsUsed: { type: Number, required: true, default: 0 },
    cacheHit: { type: Boolean, required: true, default: false },
    latencyMs: { type: Number, required: true, default: 0 },
    status: {
      type: String,
      required: true,
      enum: ["success", "failed", "rate_limited"],
      default: "success",
    },
  },
  { timestamps: true }
);

ProviderUsageSchema.index({ userId: 1, dateKey: 1 });

export const ProviderUsageModel =
  (mongoose.models.ProviderUsage as mongoose.Model<ProviderUsageDocument>) ||
  mongoose.model<ProviderUsageDocument>("ProviderUsage", ProviderUsageSchema);
