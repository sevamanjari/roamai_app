import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { createUserRateLimiter } from "../middleware/rateLimiter.js";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import type { AssistantModificationService } from "../services/assistantModificationService.js";
import type { AssistantEntrySource, ItineraryUserState } from "../types/shared.js";
import {
  ApplyProposalSchema,
  AssistantContextInputSchema,
  CreateConversationSchema,
  createSendAssistantMessageSchema,
  RejectProposalSchema,
} from "../validation/assistantSchemas.js";

async function requireOwnedItinerary(
  repository: PlannerRepository,
  id: string,
  userId: string
): Promise<StoredItineraryRecord> {
  const rec = await repository.getItineraryById(id);
  if (!rec) {
    throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
  }
  if (rec.userId !== userId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this itinerary."
    );
  }
  return rec;
}

function toItineraryDTO(
  rec: StoredItineraryRecord,
  userState: ItineraryUserState
) {
  return {
    id: rec.id,
    userId: rec.userId,
    status: "completed" as const,
    itineraryVersion: rec.itineraryVersion ?? 1,
    tripRequest: rec.tripRequest,
    itinerary: rec.itinerary,
    userState,
    providerModel: rec.providerModel,
    createdAt: rec.createdAt.toISOString(),
    updatedAt: rec.updatedAt.toISOString(),
  };
}

