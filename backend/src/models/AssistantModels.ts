import mongoose, { Schema, type Document } from "mongoose";
import type {
  AssistantConversationDTO,
  AssistantIntentType,
  AssistantMessageDTO,
  AssistantModificationContext,
  AssistantModificationOperation,
  GeneratedItinerary,
  ItineraryModificationProposalDTO,
  ItineraryVersionDTO,
  ProposalActivityDiffItem,
  ProposalApprovalStatus,
  ProposalBudgetImpact,
  ProposalDurationImpact,
  ProposalRouteImpact,
  TripPlanningRequest,
} from "../types/shared.js";

/**
 * 1. AssistantConversation Model — Trip-scoped & user-isolated conversation metadata.
 */
export interface AssistantConversationDocument extends Document {
  userId: string;
  itineraryId: string;
  conversationId: string;
  title: string;
  summaryDigest: string;
  messageCount: number;
  lastMessageAt: Date;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AssistantConversationSchema = new Schema<AssistantConversationDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    conversationId: { type: String, required: true },
    title: { type: String, required: true, default: "Trip Assistant" },
    summaryDigest: { type: String, default: "" },
    messageCount: { type: Number, required: true, default: 0 },
    lastMessageAt: { type: Date, required: true, default: () => new Date() },
    isArchived: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

AssistantConversationSchema.index(
  { userId: 1, itineraryId: 1, conversationId: 1 },
  { unique: true }
);
AssistantConversationSchema.index({ userId: 1, itineraryId: 1, updatedAt: -1 });

export const AssistantConversationModel =
  (mongoose.models
    .AssistantConversation as mongoose.Model<AssistantConversationDocument>) ||
  mongoose.model<AssistantConversationDocument>(
    "AssistantConversation",
    AssistantConversationSchema
  );

/**
 * 2. AssistantMessage Model — Persisted chat messages linked to optional proposal IDs.
 */
export interface AssistantMessageDocument extends Document {
  userId: string;
  itineraryId: string;
  conversationId: string;
  messageId: string;
  role: "user" | "assistant";
  content: string;
  intent?: AssistantIntentType;
  context?: AssistantModificationContext;
  proposalId?: string;
  suggestedInstructions: string[];
  verificationNote?: string;
  isVerifiedFactual?: boolean;
  status: "completed" | "failed";
  retryable?: boolean;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AssistantMessageSchema = new Schema<AssistantMessageDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    conversationId: { type: String, required: true, index: true },
    messageId: { type: String, required: true },
    role: { type: String, required: true, enum: ["user", "assistant"] },
    content: { type: String, required: true },
    intent: { type: String },
    context: { type: Schema.Types.Mixed },
    proposalId: { type: String },
    suggestedInstructions: { type: [String], default: [] },
    verificationNote: { type: String },
    isVerifiedFactual: { type: Boolean, default: false },
    status: {
      type: String,
      required: true,
      enum: ["completed", "failed"],
      default: "completed",
    },
    retryable: { type: Boolean, default: false },
    idempotencyKey: { type: String },
  },
  { timestamps: true }
);

AssistantMessageSchema.index(
  { userId: 1, conversationId: 1, messageId: 1 },
  { unique: true }
);
AssistantMessageSchema.index(
  { userId: 1, conversationId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  }
);
AssistantMessageSchema.index({ userId: 1, itineraryId: 1, conversationId: 1, createdAt: 1 });

export const AssistantMessageModel =
  (mongoose.models
    .AssistantMessage as mongoose.Model<AssistantMessageDocument>) ||
  mongoose.model<AssistantMessageDocument>(
    "AssistantMessage",
    AssistantMessageSchema
  );

/**
 * 3. ItineraryModificationProposal Model — Pre-validated candidate modifications awaiting explicit user approval.
 */
