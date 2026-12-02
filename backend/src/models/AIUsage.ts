import mongoose, { Schema, type Document } from "mongoose";

export interface AIUsageDocument extends Document {
  userId: string;
  dateKey: string; // YYYY-MM-DD (UTC)
  operation:
    | "discover"
    | "generate"
    | "assistant_intent"
    | "assistant_qa"
    | "assistant_modify";
  jobId?: string;
  providerModel: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number | null;
  requestCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const AIUsageSchema = new Schema<AIUsageDocument>(
  {
    userId: { type: String, required: true, index: true },
    dateKey: { type: String, required: true },
    operation: {
      type: String,
      required: true,
      enum: [
        "discover",
        "generate",
        "assistant_intent",
        "assistant_qa",
        "assistant_modify",
      ],
    },
    jobId: { type: String },
    providerModel: { type: String, required: true },
    inputTokens: { type: Number, required: true, default: 0 },
    outputTokens: { type: Number, required: true, default: 0 },
    latencyMs: { type: Number, required: true, default: 0 },
    estimatedCostUsd: { type: Number, default: null },
    requestCount: { type: Number, required: true, default: 1 },
  },
  { timestamps: true }
);

AIUsageSchema.index({ userId: 1, dateKey: 1 });

export const AIUsageModel =
  (mongoose.models.AIUsage as mongoose.Model<AIUsageDocument>) ||
  mongoose.model<AIUsageDocument>("AIUsage", AIUsageSchema);
