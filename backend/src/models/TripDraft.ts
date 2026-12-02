import mongoose, { Schema, type Document } from "mongoose";
import type { SyncedTripDraftDTO } from "../types/shared.js";

export interface TripDraftDocument extends Document {
  userId: string;
  draftId: string;
  title?: string;
  currentStep: number;
  state: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const TripDraftSchema = new Schema<TripDraftDocument>(
  {
    userId: { type: String, required: true, index: true },
    draftId: { type: String, required: true },
    title: { type: String },
    currentStep: { type: Number, required: true, min: 1, max: 7, default: 1 },
    state: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

TripDraftSchema.index({ userId: 1, draftId: 1 }, { unique: true });
TripDraftSchema.index({ userId: 1, updatedAt: -1 });

export const TripDraftModel =
  (mongoose.models.TripDraft as mongoose.Model<TripDraftDocument>) ||
  mongoose.model<TripDraftDocument>("TripDraft", TripDraftSchema);

export function toSyncedDraftDTO(doc: {
  userId: string;
  draftId: string;
  title?: string;
  currentStep: number;
  state: Record<string, unknown>;
  updatedAt: Date;
}): SyncedTripDraftDTO {
  return {
    id: doc.draftId,
    accountId: doc.userId,
    ...(doc.title ? { title: doc.title } : {}),
    currentStep: doc.currentStep,
    state: doc.state,
    updatedAt: doc.updatedAt.toISOString(),
  };
}
