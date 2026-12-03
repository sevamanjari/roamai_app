import mongoose, { Schema, type Document } from "mongoose";
import type { GeneratedItinerary, TripPlanningRequest } from "../types/shared.js";

export interface ItineraryDocument extends Document {
  userId: string;
  requestHash: string;
  tripRequest: TripPlanningRequest;
  itinerary: GeneratedItinerary;
  originalItinerary?: GeneratedItinerary;
  itineraryVersion: number;
  schemaVersion: string;
  promptVersion: string;
  providerModel: string;
  assumptions: string[];
  factualVerification: GeneratedItinerary["factualVerification"];
  createdAt: Date;
  updatedAt: Date;
}

const ItinerarySchema = new Schema<ItineraryDocument>(
  {
    userId: { type: String, required: true, index: true },
    requestHash: { type: String, required: true, index: true },
    tripRequest: { type: Schema.Types.Mixed, required: true },
    itinerary: { type: Schema.Types.Mixed, required: true },
    originalItinerary: { type: Schema.Types.Mixed },
    itineraryVersion: { type: Number, required: true, default: 1 },
    schemaVersion: { type: String, required: true },
    promptVersion: { type: String, required: true },
    providerModel: { type: String, required: true },
    assumptions: { type: [String], default: [] },
    factualVerification: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, minimize: false }
);

ItinerarySchema.index({ userId: 1, createdAt: -1 });

export const ItineraryModel =
  (mongoose.models.Itinerary as mongoose.Model<ItineraryDocument>) ||
  mongoose.model<ItineraryDocument>("Itinerary", ItinerarySchema);
