import mongoose, { Schema, type Document } from "mongoose";
import type {
  PublicSharedItineraryPayload,
  ShareSectionKey,
  SyncOperationResultDTO,
  SyncOperationType,
} from "../types/shared.js";

/**
 * 1. TripShare Model — Cryptographically hashed read-only sharing links.
 * Raw tokens are NEVER persisted in the database; only SHA-256 tokenHash values are stored.
 */
export interface TripShareDocument extends Document {
  shareId: string;
  tripId: string;
  ownerId: string;
  itineraryVersion: number;
  selectedSections: ShareSectionKey[];
  snapshotId: string;
  tokenHash: string;
  tokenHint: string;
  status: "active" | "revoked";
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const TripShareSchema = new Schema<TripShareDocument>(
  {
    shareId: { type: String, required: true, unique: true, index: true },
    tripId: { type: String, required: true, index: true },
    ownerId: { type: String, required: true, index: true },
    itineraryVersion: { type: Number, required: true },
    selectedSections: { type: [String], required: true, default: [] },
    snapshotId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    tokenHint: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ["active", "revoked"],
      default: "active",
    },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

TripShareSchema.index({ ownerId: 1, tripId: 1, createdAt: -1 });

export const TripShareModel =
  (mongoose.models.TripShare as mongoose.Model<TripShareDocument>) ||
  mongoose.model<TripShareDocument>("TripShare", TripShareSchema);

/**
 * 2. PublicItinerarySnapshot Model — Frozen, sanitized point-in-time read-only snapshot.
 * Subsequent private itinerary modifications do not leak into older share links.
 */
export interface PublicItinerarySnapshotDocument extends Document {
  snapshotId: string;
  shareId: string;
  tripId: string;
  ownerId: string;
  itineraryVersion: number;
  selectedSections: ShareSectionKey[];
  snapshot: PublicSharedItineraryPayload;
  createdAt: Date;
  updatedAt: Date;
}

const PublicItinerarySnapshotSchema = new Schema<PublicItinerarySnapshotDocument>(
  {
    snapshotId: { type: String, required: true, unique: true, index: true },
    shareId: { type: String, required: true, index: true },
    tripId: { type: String, required: true, index: true },
    ownerId: { type: String, required: true, index: true },
    itineraryVersion: { type: Number, required: true },
    selectedSections: { type: [String], required: true, default: [] },
    snapshot: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

export const PublicItinerarySnapshotModel =
  (mongoose.models
    .PublicItinerarySnapshot as mongoose.Model<PublicItinerarySnapshotDocument>) ||
  mongoose.model<PublicItinerarySnapshotDocument>(
    "PublicItinerarySnapshot",
    PublicItinerarySnapshotSchema
  );

/**
 * 3. ProcessedSyncOperation Model — Idempotency ledger preventing duplicate mutations
 * across offline retries and network interruptions.
 */
export interface ProcessedSyncOperationDocument extends Document {
  userId: string;
  operationId: string;
  tripId: string;
  operationType: SyncOperationType;
  clientTimestamp: string;
  result: SyncOperationResultDTO;
  createdAt: Date;
  updatedAt: Date;
}

const ProcessedSyncOperationSchema = new Schema<ProcessedSyncOperationDocument>(
  {
    userId: { type: String, required: true, index: true },
    operationId: { type: String, required: true },
    tripId: { type: String, required: true, index: true },
    operationType: { type: String, required: true },
    clientTimestamp: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

ProcessedSyncOperationSchema.index(
  { userId: 1, operationId: 1 },
  { unique: true }
);

export const ProcessedSyncOperationModel =
  (mongoose.models
    .ProcessedSyncOperation as mongoose.Model<ProcessedSyncOperationDocument>) ||
  mongoose.model<ProcessedSyncOperationDocument>(
    "ProcessedSyncOperation",
    ProcessedSyncOperationSchema
  );