export function createAssistantRouter(deps: {
  repository: PlannerRepository;
  assistantService: AssistantModificationService;
  maxInstructionChars: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}) {
  const router = Router();
  const SendMessageSchema = createSendAssistantMessageSchema(
    deps.maxInstructionChars
  );
  const rateLimiter = createUserRateLimiter({
    windowMs: deps.rateLimitWindowMs,
    maxRequests: deps.rateLimitMaxRequests,
  });

  // GET /api/itineraries/:id/assistant?conversationId=...&entrySource=...&selectedDayNumber=...
  router.get(
    "/:id/assistant",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const conversationId =
          typeof req.query.conversationId === "string"
            ? req.query.conversationId
            : undefined;
        const rawEntrySource =
          typeof req.query.entrySource === "string"
            ? (req.query.entrySource as AssistantEntrySource)
            : "itinerary";
        const parsedCtx = AssistantContextInputSchema.parse({
          entrySource: rawEntrySource,
          selectedDayNumber: req.query.selectedDayNumber
            ? Number(req.query.selectedDayNumber)
            : null,
          selectedActivityId:
            typeof req.query.selectedActivityId === "string"
              ? req.query.selectedActivityId
              : null,
          selectedActivityName:
            typeof req.query.selectedActivityName === "string"
              ? req.query.selectedActivityName
              : null,
        });

        const snapshot = await deps.assistantService.getSnapshot({
          userId,
          record: rec,
          conversationId,
          entryContext: parsedCtx,
        });

        res.status(200).json({ success: true, data: snapshot });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/assistant/conversations
  router.post(
    "/:id/assistant/conversations",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = CreateConversationSchema.parse(req.body ?? {});
        const conversation =
          await deps.repository.createAssistantConversation(
            userId,
            rec.id,
            parsed.title || `${rec.itinerary.destinationSequence[0] || "Trip"} Assistant`
          );
        const snapshot = await deps.assistantService.getSnapshot({
          userId,
          record: rec,
          conversationId: conversation.conversationId,
        });

        res.status(201).json({
          success: true,
          data: {
            conversation,
            snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /api/itineraries/:id/assistant/conversations/:conversationId
  router.delete(
    "/:id/assistant/conversations/:conversationId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const cleared = await deps.repository.clearAssistantConversation(
          userId,
          rec.id,
          req.params.conversationId
        );
        if (!cleared) {
          throw new HttpError(
            404,
            "CONVERSATION_NOT_FOUND",
            "Assistant conversation was not found."
          );
        }

        const snapshot = await deps.assistantService.getSnapshot({
          userId,
          record: rec,
          conversationId: req.params.conversationId,
        });

        res.status(200).json({
          success: true,
          data: {
            cleared: true,
            snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/assistant/messages
  router.post(
    "/:id/assistant/messages",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = SendMessageSchema.parse(req.body);
        const headerKey = req.headers["idempotency-key"];
        const idempotencyKey =
          parsed.idempotencyKey ||
          (typeof headerKey === "string" && headerKey.trim()
            ? headerKey.trim().slice(0, 120)
            : undefined);

        const result = await deps.assistantService.handleUserInstruction({
          userId,
          record: rec,
          conversationId: parsed.conversationId,
          instruction: parsed.instruction,
          context: parsed.context,
          idempotencyKey,
        });

        res.status(result.duplicate ? 200 : 201).json({
          success: true,
          duplicate: result.duplicate,
          data: {
            conversationId: result.conversationId,
            userMessage: result.userMessage,
            assistantMessage: result.assistantMessage,
            proposal: result.proposal,
            snapshot: result.snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/assistant/messages/:messageId/retry
  router.post(
    "/:id/assistant/messages/:messageId/retry",
    requireAuth,
    rateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const conversationId =
          typeof req.body?.conversationId === "string"
            ? req.body.conversationId
            : "";
        if (!conversationId) {
          throw new HttpError(
            400,
            "MISSING_CONVERSATION_ID",
            "conversationId is required to retry a message."
          );
        }

        const original = await deps.repository.getAssistantMessage(
          userId,
          rec.id,
          conversationId,
          req.params.messageId
        );
        if (!original || original.role !== "user") {
          throw new HttpError(
            404,
            "MESSAGE_NOT_FOUND",
            "Original user message was not found for retry."
          );
        }

        const result = await deps.assistantService.handleUserInstruction({
          userId,
          record: rec,
          conversationId,
          instruction: original.content,
          context: original.context,
          retryingUserMessageId: original.messageId,
        });

        res.status(200).json({
          success: true,
          data: {
            conversationId: result.conversationId,
            userMessage: result.userMessage,
            assistantMessage: result.assistantMessage,
            proposal: result.proposal,
            snapshot: result.snapshot,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/assistant/proposals/:proposalId
  router.get(
    "/:id/assistant/proposals/:proposalId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const stored = await deps.repository.getModificationProposal(
          userId,
          rec.id,
          req.params.proposalId
        );
        if (!stored) {
          throw new HttpError(
            404,
            "PROPOSAL_NOT_FOUND",
            "Modification proposal not found."
          );
        }
        res.status(200).json({ success: true, data: stored.dto });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/assistant/proposals/:proposalId/apply
  router.post(
    "/:id/assistant/proposals/:proposalId/apply",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = ApplyProposalSchema.parse(req.body ?? {});
        const applied = await deps.assistantService.approveProposal({
          userId,
          record: rec,
          proposalId: req.params.proposalId,
          expectedVersion: parsed.expectedVersion,
          confirmConflicts: parsed.confirmConflicts,
        });

        const userState = await deps.repository.getItineraryUserState(
          userId,
          rec.id
        );
        res.status(200).json({
          success: true,
          data: {
            proposal: applied.proposal,
            itineraryRecord: toItineraryDTO(applied.updatedRecord, userState),
            version: applied.version,
            route: applied.route,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/assistant/proposals/:proposalId/reject
  router.post(
    "/:id/assistant/proposals/:proposalId/reject",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = RejectProposalSchema.parse(req.body ?? {});
        const proposal = await deps.assistantService.rejectProposal({
          userId,
          record: rec,
          proposalId: req.params.proposalId,
          reason: parsed.reason,
        });
        res.status(200).json({ success: true, data: { proposal } });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/versions
  router.get(
    "/:id/versions",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const versions = await deps.repository.getOrInitItineraryVersions(
          userId,
          rec
        );
        res.status(200).json({
          success: true,
          data: versions
            .map((v) => v.dto)
            .sort((a, b) => b.versionNumber - a.versionNumber),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/versions/:versionId/restore
  router.post(
    "/:id/versions/:versionId/restore",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const restored = await deps.assistantService.restoreVersion({
          userId,
          record: rec,
          versionId: req.params.versionId,
        });
        const userState = await deps.repository.getItineraryUserState(
          userId,
          rec.id
        );
        res.status(200).json({
          success: true,
          data: {
            itineraryRecord: toItineraryDTO(restored.updatedRecord, userState),
            version: restored.version,
            versions: restored.versions,
            route: restored.route,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
