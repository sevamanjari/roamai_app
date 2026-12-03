import mongoose, { Schema, type Document } from "mongoose";
import type { GenerationJobStatus, TripPlanningRequest } from "../types/shared.js";

export interface GenerationJobDocument extends Document {
  jobId: string;
  userId: string;
  idempotencyKey?: string;
  requestHash: string;
  tripRequest: TripPlanningRequest;
  status: GenerationJobStatus;
  stageLabel: string;
  attempt: number;
  maxAttempts: number;
  lockedBy?: string | null;
  lockedAt?: Date | null;
  leaseExpiresAt?: Date | null;
  itineraryId?: string;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const GenerationJobSchema = new Schema<GenerationJobDocument>(
  {
    jobId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    idempotencyKey: { type: String },
    requestHash: { type: String, required: true },
    tripRequest: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      required: true,
      enum: [
        "queued",
        "preparing_context",
        "generating",
        "validating",
        "completed",
        "failed",
        "cancelled",
      ],
      default: "queued",
    },
    stageLabel: { type: String, required: true, default: "Queued" },
    attempt: { type: Number, required: true, default: 0 },
    maxAttempts: { type: Number, required: true, default: 2 },
    lockedBy: { type: String, default: null },
    lockedAt: { type: Date, default: null },
    leaseExpiresAt: { type: Date, default: null },
    itineraryId: { type: String },
    error: { type: Schema.Types.Mixed },
  },
  { timestamps: true, minimize: false }
);

GenerationJobSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  }
);
GenerationJobSchema.index({ status: 1, leaseExpiresAt: 1, createdAt: 1 });
GenerationJobSchema.index({ userId: 1, requestHash: 1, status: 1 });

export const GenerationJobModel =
  (mongoose.models.GenerationJob as mongoose.Model<GenerationJobDocument>) ||
  mongoose.model<GenerationJobDocument>("GenerationJob", GenerationJobSchema);
