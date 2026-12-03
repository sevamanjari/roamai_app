import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { envConfig } from "../config/env.js";
import { logger } from "../utils/logger.js";
import type {
  AIProvider,
  GenerateStructuredParams,
  GenerateStructuredResult,
} from "./aiProvider.js";

export const DISCOVERY_GEMINI_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          stateOrRegion: { type: Type.STRING },
          region: { type: Type.STRING },
          country: { type: Type.STRING },
          overview: { type: Type.STRING },
          reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedDuration: {
            type: Type.OBJECT,
            properties: {
              minDays: { type: Type.INTEGER },
              maxDays: { type: Type.INTEGER },
              label: { type: Type.STRING },
            },
            required: ["minDays", "maxDays", "label"],
          },
          estimatedBudgetRange: {
            type: Type.OBJECT,
            properties: {
              currency: { type: Type.STRING },
              minPerPerson: { type: Type.NUMBER, nullable: true },
              maxPerPerson: { type: Type.NUMBER, nullable: true },
              assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["currency", "minPerPerson", "maxPerPerson", "assumptions"],
          },
          relevantInterests: { type: Type.ARRAY, items: { type: Type.STRING } },
          travelConsiderations: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "id",
          "name",
          "stateOrRegion",
          "region",
          "country",
          "overview",
          "reasons",
          "recommendedDuration",
          "estimatedBudgetRange",
          "relevantInterests",
          "travelConsiderations",
        ],
      },
    },
    assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
    limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["recommendations", "assumptions", "limitations"],
};

export const ITINERARY_GEMINI_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    totalDurationDays: { type: Type.INTEGER },
    travellerCount: { type: Type.INTEGER },
    destinationSequence: { type: Type.ARRAY, items: { type: Type.STRING } },
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          theme: { type: Type.STRING },
          primaryDestination: { type: Type.STRING },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                category: { type: Type.STRING },
                location: { type: Type.STRING },
                schedule: {
                  type: Type.OBJECT,
                  properties: {
                    period: { type: Type.STRING },
                    startTime: { type: Type.STRING },
                    endTime: { type: Type.STRING },
                  },
                  required: ["period"],
                },
                estimatedDurationMinutes: { type: Type.INTEGER, nullable: true },
                estimatedCost: {
                  type: Type.OBJECT,
                  properties: {
                    amount: { type: Type.NUMBER, nullable: true },
                    currency: { type: Type.STRING },
                    scope: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                  required: ["amount", "currency", "scope"],
                },
                isMandatory: { type: Type.BOOLEAN },
              },
              required: [
                "id",
                "name",
                "description",
                "category",
                "location",
                "estimatedDurationMinutes",
                "isMandatory",
              ],
            },
          },
          overnightStay: {
            type: Type.OBJECT,
            properties: {
              area: { type: Type.STRING },
              style: { type: Type.STRING },
              estimatedCostPerNight: { type: Type.NUMBER, nullable: true },
              note: { type: Type.STRING },
            },
            required: ["area", "style"],
          },
        },
        required: ["dayNumber", "title", "theme", "primaryDestination", "activities"],
      },
    },
    transportationRequirements: {
      type: Type.OBJECT,
      properties: {
        primaryMode: { type: Type.STRING },
        localTransport: { type: Type.STRING },
        notes: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["primaryMode", "localTransport", "notes"],
    },
    overnightStayRecommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          destination: { type: Type.STRING },
          area: { type: Type.STRING },
          tier: { type: Type.STRING },
          nights: { type: Type.INTEGER },
          note: { type: Type.STRING },
        },
        required: ["destination", "area", "tier", "nights", "note"],
      },
    },
    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
    alternativeActivities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          reason: { type: Type.STRING },
          category: { type: Type.STRING },
        },
        required: ["dayNumber", "title", "reason", "category"],
      },
    },
    travelAdvisories: { type: Type.ARRAY, items: { type: Type.STRING } },
    packingChecklist: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING },
          category: { type: Type.STRING },
          essential: { type: Type.BOOLEAN },
        },
        required: ["item", "category", "essential"],
      },
    },
    assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
    limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "title",
    "summary",
    "totalDurationDays",
    "travellerCount",
    "destinationSequence",
    "days",
    "transportationRequirements",
    "overnightStayRecommendations",
    "recommendations",
    "alternativeActivities",
    "travelAdvisories",
    "packingChecklist",
    "assumptions",
    "limitations",
  ],
};