export interface StoredModificationProposal {
  dto: ItineraryModificationProposalDTO;
  candidateItinerary: GeneratedItinerary | null;
  candidateTripRequest: TripPlanningRequest | null;
}

export interface ItineraryModificationProposalDocument extends Document {
  userId: string;
  itineraryId: string;
  conversationId: string;
  proposalId: string;
  originalItineraryVersion: number;
  userInstruction: string;
  intent: AssistantIntentType;
  summary: string;
  affectedDays: number[];
  operations: AssistantModificationOperation[];
  reasons: string[];
  addedActivities: ProposalActivityDiffItem[];
  removedActivities: ProposalActivityDiffItem[];
  modifiedActivities: ProposalActivityDiffItem[];
  budgetImpact: ProposalBudgetImpact;
  routeImpact: ProposalRouteImpact;
  durationImpact: ProposalDurationImpact;
  warnings: string[];
  limitations: string[];
  conflictsWithCompletedActivities: string[];
  requiresExplicitConfirmation: boolean;
  clarificationQuestions: string[];
  status: ProposalApprovalStatus;
  validationStatus: "valid" | "infeasible" | "needs_confirmation";
  rejectionReason?: string;
  appliedVersionId?: string;
  appliedItineraryVersion?: number;
  candidateItinerary: GeneratedItinerary | null;
  candidateTripRequest: TripPlanningRequest | null;
  createdAt: Date;
  updatedAt: Date;
}

const ItineraryModificationProposalSchema =
  new Schema<ItineraryModificationProposalDocument>(
    {
      userId: { type: String, required: true, index: true },
      itineraryId: { type: String, required: true, index: true },
      conversationId: { type: String, required: true },
      proposalId: { type: String, required: true },
      originalItineraryVersion: { type: Number, required: true },
      userInstruction: { type: String, required: true },
      intent: { type: String, required: true },
      summary: { type: String, required: true },
      affectedDays: { type: [Number], default: [] },
      operations: { type: [Object], default: [] },
      reasons: { type: [String], default: [] },
      addedActivities: { type: [Object], default: [] },
      removedActivities: { type: [Object], default: [] },
      modifiedActivities: { type: [Object], default: [] },
      budgetImpact: { type: Schema.Types.Mixed, required: true },
      routeImpact: { type: Schema.Types.Mixed, required: true },
      durationImpact: { type: Schema.Types.Mixed, required: true },
      warnings: { type: [String], default: [] },
      limitations: { type: [String], default: [] },
      conflictsWithCompletedActivities: { type: [String], default: [] },
      requiresExplicitConfirmation: { type: Boolean, default: false },
      clarificationQuestions: { type: [String], default: [] },
      status: {
        type: String,
        required: true,
        enum: ["pending", "approved", "rejected", "superseded", "infeasible"],
        default: "pending",
      },
      validationStatus: {
        type: String,
        required: true,
        enum: ["valid", "infeasible", "needs_confirmation"],
      },
      rejectionReason: { type: String },
      appliedVersionId: { type: String },
      appliedItineraryVersion: { type: Number },
      candidateItinerary: { type: Schema.Types.Mixed, default: null },
      candidateTripRequest: { type: Schema.Types.Mixed, default: null },
    },
    { timestamps: true }
  );

ItineraryModificationProposalSchema.index(
  { userId: 1, itineraryId: 1, proposalId: 1 },
  { unique: true }
);
ItineraryModificationProposalSchema.index({
  userId: 1,
  itineraryId: 1,
  createdAt: -1,
});

export const ItineraryModificationProposalModel =
  (mongoose.models
    .ItineraryModificationProposal as mongoose.Model<ItineraryModificationProposalDocument>) ||
  mongoose.model<ItineraryModificationProposalDocument>(
    "ItineraryModificationProposal",
    ItineraryModificationProposalSchema
  );

/**
 * 4. ItineraryVersion Model — Immutable append-only version history per trip.
 */
