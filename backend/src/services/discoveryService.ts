import type { AIProvider } from "../ai/aiProvider.js";
import { DISCOVERY_GEMINI_SCHEMA } from "../ai/geminiProvider.js";
import {
  buildDiscoveryPrompt,
  DISCOVERY_PROMPT_VERSION,
  DISCOVERY_SYSTEM_INSTRUCTION,
} from "../ai/prompts.js";
import type { TravelContextProviders } from "../providers/travelContextProviders.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type { DiscoveryResponse } from "../types/shared.js";
import { validateDiscoveryOutput } from "../validation/aiResponseSchemas.js";
import type { ValidatedDiscoveryRequest } from "../validation/requestSchemas.js";
import {
  assertWithinDailyLimit,
  estimateFlashCostUsd,
  getUtcDateKey,
} from "./usageLimitService.js";

export async function runDestinationDiscovery(params: {
  userId: string;
  request: ValidatedDiscoveryRequest;
  aiProvider: AIProvider;
  contextProviders: TravelContextProviders;
  repository: PlannerRepository;
  dailyLimit: number;
}): Promise<DiscoveryResponse> {
  const { userId, request, aiProvider, contextProviders, repository, dailyLimit } =
    params;

  await assertWithinDailyLimit(repository, userId, dailyLimit);

  const curatedCatalogue =
    await contextProviders.destinationInfo.listAllCurated();
  const curatedNames = new Set(
    curatedCatalogue.map((d) => d.name.trim().toLowerCase())
  );

  const prompt = buildDiscoveryPrompt(request, curatedCatalogue);
  const aiResult = await aiProvider.generateStructured({
    systemInstruction: DISCOVERY_SYSTEM_INSTRUCTION,
    prompt,
    responseSchema: DISCOVERY_GEMINI_SCHEMA,
  });

  const validated = validateDiscoveryOutput(
    aiResult.data,
    curatedNames,
    DISCOVERY_PROMPT_VERSION,
    aiResult.usage.model
  );

  await repository.recordAIUsage({
    userId,
    dateKey: getUtcDateKey(),
    operation: "discover",
    providerModel: aiResult.usage.model,
    inputTokens: aiResult.usage.inputTokens,
    outputTokens: aiResult.usage.outputTokens,
    latencyMs: aiResult.usage.latencyMs,
    estimatedCostUsd: estimateFlashCostUsd(
      aiResult.usage.inputTokens,
      aiResult.usage.outputTokens
    ),
  });

  return validated;
}
