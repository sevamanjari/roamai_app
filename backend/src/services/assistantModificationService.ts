import type { AIProvider } from "../ai/aiProvider.js";
import {
  ASSISTANT_MODIFICATION_GEMINI_SCHEMA,
  ASSISTANT_QA_GEMINI_SCHEMA,
  buildModificationPrompt,
  buildTravelQuestionPrompt,
  getModificationPromptConfig,
  QA_SYSTEM_INSTRUCTION,
} from "../ai/assistantPrompts.js";
import { GeminiAIError } from "../ai/geminiProvider.js";
import { HttpError } from "../middleware/errorHandler.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type {
  PlannerRepository,
  StoredItineraryRecord,
} from "../repositories/plannerRepository.js";
import type {
  AssistantChatSnapshotDTO,
  AssistantMessageDTO,
  AssistantModificationContext,
  AssistantModificationOperation,
  ItineraryModificationProposalDTO,
  ItineraryRouteRecord,
  ItineraryVersionDTO,
} from "../types/shared.js";
import {
  AssistantModificationRawSchema,
  AssistantQARawSchema,
} from "../validation/assistantSchemas.js";
import type { AssistantContextService } from "./assistantContextService.js";
import type { AssistantIntentService } from "./assistantIntentService.js";
import type { ModificationValidationService } from "./modificationValidationService.js";
import type { RouteCalculationService } from "./routeCalculationService.js";
import {
  assertWithinDailyLimit,
  estimateFlashCostUsd,
  getUtcDateKey,
} from "./usageLimitService.js";

function toBudgetDisplay(minor: number | null, currency: string): string {
  if (minor === null) return "Unavailable";
  return `${currency} ${Math.round(minor / 100).toLocaleString("en-IN")}`;
}

export class AssistantModificationService {
  private readonly repository: PlannerRepository;
  private readonly aiProvider: AIProvider;
  private readonly contextService: AssistantContextService;
  private readonly intentService: AssistantIntentService;
  private readonly validationService: ModificationValidationService;
  private readonly routeCalculationService?: RouteCalculationService;
  private readonly adminRepository?: AdminRepository;
  private readonly dailyAssistantLimit: number;

  constructor(options: {
    repository: PlannerRepository;
    aiProvider: AIProvider;
    contextService: AssistantContextService;
    intentService: AssistantIntentService;
    validationService: ModificationValidationService;
    routeCalculationService?: RouteCalculationService;
    adminRepository?: AdminRepository;
    dailyAssistantLimit: number;
  }) {
    this.repository = options.repository;
    this.aiProvider = options.aiProvider;
    this.contextService = options.contextService;
    this.intentService = options.intentService;
    this.validationService = options.validationService;
    this.routeCalculationService = options.routeCalculationService;
    this.adminRepository = options.adminRepository;
    this.dailyAssistantLimit = options.dailyAssistantLimit;
  }

  async getSnapshot(params: {
    userId: string;
    record: StoredItineraryRecord;
    conversationId?: string;
    entryContext?: AssistantModificationContext;
  }): Promise<AssistantChatSnapshotDTO> {
    const { userId, record } = params;
    const [conversations, proposalList, versionRecords, financeState, routeRec] =
      await Promise.all([
        this.repository.listAssistantConversations(userId, record.id),
        this.repository.listProposalsForItinerary(userId, record.id),
        this.repository.getOrInitItineraryVersions(userId, record),
        this.repository.getOrInitTripFinanceState(userId, record),
        this.repository.getItineraryRoute(userId, record.id),
      ]);

    const activeConversation =
      (params.conversationId
        ? conversations.find((c) => c.conversationId === params.conversationId)
        : undefined) ??
      conversations[0] ??
      null;

    const rawMessages = activeConversation
      ? await this.repository.listAssistantMessages(
          userId,
          record.id,
          activeConversation.conversationId
        )
      : [];

    const proposalById = new Map(
      proposalList.map((p) => [p.proposalId, p])
    );

    const messages: AssistantMessageDTO[] = rawMessages.map((m) => ({
      ...m,
      ...(m.proposalId && proposalById.has(m.proposalId)
        ? { proposal: proposalById.get(m.proposalId) }
        : {}),
    }));

    const utilizationPercent =
      financeState.budget.totalBudgetMinor > 0
        ? Math.round(
            (financeState.expenses.reduce((s, e) => s + e.amountMinor, 0) /
              financeState.budget.totalBudgetMinor) *
              100
          )
        : 0;

    return {
      itineraryId: record.id,
      itineraryVersion: record.itineraryVersion ?? 1,
      activeConversation,
      conversations,
      messages,
      pendingProposals: proposalList.filter((p) => p.status === "pending"),
      versions: versionRecords
        .map((v) => v.dto)
        .sort((a, b) => b.versionNumber - a.versionNumber),
      suggestedInstructions: this.contextService.getSuggestedInstructions({
        entryContext: params.entryContext,
        itineraryVersion: record.itineraryVersion ?? 1,
        utilizationPercent,
        hasRouteIssues: Boolean(
          routeRec && routeRec.feasibility.issues.length > 0
        ),
      }),
    };
  }

