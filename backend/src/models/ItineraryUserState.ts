import mongoose, { Schema, type Document } from "mongoose";
import type {
  ActivityCompletionStatus,
  CustomPackingItem,
  TripLifecycleStatus,
} from "../types/shared.js";

export interface ItineraryUserStateDocument extends Document {
  userId: string;
  itineraryId: string;
  isSaved: boolean;
  customTitle: string | null;
  lifecycleStatus: TripLifecycleStatus;
  isArchived: boolean;
  archivedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  selectedCurrentDay: number | null;
  timezone: string;
  visitedDestinations: string[];
  dateRevalidationWarnings: string[];
  duplicatedFromItineraryId: string | null;
  metadataVersion: number;
  activityProgress: Record<string, ActivityCompletionStatus>;
  activityNotes: Record<string, string>;
  packingState: Record<string, boolean>;
  customPackingItems: CustomPackingItem[];
  createdAt: Date;
  updatedAt: Date;
}

const CustomPackingItemSchema = new Schema<CustomPackingItem>(
  {
    id: { type: String, required: true },
    item: { type: String, required: true },
    category: { type: String, required: true },
    essential: { type: Boolean, default: false },
    packed: { type: Boolean, default: false },
  },
  { _id: false }
);

const ItineraryUserStateSchema = new Schema<ItineraryUserStateDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    isSaved: { type: Boolean, required: true, default: false },
    customTitle: { type: String, default: null },
    lifecycleStatus: {
      type: String,
      required: true,
      enum: ["planned", "ongoing", "completed", "cancelled"],
      default: "planned",
    },
    isArchived: { type: Boolean, required: true, default: false },
    archivedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    selectedCurrentDay: { type: Number, default: null },
    timezone: { type: String, default: "Asia/Kolkata" },
    visitedDestinations: { type: [String], default: [] },
    dateRevalidationWarnings: { type: [String], default: [] },
    duplicatedFromItineraryId: { type: String, default: null },
    metadataVersion: { type: Number, required: true, default: 1 },
    activityProgress: { type: Schema.Types.Mixed, default: {} },
    activityNotes: { type: Schema.Types.Mixed, default: {} },
    packingState: { type: Schema.Types.Mixed, default: {} },
    customPackingItems: { type: [CustomPackingItemSchema], default: [] },
  },
  { timestamps: true }
);

ItineraryUserStateSchema.index({ userId: 1, itineraryId: 1 }, { unique: true });
ItineraryUserStateSchema.index({ userId: 1, isArchived: 1, lifecycleStatus: 1 });

export const ItineraryUserStateModel =
  (mongoose.models
    .ItineraryUserState as mongoose.Model<ItineraryUserStateDocument>) ||
  mongoose.model<ItineraryUserStateDocument>(
    "ItineraryUserState",
    ItineraryUserStateSchema
  );