export interface StoredItineraryVersion {
  dto: ItineraryVersionDTO;
  itinerarySnapshot: GeneratedItinerary;
  tripRequestSnapshot: TripPlanningRequest;
}

export interface ItineraryVersionDocument extends Document {
  userId: string;
  itineraryId: string;
  versionId: string;
  versionNumber: number;
  parentVersionNumber: number | null;
  modificationInstruction: string;
  modificationSummary: string;
  isOriginal: boolean;
  isCurrent: boolean;
  proposalId: string | null;
  itinerarySnapshot: GeneratedItinerary;
  tripRequestSnapshot: TripPlanningRequest;
  createdAt: Date;
  updatedAt: Date;
}

const ItineraryVersionSchema = new Schema<ItineraryVersionDocument>(
  {
    userId: { type: String, required: true, index: true },
    itineraryId: { type: String, required: true, index: true },
    versionId: { type: String, required: true },
    versionNumber: { type: Number, required: true },
    parentVersionNumber: { type: Number, default: null },
    modificationInstruction: { type: String, required: true },
    modificationSummary: { type: String, required: true },
    isOriginal: { type: Boolean, required: true, default: false },
    isCurrent: { type: Boolean, required: true, default: true },
    proposalId: { type: String, default: null },
    itinerarySnapshot: { type: Schema.Types.Mixed, required: true },
    tripRequestSnapshot: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

ItineraryVersionSchema.index(
  { userId: 1, itineraryId: 1, versionNumber: 1 },
  { unique: true }
);
ItineraryVersionSchema.index(
  { userId: 1, itineraryId: 1, versionId: 1 },
  { unique: true }
);

export const ItineraryVersionModel =
  (mongoose.models
    .ItineraryVersion as mongoose.Model<ItineraryVersionDocument>) ||
  mongoose.model<ItineraryVersionDocument>(
    "ItineraryVersion",
    ItineraryVersionSchema
  );

export function toConversationDTO(doc: {
  conversationId: string;
  itineraryId: string;
  title: string;
  summaryDigest: string;
  messageCount: number;
  lastMessageAt: Date;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}): AssistantConversationDTO {
  return {
    conversationId: doc.conversationId,
    itineraryId: doc.itineraryId,
    title: doc.title,
    summaryDigest: doc.summaryDigest ?? "",
    messageCount: doc.messageCount,
    lastMessageAt: doc.lastMessageAt.toISOString(),
    isArchived: doc.isArchived,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toMessageDTO(doc: {
  messageId: string;
  conversationId: string;
  itineraryId: string;
  role: "user" | "assistant";
  content: string;
  intent?: AssistantIntentType;
  context?: AssistantModificationContext;
  proposalId?: string;
  suggestedInstructions?: string[];
  verificationNote?: string;
  isVerifiedFactual?: boolean;
  status: "completed" | "failed";
  retryable?: boolean;
  createdAt: Date;
}): AssistantMessageDTO {
  return {
    messageId: doc.messageId,
    conversationId: doc.conversationId,
    itineraryId: doc.itineraryId,
    role: doc.role,
    content: doc.content,
    ...(doc.intent ? { intent: doc.intent } : {}),
    ...(doc.context ? { context: doc.context } : {}),
    ...(doc.proposalId ? { proposalId: doc.proposalId } : {}),
    suggestedInstructions: doc.suggestedInstructions ?? [],
    ...(doc.verificationNote ? { verificationNote: doc.verificationNote } : {}),
    ...(doc.isVerifiedFactual !== undefined
      ? { isVerifiedFactual: doc.isVerifiedFactual }
      : {}),
    status: doc.status,
    ...(doc.retryable !== undefined ? { retryable: doc.retryable } : {}),
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toProposalRecord(
  doc: ItineraryModificationProposalDocument | {
    proposalId: string;
    itineraryId: string;
    conversationId: string;
    originalItineraryVersion: number;
    userInstruction: string;
    intent: AssistantIntentType;
    summary: string;
    affectedDays: number[];
    operations: AssistantModificationOperation[];
    reasons: string[];
    addedActivities: ProposalActivityDiffItem[];
    removedActivities: ProposalActivityDiffItem[];
    modifiedActivities: ProposalActivityDiffItem[];
    budgetImpact: ProposalBudgetImpact;
    routeImpact: ProposalRouteImpact;
    durationImpact: ProposalDurationImpact;
    warnings: string[];
    limitations: string[];
    conflictsWithCompletedActivities: string[];
    requiresExplicitConfirmation: boolean;
    clarificationQuestions: string[];
    status: ProposalApprovalStatus;
    validationStatus: "valid" | "infeasible" | "needs_confirmation";
    rejectionReason?: string;
    appliedVersionId?: string;
    appliedItineraryVersion?: number;
    candidateItinerary: GeneratedItinerary | null;
    candidateTripRequest: TripPlanningRequest | null;
    createdAt: Date;
    updatedAt: Date;
  }
): StoredModificationProposal {
  return {
    dto: {
      proposalId: doc.proposalId,
      itineraryId: doc.itineraryId,
      conversationId: doc.conversationId,
      originalItineraryVersion: doc.originalItineraryVersion,
      userInstruction: doc.userInstruction,
      intent: doc.intent,
      summary: doc.summary,
      affectedDays: doc.affectedDays ?? [],
      operations: doc.operations ?? [],
      reasons: doc.reasons ?? [],
      addedActivities: doc.addedActivities ?? [],
      removedActivities: doc.removedActivities ?? [],
      modifiedActivities: doc.modifiedActivities ?? [],
      budgetImpact: doc.budgetImpact,
      routeImpact: doc.routeImpact,
      durationImpact: doc.durationImpact,
      warnings: doc.warnings ?? [],
      limitations: doc.limitations ?? [],
      conflictsWithCompletedActivities:
        doc.conflictsWithCompletedActivities ?? [],
      requiresExplicitConfirmation: Boolean(doc.requiresExplicitConfirmation),
      clarificationQuestions: doc.clarificationQuestions ?? [],
      status: doc.status,
      validationStatus: doc.validationStatus,
      ...(doc.rejectionReason ? { rejectionReason: doc.rejectionReason } : {}),
      ...(doc.appliedVersionId ? { appliedVersionId: doc.appliedVersionId } : {}),
      ...(doc.appliedItineraryVersion !== undefined
        ? { appliedItineraryVersion: doc.appliedItineraryVersion }
        : {}),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    },
    candidateItinerary: doc.candidateItinerary ?? null,
    candidateTripRequest: doc.candidateTripRequest ?? null,
  };
}

export function toItineraryVersionRecord(doc: {
  userId: string;
  itineraryId: string;
  versionId: string;
  versionNumber: number;
  parentVersionNumber: number | null;
  modificationInstruction: string;
  modificationSummary: string;
  isOriginal: boolean;
  isCurrent: boolean;
  proposalId: string | null;
  itinerarySnapshot: GeneratedItinerary;
  tripRequestSnapshot: TripPlanningRequest;
  createdAt: Date;
}): StoredItineraryVersion {
  return {
    dto: {
      versionId: doc.versionId,
      itineraryId: doc.itineraryId,
      versionNumber: doc.versionNumber,
      parentVersionNumber: doc.parentVersionNumber ?? null,
      modificationInstruction: doc.modificationInstruction,
      modificationSummary: doc.modificationSummary,
      isOriginal: doc.isOriginal,
      isCurrent: doc.isCurrent,
      proposalId: doc.proposalId ?? null,
      createdByUserId: doc.userId,
      createdAt: doc.createdAt.toISOString(),
    },
    itinerarySnapshot: doc.itinerarySnapshot,
    tripRequestSnapshot: doc.tripRequestSnapshot,
  };
}