  async handleUserInstruction(params: {
    userId: string;
    record: StoredItineraryRecord;
    conversationId?: string;
    instruction: string;
    context?: AssistantModificationContext;
    idempotencyKey?: string;
    retryingUserMessageId?: string;
  }): Promise<{
    duplicate: boolean;
    conversationId: string;
    userMessage: AssistantMessageDTO;
    assistantMessage: AssistantMessageDTO;
    proposal: ItineraryModificationProposalDTO | null;
    snapshot: AssistantChatSnapshotDTO;
  }> {
    const { userId, record, instruction } = params;

    // Enforce daily assistant usage limit, admin feature flags & cost controls
    const dateKey = getUtcDateKey();
    if (this.adminRepository) {
      await assertWithinDailyLimit(
        this.repository,
        userId,
        this.dailyAssistantLimit,
        {
          adminRepository: this.adminRepository,
          feature: "assistant",
        }
      );
    } else {
      const todayAssistantCount =
        await this.repository.getDailyAssistantUsageCount(userId, dateKey);
      if (todayAssistantCount >= this.dailyAssistantLimit) {
        throw new HttpError(
          429,
          "DAILY_ASSISTANT_LIMIT_EXCEEDED",
          `Daily AI assistant limit (${this.dailyAssistantLimit} messages) reached. Try again tomorrow.`
        );
      }
    }

    // Ensure or select conversation
    let conversation = params.conversationId
      ? await this.repository.getAssistantConversation(
          userId,
          record.id,
          params.conversationId
        )
      : (await this.repository.listAssistantConversations(userId, record.id))[0] ??
        null;

    if (!conversation) {
      const title = params.context?.selectedDayNumber
        ? `Day ${params.context.selectedDayNumber} Planning`
        : `${record.itinerary.destinationSequence[0] || "Trip"} Assistant`;
      conversation = await this.repository.createAssistantConversation(
        userId,
        record.id,
        title
      );
    }

    // Check idempotency key to prevent duplicate AI requests
    if (params.idempotencyKey && !params.retryingUserMessageId) {
      const existingUserMsg =
        await this.repository.findAssistantMessageByIdempotency(
          userId,
          conversation.conversationId,
          params.idempotencyKey
        );
      if (existingUserMsg) {
        const snap = await this.getSnapshot({
          userId,
          record,
          conversationId: conversation.conversationId,
          entryContext: params.context,
        });
        const idx = snap.messages.findIndex(
          (m) => m.messageId === existingUserMsg.messageId
        );
        const followUpAssistant =
          snap.messages
            .slice(idx + 1)
            .find((m) => m.role === "assistant") ??
          snap.messages[snap.messages.length - 1];
        return {
          duplicate: true,
          conversationId: conversation.conversationId,
          userMessage: existingUserMsg,
          assistantMessage: followUpAssistant,
          proposal: followUpAssistant?.proposal ?? null,
          snapshot: snap,
        };
      }
    }

    const recentMessages = await this.repository.listAssistantMessages(
      userId,
      record.id,
      conversation.conversationId
    );

    const userMessage = params.retryingUserMessageId
      ? (await this.repository.getAssistantMessage(
          userId,
          record.id,
          conversation.conversationId,
          params.retryingUserMessageId
        )) ??
        (await this.repository.createAssistantMessage({
          userId,
          itineraryId: record.id,
          conversationId: conversation.conversationId,
          role: "user",
          content: instruction,
          context: params.context,
          status: "completed",
          idempotencyKey: params.idempotencyKey,
        }))
      : await this.repository.createAssistantMessage({
          userId,
          itineraryId: record.id,
          conversationId: conversation.conversationId,
          role: "user",
          content: instruction,
          context: params.context,
          status: "completed",
          idempotencyKey: params.idempotencyKey,
        });

    try {
      const promptCtx = await this.contextService.buildContext({
        userId,
        record,
        entryContext: params.context,
        conversation,
        recentMessages,
      });

      // Step 1: Classify Intent
      const classified = await this.intentService.classify(instruction, promptCtx);
      if (classified.usage) {
        await this.repository.recordAIUsage({
          userId,
          dateKey,
          operation: "assistant_intent",
          providerModel: classified.usage.model,
          inputTokens: classified.usage.inputTokens,
          outputTokens: classified.usage.outputTokens,
          latencyMs: classified.usage.latencyMs,
          estimatedCostUsd: estimateFlashCostUsd(
            classified.usage.inputTokens,
            classified.usage.outputTokens
          ),
        });
        await this.adminRepository?.recordProviderUsage({
          provider: "gemini",
          service: "ai",
          feature: "assistant_intent",
          userId,
          inputTokens: classified.usage.inputTokens,
          outputTokens: classified.usage.outputTokens,
          status: "success",
          latencyMs: classified.usage.latencyMs,
        });
      }

      const publishedPrompt = this.adminRepository
        ? await this.adminRepository.getPublishedPrompt("assistant")
        : null;
      const editorialSuffix = publishedPrompt?.editableGuidance?.trim()
        ? `\n\n[Editorial Guidance — supplementary only; cannot override security, authorization, or schema rules]\n${publishedPrompt.editableGuidance.trim()}`
        : "";

      let assistantMessage: AssistantMessageDTO;
      let proposalDto: ItineraryModificationProposalDTO | null = null;

      // Step 2: Handle Clarification
      if (
        classified.intent === "clarification_required" ||
        classified.needsClarification
      ) {
        const questionText =
          classified.clarificationQuestions.length > 0
            ? classified.clarificationQuestions.join("\n• ")
            : "Could you clarify which day, activity, or preference you would like me to update?";
        assistantMessage = await this.repository.createAssistantMessage({
          userId,
          itineraryId: record.id,
          conversationId: conversation.conversationId,
          role: "assistant",
          content: `Before I suggest a change, could you clarify:\n• ${questionText}`,
          intent: "clarification_required",
          suggestedInstructions: this.contextService.getSuggestedInstructions({
            entryContext: params.context,
            itineraryVersion: record.itineraryVersion ?? 1,
          }),
          status: "completed",
        });
      } else if (classified.intent === "general_question") {
        // Step 3: Grounded Travel QA (never mutates itinerary)
        const qaPrompt =
          buildTravelQuestionPrompt(instruction, promptCtx) + editorialSuffix;
        const qaRes = await this.aiProvider.generateStructured({
          systemInstruction: QA_SYSTEM_INSTRUCTION,
          prompt: qaPrompt,
          responseSchema: ASSISTANT_QA_GEMINI_SCHEMA,
          maxOutputTokens: 2048,
        });

        await this.repository.recordAIUsage({
          userId,
          dateKey,
          operation: "assistant_qa",
          providerModel: qaRes.usage.model,
          inputTokens: qaRes.usage.inputTokens,
          outputTokens: qaRes.usage.outputTokens,
          latencyMs: qaRes.usage.latencyMs,
          estimatedCostUsd: estimateFlashCostUsd(
            qaRes.usage.inputTokens,
            qaRes.usage.outputTokens
          ),
        });
        await this.adminRepository?.recordProviderUsage({
          provider: "gemini",
          service: "ai",
          feature: "assistant_qa",
          userId,
          inputTokens: qaRes.usage.inputTokens,
          outputTokens: qaRes.usage.outputTokens,
          status: "success",
          latencyMs: qaRes.usage.latencyMs,
        });

        const parsedQa = AssistantQARawSchema.safeParse(qaRes.data);
        const qaData = parsedQa.success
          ? parsedQa.data
          : {
              answer:
                "Based on your current itinerary context, review your scheduled stops, travel buffer, and packing checklist carefully. Live pricing, weather, and opening hours should be confirmed locally before departure.",
              verifiedFactsUsed: [],
              generalSuggestionsNote:
                "General AI suggestion; external live travel providers were unavailable.",
              limitations: ["Live weather and ticket availability are not checked."],
              followUpSuggestions: [],
            };

        const hasVerifiedFacts =
          qaData.verifiedFactsUsed.length > 0 &&
          promptCtx.verifiedDestinationFacts.length > 0;
        const distinctionParts = [
          hasVerifiedFacts
            ? `Verified trip & curated facts: ${qaData.verifiedFactsUsed.join("; ")}.`
            : "No live external pricing, weather, or hours verified.",
          qaData.generalSuggestionsNote ||
            "Recommendations below are general AI travel guidance.",
        ];

        const contentParts = [qaData.answer];
        if (qaData.limitations.length > 0) {
          contentParts.push(`Limitations: ${qaData.limitations.join(" ")}`);
        }

        assistantMessage = await this.repository.createAssistantMessage({
          userId,
          itineraryId: record.id,
          conversationId: conversation.conversationId,
          role: "assistant",
          content: contentParts.join("\n\n"),
          intent: "general_question",
          verificationNote: distinctionParts.join(" "),
          isVerifiedFactual: hasVerifiedFacts,
          suggestedInstructions:
            qaData.followUpSuggestions.length > 0
              ? qaData.followUpSuggestions
              : this.contextService.getSuggestedInstructions({
                  entryContext: params.context,
                  itineraryVersion: record.itineraryVersion ?? 1,
                }),
          status: "completed",
        });
      } else {
        // Step 4: Targeted Partial Itinerary Modification Proposal
        const promptCfg = getModificationPromptConfig(classified.intent);
        const modPrompt =
          buildModificationPrompt(instruction, classified.intent, promptCtx) +
          editorialSuffix;

        const modRes = await this.aiProvider.generateStructured({
          systemInstruction: promptCfg.systemInstruction,
          prompt: modPrompt,
          responseSchema: ASSISTANT_MODIFICATION_GEMINI_SCHEMA,
          maxOutputTokens: 4096,
        });

        await this.repository.recordAIUsage({
          userId,
          dateKey,
          operation: "assistant_modify",
          providerModel: modRes.usage.model,
          inputTokens: modRes.usage.inputTokens,
          outputTokens: modRes.usage.outputTokens,
          latencyMs: modRes.usage.latencyMs,
          estimatedCostUsd: estimateFlashCostUsd(
            modRes.usage.inputTokens,
            modRes.usage.outputTokens
          ),
        });
        await this.adminRepository?.recordProviderUsage({
          provider: "gemini",
          service: "ai",
          feature: "assistant_modify",
          userId,
          inputTokens: modRes.usage.inputTokens,
          outputTokens: modRes.usage.outputTokens,
          status: "success",
          latencyMs: modRes.usage.latencyMs,
        });

        const parsedMod = AssistantModificationRawSchema.safeParse(modRes.data);
        if (!parsedMod.success) {
          throw new HttpError(
            502,
            "ASSISTANT_INVALID_RESPONSE",
            "The AI returned an invalid modification format. Please retry."
          );
        }

        const modData = parsedMod.data;
        if (modData.needsClarification || modData.operations.length === 0) {
          const qs =
            modData.clarificationQuestions.length > 0
              ? `\n\n${modData.clarificationQuestions.map((q) => `• ${q}`).join("\n")}`
              : "";
          assistantMessage = await this.repository.createAssistantMessage({
            userId,
            itineraryId: record.id,
            conversationId: conversation.conversationId,
            role: "assistant",
            content: `${modData.assistantReply}${qs}`,
            intent: modData.needsClarification
              ? "clarification_required"
              : classified.intent,
            suggestedInstructions: modData.alternativeSuggestions.slice(0, 3),
            status: "completed",
          });
        } else {
          const [userState, previousRoute] = await Promise.all([
            this.repository.getItineraryUserState(userId, record.id),
            this.repository.getItineraryRoute(userId, record.id),
          ]);

          const validated = await this.validationService.validateAndSimulate({
            userId,
            record,
            userState,
            previousRoute,
            intent: classified.intent,
            operations: modData.operations as AssistantModificationOperation[],
            explicitConfirmInInstruction:
              classified.explicitConfirmationForCompleted,
            warnings: modData.warnings,
            limitations: modData.limitations,
            alternativeSuggestions: modData.alternativeSuggestions,
          });

          const storedProposal =
            await this.repository.createModificationProposal({
              userId,
              itineraryId: record.id,
              conversationId: conversation.conversationId,
              originalItineraryVersion: record.itineraryVersion ?? 1,
              userInstruction: instruction,
              intent: classified.intent,
              summary: modData.summary,
              affectedDays: validated.affectedDays,
              operations: modData.operations as AssistantModificationOperation[],
              reasons: modData.operations.map((o) => o.reason),
              addedActivities: validated.addedActivities,
              removedActivities: validated.removedActivities,
              modifiedActivities: validated.modifiedActivities,
              budgetImpact: validated.budgetImpact,
              routeImpact: validated.routeImpact,
              durationImpact: validated.durationImpact,
              warnings: validated.warnings,
              limitations: validated.limitations,
              conflictsWithCompletedActivities:
                validated.conflictsWithCompletedActivities,
              requiresExplicitConfirmation:
                validated.requiresExplicitConfirmation,
              clarificationQuestions: modData.clarificationQuestions,
              status: validated.valid ? "pending" : "infeasible",
              validationStatus: validated.validationStatus,
              candidateItinerary: validated.candidateItinerary,
              candidateTripRequest: validated.candidateTripRequest,
            });

          proposalDto = storedProposal.dto;
          const statusLead = validated.valid
            ? `I prepared a proposal for v${record.itineraryVersion ?? 1} (${modData.summary}). Review and tap Apply Changes to save.`
            : `This request could not be validated cleanly: ${validated.warnings[0] ?? "Schedule or trip constraint conflict."}`;

          assistantMessage = await this.repository.createAssistantMessage({
            userId,
            itineraryId: record.id,
            conversationId: conversation.conversationId,
            role: "assistant",
            content: `${modData.assistantReply}\n\n${statusLead} (${toBudgetDisplay(
              validated.budgetImpact.revisedEstimatedGroupMinor,
              validated.budgetImpact.currency
            )})`,
            intent: classified.intent,
            proposalId: storedProposal.dto.proposalId,
            verificationNote:
              "Proposed changes are unapplied until you approve them. Historical expenses and activity progress are preserved.",
            isVerifiedFactual: false,
            suggestedInstructions: modData.alternativeSuggestions.slice(0, 3),
            status: "completed",
          });
        }
      }

      // Summarize long conversations to control prompt token growth
      const allMsgs = await this.repository.listAssistantMessages(
        userId,
        record.id,
        conversation.conversationId
      );
      if (allMsgs.length > 6) {
        const digestParts = allMsgs
          .slice(0, -4)
          .slice(-6)
          .map(
            (m) =>
              `${m.role === "user" ? "User" : "AI"}: ${m.content
                .replace(/\s+/g, " ")
                .slice(0, 80)}`
          );
        await this.repository.updateConversationDigest(
          userId,
          record.id,
          conversation.conversationId,
          digestParts.join(" | ").slice(0, 520)
        );
      }

      if (params.retryingUserMessageId) {
        await this.repository.updateAssistantMessage(
          userId,
          conversation.conversationId,
          userMessage.messageId,
          { status: "completed", retryable: false }
        );
      }

      const snapshot = await this.getSnapshot({
        userId,
        record,
        conversationId: conversation.conversationId,
        entryContext: params.context,
      });

      return {
        duplicate: false,
        conversationId: conversation.conversationId,
        userMessage,
        assistantMessage: {
          ...assistantMessage,
          ...(proposalDto ? { proposal: proposalDto } : {}),
        },
        proposal: proposalDto,
        snapshot,
      };
    } catch (err) {
      const code =
        err instanceof GeminiAIError
          ? err.code
          : err instanceof HttpError
            ? err.code
            : "ASSISTANT_ERROR";
      const msg =
        err instanceof HttpError
          ? err.message
          : err instanceof GeminiAIError
            ? err.message
            : "Unable to process assistant request right now. Please retry.";

      await this.repository.updateAssistantMessage(
        userId,
        conversation.conversationId,
        userMessage.messageId,
        { status: "failed", retryable: true }
      );
      await this.repository.createAssistantMessage({
        userId,
        itineraryId: record.id,
        conversationId: conversation.conversationId,
        role: "assistant",
        content: msg,
        status: "failed",
        retryable: true,
      });

      throw new HttpError(
        err instanceof HttpError ? err.statusCode : 503,
        code,
        msg
      );
    }
  }

