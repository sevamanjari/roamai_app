import type { AIProvider, AIUsageMetrics } from "../ai/aiProvider.js";
import {
  ASSISTANT_INTENT_GEMINI_SCHEMA,
  buildAssistantIntentPrompt,
  INTENT_SYSTEM_INSTRUCTION,
} from "../ai/assistantPrompts.js";
import type { AssistantIntentType } from "../types/shared.js";
import { AssistantIntentRawSchema } from "../validation/assistantSchemas.js";
import type { AssistantPromptContext } from "./assistantContextService.js";

export interface ClassifiedIntentResult {
  intent: AssistantIntentType;
  confidence: number;
  needsClarification: boolean;
  clarificationQuestions: string[];
  affectedDays: number[];
  targetActivityId?: string | null;
  explicitConfirmationForCompleted: boolean;
  usage: AIUsageMetrics | null;
}

const ULTRA_VAGUE_PATTERNS = [
  /^change\s+it$/i,
  /^modify$/i,
  /^edit$/i,
  /^update\s+this$/i,
  /^fix\s+it$/i,
];

export class AssistantIntentService {
  private readonly aiProvider: AIProvider;

  constructor(aiProvider: AIProvider) {
    this.aiProvider = aiProvider;
  }

  async classify(
    instruction: string,
    context: AssistantPromptContext
  ): Promise<ClassifiedIntentResult> {
    const trimmed = instruction.trim();

    // Fast zero-token ambiguity check when user sends an underspecified generic verb without activity context
    if (
      (trimmed.length < 4 ||
        ULTRA_VAGUE_PATTERNS.some((re) => re.test(trimmed))) &&
      !context.entryContext.selectedActivityId &&
      !context.entryContext.selectedDayNumber
    ) {
      return {
        intent: "clarification_required",
        confidence: 0.95,
        needsClarification: true,
        clarificationQuestions: [
          "Which day or activity would you like to change, and what would you prefer instead?",
        ],
        affectedDays: [],
        targetActivityId: null,
        explicitConfirmationForCompleted: false,
        usage: null,
      };
    }

    const prompt = buildAssistantIntentPrompt(trimmed, context);
    const result = await this.aiProvider.generateStructured({
      systemInstruction: INTENT_SYSTEM_INSTRUCTION,
      prompt,
      responseSchema: ASSISTANT_INTENT_GEMINI_SCHEMA,
      maxOutputTokens: 512,
    });

    const parsed = AssistantIntentRawSchema.safeParse(result.data);
    if (!parsed.success) {
      return {
        ...this.heuristicClassify(trimmed, context),
        usage: result.usage,
      };
    }

    const data = parsed.data;
    const explicitConfirmInText =
      /\b(confirm|yes|even though.*completed|replace.*completed|remove.*completed|override)\b/i.test(
        trimmed
      );

    return {
      intent: data.needsClarification ? "clarification_required" : data.intent,
      confidence: data.confidence,
      needsClarification: data.needsClarification,
      clarificationQuestions:
        data.clarificationQuestions.length > 0
          ? data.clarificationQuestions
          : data.needsClarification
            ? ["Could you share which day or preference you'd like me to adjust?"]
            : [],
      affectedDays: data.affectedDays,
      targetActivityId:
        data.targetActivityId ?? context.entryContext.selectedActivityId ?? null,
      explicitConfirmationForCompleted:
        data.explicitConfirmationForCompleted || explicitConfirmInText,
      usage: result.usage,
    };
  }

  private heuristicClassify(
    instruction: string,
    context: AssistantPromptContext
  ): Omit<ClassifiedIntentResult, "usage"> {
    const lower = instruction.toLowerCase();
    let intent: AssistantIntentType = "general_question";

    if (/\b(extend|add \d+ day|longer trip|extra day)\b/.test(lower)) {
      intent = "trip_extension";
    } else if (/\b(shorten|cut \d+ day|fewer days|reduce trip duration)\b/.test(lower)) {
      intent = "trip_shortening";
    } else if (/\b(cheaper|reduce expense|save money|cut cost|lower budget|budget)\b/.test(lower)) {
      intent = "budget_optimization";
    } else if (/\b(route|optimize route|driving order|reorder stops)\b/.test(lower)) {
      intent = "route_optimization";
    } else if (/\b(hotel|stay|accommodation|hostel|resort|homestay)\b/.test(lower) && /\b(change|switch|make|upgrade|downgrade)\b/.test(lower)) {
      intent = "accommodation_modification";
    } else if (/\b(train|flight|car|bus|bike|transport)\b/.test(lower) && /\b(change|switch|use)\b/.test(lower)) {
      intent = "transportation_modification";
    } else if (/\b(add destination|remove destination|skip|visit)\b/.test(lower) && /\b(destination|city|town)\b/.test(lower)) {
      intent = "destination_modification";
    } else if (/\b(replace|swap|remove|add activity|shift|reschedule|move time)\b/.test(lower)) {
      intent = "activity_modification";
    } else if (/\b(relaxing|pack more|adjust day|modify day)\b/.test(lower) || context.entryContext.entrySource === "day") {
      intent = /\?$/.test(lower) ? "general_question" : "day_modification";
    }

    return {
      intent,
      confidence: 0.65,
      needsClarification: false,
      clarificationQuestions: [],
      affectedDays: context.entryContext.selectedDayNumber
        ? [context.entryContext.selectedDayNumber]
        : [],
      targetActivityId: context.entryContext.selectedActivityId ?? null,
      explicitConfirmationForCompleted:
        /\b(confirm|even though completed|replace completed)\b/i.test(lower),
    };
  }
}