export class GeminiAIError extends Error {
  code: string;
  retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

export class GeminiAIProvider implements AIProvider {
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly defaultMaxOutputTokens: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private client: GoogleGenAI | null = null;

  constructor(options?: {
    apiKey?: string;
    modelName?: string;
    maxOutputTokens?: number;
    timeoutMs?: number;
    maxRetries?: number;
  }) {
    this.apiKey = options?.apiKey ?? envConfig.geminiApiKey;
    this.modelName = options?.modelName ?? envConfig.geminiModel;
    this.defaultMaxOutputTokens =
      options?.maxOutputTokens ?? envConfig.aiMaxOutputTokens;
    this.defaultTimeoutMs = options?.timeoutMs ?? envConfig.aiRequestTimeoutMs;
    this.maxRetries = options?.maxRetries ?? envConfig.aiMaxRetries;
  }

  private getClient(): GoogleGenAI {
    if (!this.apiKey) {
      throw new GeminiAIError(
        "AI_NOT_CONFIGURED",
        "Gemini API credentials are not configured on the backend.",
        false
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
    return this.client;
  }

  async generateStructured<T = unknown>(
    params: GenerateStructuredParams
  ): Promise<GenerateStructuredResult<T>> {
    const client = this.getClient();
    const timeoutMs = params.timeoutMs ?? this.defaultTimeoutMs;
    const maxOutputTokens =
      params.maxOutputTokens ?? this.defaultMaxOutputTokens;

    let lastErr: unknown = null;
    let activeModel = this.modelName;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();

      try {
        const response = await client.models.generateContent({
          model: activeModel,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: "application/json",
            responseSchema: params.responseSchema,
            maxOutputTokens,
            abortSignal: controller.signal,
          },
        });

        clearTimeout(timeoutHandle);
        const latencyMs = Date.now() - startedAt;

        if (!response.text) {
          throw new GeminiAIError(
            "AI_EMPTY_RESPONSE",
            "Gemini returned an empty response.",
            true
          );
        }

        const parsed = JSON.parse(stripMarkdownJsonFences(response.text)) as T;
        return {
          data: parsed,
          usage: {
            inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
            outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
            latencyMs,
            model: activeModel,
          },
        };
      } catch (err) {
        clearTimeout(timeoutHandle);
        lastErr = err;
        const rawErrMsg = err instanceof Error ? err.message : String(err);
        logger.warn("Gemini structured generation attempt failed", {
          model: activeModel,
          attempt,
          errorMessage: rawErrMsg,
        });

        const isAbort =
          err instanceof Error &&
          (err.name === "AbortError" ||
            err.message.toLowerCase().includes("aborted"));

        if (isAbort) {
          lastErr = new GeminiAIError(
            "AI_TIMEOUT",
            `Gemini request timed out after ${timeoutMs}ms.`,
            true
          );
        }

        const isRetryable =
          lastErr instanceof GeminiAIError
            ? lastErr.retryable
            : isTransientError(lastErr);

        if (!isRetryable || attempt === this.maxRetries) {
          break;
        }

        // Fail over to secondary fast Flash-Lite model if primary is overloaded or unavailable
        const lowerMsg = rawErrMsg.toLowerCase();
        if (
          lowerMsg.includes("503") ||
          lowerMsg.includes("unavailable") ||
          lowerMsg.includes("high demand") ||
          lowerMsg.includes("429") ||
          lowerMsg.includes("404") ||
          lowerMsg.includes("not_found")
        ) {
          activeModel =
            activeModel === "gemini-3.5-flash-lite"
              ? "gemini-3.1-flash-lite"
              : "gemini-3.5-flash-lite";
        }

        const backoffMs = Math.min(1000 * Math.pow(2, attempt), 4000);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    if (lastErr instanceof GeminiAIError) {
      throw lastErr;
    }

    throw new GeminiAIError(
      "AI_PROVIDER_ERROR",
      "Failed to generate structured AI output.",
      true
    );
  }
}

function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function isTransientError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("500") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("fetch failed") ||
    msg.includes("timeout") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout")
  );
}