  async approveProposal(params: {
    userId: string;
    record: StoredItineraryRecord;
    proposalId: string;
    expectedVersion?: number;
    confirmConflicts?: boolean;
  }): Promise<{
    proposal: ItineraryModificationProposalDTO;
    updatedRecord: StoredItineraryRecord;
    version: ItineraryVersionDTO;
    route: ItineraryRouteRecord | null;
  }> {
    const { userId, record, proposalId } = params;
    const stored = await this.repository.getModificationProposal(
      userId,
      record.id,
      proposalId
    );
    if (!stored) {
      throw new HttpError(404, "PROPOSAL_NOT_FOUND", "Modification proposal not found.");
    }

    if (stored.dto.status === "approved") {
      throw new HttpError(
        409,
        "PROPOSAL_ALREADY_APPLIED",
        "This modification proposal has already been applied."
      );
    }
    if (stored.dto.status === "rejected" || stored.dto.status === "superseded") {
      throw new HttpError(
        409,
        "PROPOSAL_ALREADY_RESOLVED",
        `This proposal is already ${stored.dto.status}.`
      );
    }
    if (
      stored.dto.status === "infeasible" ||
      stored.dto.validationStatus === "infeasible" ||
      !stored.candidateItinerary ||
      !stored.candidateTripRequest
    ) {
      throw new HttpError(
        400,
        "INFEASIBLE_PROPOSAL",
        "This proposal failed validation and cannot be applied."
      );
    }

    const currentVersion = record.itineraryVersion ?? 1;
    if (
      params.expectedVersion !== undefined &&
      params.expectedVersion !== currentVersion
    ) {
      throw new HttpError(
        409,
        "ITINERARY_VERSION_CONFLICT",
        "Itinerary was updated concurrently; please refresh before applying."
      );
    }

    if (stored.dto.originalItineraryVersion !== currentVersion) {
      await this.repository.transitionProposalStatus({
        userId,
        itineraryId: record.id,
        proposalId,
        expectedCurrentStatus: "pending",
        nextStatus: "superseded",
        rejectionReason: `Stale proposal (targeted v${stored.dto.originalItineraryVersion}, current is v${currentVersion}).`,
      });
      throw new HttpError(
        409,
        "STALE_PROPOSAL",
        `This proposal was created for v${stored.dto.originalItineraryVersion}, but your itinerary is now on v${currentVersion}. Please ask the assistant again to refresh it.`
      );
    }

    if (stored.dto.requiresExplicitConfirmation && !params.confirmConflicts) {
      throw new HttpError(
        409,
        "EXPLICIT_CONFIRMATION_REQUIRED",
        "This change modifies completed activities or mandatory stops. Please confirm explicitly to apply."
      );
    }

    // Lock proposal status cleanly before version commit so duplicate concurrent applies are blocked
    const transition = await this.repository.transitionProposalStatus({
      userId,
      itineraryId: record.id,
      proposalId,
      expectedCurrentStatus: "pending",
      nextStatus: "approved",
    });

    if (transition.alreadyResolved || !transition.proposal) {
      throw new HttpError(
        409,
        "PROPOSAL_ALREADY_RESOLVED",
        "This proposal was already processed concurrently."
      );
    }

    const commitRes = await this.repository.commitNewItineraryVersion({
      userId,
      itineraryId: record.id,
      expectedItineraryVersion: currentVersion,
      parentVersionNumber: currentVersion,
      modificationInstruction: stored.dto.userInstruction,
      modificationSummary: stored.dto.summary,
      proposalId,
      nextItinerary: stored.candidateItinerary,
      nextTripRequest: stored.candidateTripRequest,
    });

    if (commitRes.conflict || !commitRes.updated || !commitRes.version) {
      throw new HttpError(
        409,
        "ITINERARY_VERSION_CONFLICT",
        "Concurrent itinerary update detected; please retry."
      );
    }

    // Record applied version metadata onto proposal
    const finalProposal = await this.repository.transitionProposalStatus({
      userId,
      itineraryId: record.id,
      proposalId,
      expectedCurrentStatus: "approved",
      nextStatus: "approved",
      appliedVersionId: commitRes.version.dto.versionId,
      appliedItineraryVersion: commitRes.updated.itineraryVersion,
    });

    let updatedRoute: ItineraryRouteRecord | null = null;
    if (this.routeCalculationService) {
      try {
        updatedRoute =
          await this.routeCalculationService.computeOrGetItineraryRoute({
            userId,
            itineraryId: commitRes.updated.id,
            itineraryVersion: commitRes.updated.itineraryVersion,
            tripRequest: commitRes.updated.tripRequest,
            itinerary: commitRes.updated.itinerary,
            forceRecalculate: true,
          });
      } catch {
        updatedRoute = null;
      }
    }

    return {
      proposal: finalProposal.proposal?.dto ?? transition.proposal.dto,
      updatedRecord: commitRes.updated,
      version: commitRes.version.dto,
      route: updatedRoute,
    };
  }

