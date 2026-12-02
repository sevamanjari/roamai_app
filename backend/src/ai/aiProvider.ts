import type { Schema } from "@google/genai";

export interface AIUsageMetrics {
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  model: string;
}

export interface GenerateStructuredParams {
  systemInstruction: string;
  prompt: string;
  responseSchema: Schema;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface GenerateStructuredResult<T = unknown> {
  data: T;
  usage: AIUsageMetrics;
}

export interface AIProvider {
  readonly modelName: string;
  generateStructured<T = unknown>(
    params: GenerateStructuredParams
  ): Promise<GenerateStructuredResult<T>>;
}