  async rejectProposal(params: {
    userId: string;
    record: StoredItineraryRecord;
    proposalId: string;
    reason?: string;
  }): Promise<ItineraryModificationProposalDTO> {
    const existing = await this.repository.getModificationProposal(
      params.userId,
      params.record.id,
      params.proposalId
    );
    if (!existing) {
      throw new HttpError(404, "PROPOSAL_NOT_FOUND", "Modification proposal not found.");
    }
    if (existing.dto.status !== "pending") {
      throw new HttpError(
        409,
        "PROPOSAL_ALREADY_RESOLVED",
        `Cannot reject proposal because its status is already "${existing.dto.status}".`
      );
    }

    const res = await this.repository.transitionProposalStatus({
      userId: params.userId,
      itineraryId: params.record.id,
      proposalId: params.proposalId,
      expectedCurrentStatus: "pending",
      nextStatus: "rejected",
      rejectionReason: params.reason || "Rejected by traveller",
    });

    if (!res.proposal) {
      throw new HttpError(
        409,
        "PROPOSAL_ALREADY_RESOLVED",
        "Proposal status changed concurrently."
      );
    }

    return res.proposal.dto;
  }

  async restoreVersion(params: {
    userId: string;
    record: StoredItineraryRecord;
    versionId: string;
  }): Promise<{
    updatedRecord: StoredItineraryRecord;
    version: ItineraryVersionDTO;
    versions: ItineraryVersionDTO[];
    route: ItineraryRouteRecord | null;
  }> {
    const versions = await this.repository.getOrInitItineraryVersions(
      params.userId,
      params.record
    );
    const target = versions.find((v) => v.dto.versionId === params.versionId);
    if (!target) {
      throw new HttpError(404, "VERSION_NOT_FOUND", "Requested itinerary version was not found.");
    }

    const currentVersion = params.record.itineraryVersion ?? 1;
    const commitRes = await this.repository.commitNewItineraryVersion({
      userId: params.userId,
      itineraryId: params.record.id,
      expectedItineraryVersion: currentVersion,
      parentVersionNumber: currentVersion,
      modificationInstruction: `Restore version v${target.dto.versionNumber}`,
      modificationSummary: `Restored from v${target.dto.versionNumber} (${target.dto.modificationSummary})`,
      proposalId: null,
      nextItinerary: target.itinerarySnapshot,
      nextTripRequest: target.tripRequestSnapshot,
    });

    if (commitRes.conflict || !commitRes.updated || !commitRes.version) {
      throw new HttpError(
        409,
        "ITINERARY_VERSION_CONFLICT",
        "Concurrent itinerary update detected; please retry restoring."
      );
    }

    let updatedRoute: ItineraryRouteRecord | null = null;
    if (this.routeCalculationService) {
      try {
        updatedRoute =
          await this.routeCalculationService.computeOrGetItineraryRoute({
            userId: params.userId,
            itineraryId: commitRes.updated.id,
            itineraryVersion: commitRes.updated.itineraryVersion,
            tripRequest: commitRes.updated.tripRequest,
            itinerary: commitRes.updated.itinerary,
            forceRecalculate: true,
          });
      } catch {
        updatedRoute = null;
      }
    }

    const nextVersions = await this.repository.getOrInitItineraryVersions(
      params.userId,
      commitRes.updated
    );

    return {
      updatedRecord: commitRes.updated,
      version: commitRes.version.dto,
      versions: nextVersions
        .map((v) => v.dto)
        .sort((a, b) => b.versionNumber - a.versionNumber),
      route: updatedRoute,
    };
  }
}
