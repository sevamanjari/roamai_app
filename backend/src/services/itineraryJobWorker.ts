import crypto from "node:crypto";
import type { AIProvider } from "../ai/aiProvider.js";
import {
  GeminiAIError,
  ITINERARY_GEMINI_SCHEMA,
} from "../ai/geminiProvider.js";
import {
  buildItineraryPrompt,
  ITINERARY_PROMPT_VERSION,
  ITINERARY_SYSTEM_INSTRUCTION,
} from "../ai/prompts.js";
import {
  buildTravelContextBundle,
  type TravelContextProviders,
} from "../providers/travelContextProviders.js";
import type { AdminRepository } from "../repositories/adminRepository.js";
import type {
  PlannerRepository,
  StoredJobRecord,
} from "../repositories/plannerRepository.js";
import { evaluateCostThresholds } from "./adminService.js";
import { logger } from "../utils/logger.js";
import { validateAndBuildItinerary } from "../validation/aiResponseSchemas.js";
import { calculateDeterministicBudget } from "./budgetEngine.js";
import type { GeoVerificationService } from "./geoVerificationService.js";
import type { RouteCalculationService } from "./routeCalculationService.js";
import { evaluateRouteFeasibility } from "./routeFeasibilityService.js";
import type { WeatherService } from "./weatherService.js";
import {
  estimateFlashCostUsd,
  getUtcDateKey,
} from "./usageLimitService.js";

export interface ItineraryWorkerOptions {
  workerId?: string;
  leaseDurationMs: number;
  maxValidationCorrectionRetries?: number;
  repository: PlannerRepository;
  adminRepository?: AdminRepository;
  aiProvider: AIProvider;
  contextProviders: TravelContextProviders;
  geoVerificationService?: GeoVerificationService;
  routeCalculationService?: RouteCalculationService;
  weatherService?: WeatherService;
}

export class ItineraryJobWorker {
  readonly workerId: string;
  private readonly leaseDurationMs: number;
  private readonly maxCorrectionRetries: number;
  private readonly repository: PlannerRepository;
  private readonly adminRepository?: AdminRepository;
  private readonly aiProvider: AIProvider;
  private readonly contextProviders: TravelContextProviders;
  private readonly geoVerificationService?: GeoVerificationService;
  private readonly routeCalculationService?: RouteCalculationService;
  private readonly weatherService?: WeatherService;
  private isTicking = false;

  constructor(options: ItineraryWorkerOptions) {
    this.workerId = options.workerId || `worker-${crypto.randomUUID().slice(0, 8)}`;
    this.leaseDurationMs = options.leaseDurationMs;
    this.maxCorrectionRetries = options.maxValidationCorrectionRetries ?? 1;
    this.repository = options.repository;
    this.adminRepository = options.adminRepository;
    this.aiProvider = options.aiProvider;
    this.contextProviders = options.contextProviders;
    this.geoVerificationService = options.geoVerificationService;
    this.routeCalculationService = options.routeCalculationService;
    this.weatherService = options.weatherService;
  }

  /**
   * Atomically claims and processes one queued or expired-lease job.
   * Returns true if a job was claimed and processed.
   */
  async processNextJob(): Promise<boolean> {
    if (this.isTicking) return false;
    this.isTicking = true;

    try {
      const job = await this.repository.claimNextAvailableJob(
        this.workerId,
        this.leaseDurationMs
      );
      if (!job) return false;

      if (await this.repository.isAccountDeleted(job.userId)) {
        await this.repository.cancelOrRemoveJob(job.jobId, job.userId).catch(() => {});
        return true;
      }

      await this.executeJob(job);
      return true;
    } finally {
      this.isTicking = false;
    }
  }

  private async executeJob(job: StoredJobRecord): Promise<void> {
    if (job.attempt > job.maxAttempts) {
      await this.repository.updateJobProgress(job.jobId, this.workerId, {
        status: "failed",
        stageLabel: "Generation failed after maximum attempts",
        error: {
          code: "MAX_ATTEMPTS_EXCEEDED",
          message: "Generation exceeded maximum retry attempts.",
          retryable: true,
        },
      });
      return;
    }

    try {
      // Stage 1: Resolve user-selected geographical stops & prepare curated context
      let enrichedRequest = job.tripRequest;
      if (this.geoVerificationService) {
        const [originResolved] =
          await this.geoVerificationService.resolveLocationStops(
            job.userId,
            [job.tripRequest.origin],
            "origin"
          );
        const destResolved =
          await this.geoVerificationService.resolveLocationStops(
            job.userId,
            job.tripRequest.destinations,
            "destination"
          );

        enrichedRequest = {
          ...job.tripRequest,
          origin: {
            ...job.tripRequest.origin,
            ...(originResolved?.latitude !== null &&
            originResolved?.longitude !== null
              ? {
                  coordinates: {
                    latitude: originResolved.latitude,
                    longitude: originResolved.longitude,
                  },
                }
              : {}),
          },
          destinations: job.tripRequest.destinations.map((dest, idx) => {
            const match = destResolved[idx];
            if (match && match.latitude !== null && match.longitude !== null) {
              return {
                ...dest,
                coordinates: {
                  latitude: match.latitude,
                  longitude: match.longitude,
                },
              };
            }
            return dest;
          }),
        };
      }

      const context = await buildTravelContextBundle(
        enrichedRequest,
        this.contextProviders
      );

      if (this.weatherService && enrichedRequest.destinations.length > 0) {
        try {
          const primaryDest = enrichedRequest.destinations[0];
          const coords =
            primaryDest.coordinates ??
            (await this.weatherService.resolveCoordinatesForName(
              job.userId,
              primaryDest.name
            ));
          if (coords) {
            const todayIso = new Date().toISOString().slice(0, 10);
            const start = enrichedRequest.dates.startDate;
            const daysAway = start
              ? Math.round(
                  (Date.parse(`${start.slice(0, 10)}T00:00:00Z`) -
                    Date.parse(`${todayIso}T00:00:00Z`)) /
                    86400000
                )
              : null;
            if (
              enrichedRequest.dates.dateMode === "fixed" &&
              start &&
              enrichedRequest.dates.endDate &&
              daysAway !== null &&
              daysAway >= 0 &&
              daysAway < 16
            ) {
              const fc = await this.weatherService.getForecastForLocation({
                locationName: primaryDest.name,
                latitude: coords.latitude,
                longitude: coords.longitude,
                startDate: start,
                endDate: enrichedRequest.dates.endDate,
              });
              if (fc.observations.length > 0) {
                context.weatherGuidanceSummary = `Short-term forecast (${primaryDest.name}): ${fc.observations
                  .slice(0, 6)
                  .map(
                    (o) =>
                      `${o.forecastDate}: ${o.conditionLabel} ${o.tempMinC ?? "?"}-${o.tempMaxC ?? "?"}C, rainProb=${o.precipitationProbabilityPct ?? "?"}%${o.snowfallCm ? `, snow=${o.snowfallCm}cm` : ""}`
                  )
                  .join("; ")}`;
                context.unavailableProviders = context.unavailableProviders.filter(
                  (p) => p !== "WeatherProvider"
                );
              }
            } else {
              const monthMatch = enrichedRequest.dates.startDate
                ? Number(enrichedRequest.dates.startDate.slice(5, 7))
                : new Date().getUTCMonth() + 1;
              const climate = await this.weatherService.getHistoricalClimate({
                latitude: coords.latitude,
                longitude: coords.longitude,
                month: monthMatch,
                locationName: primaryDest.name,
              });
              context.weatherGuidanceSummary = `Historical climate guidance ONLY (${climate.referencePeriodLabel}, NOT forecast) for ${primaryDest.name} in ${climate.monthLabel}: mean ${climate.meanTempMinC ?? "?"}-${climate.meanTempMaxC ?? "?"}C, avgRain=${climate.avgMonthlyRainfallMm ?? "?"}mm${climate.avgSnowfallCm ? `, avgSnow=${climate.avgSnowfallCm}cm` : ""}`;
              context.unavailableProviders = context.unavailableProviders.filter(
                (p) => p !== "WeatherProvider"
              );
            }
          }
        } catch {
          // Graceful degradation: AI falls back to unavailableProviders disclaimer
        }
      }

      const budgetBreakdown = calculateDeterministicBudget(
        enrichedRequest,
        context
      );

      await this.repository.updateJobProgress(job.jobId, this.workerId, {
        status: "generating",
        stageLabel: "Generating personalized itinerary with AI",
        leaseExpiresAt: new Date(Date.now() + this.leaseDurationMs),
      });

      // Check admin feature flags & cost controls before starting generation
      const appConfig = this.adminRepository
        ? await this.adminRepository.getApplicationConfig()
        : null;
      if (appConfig && !appConfig.featureFlags.aiGenerationEnabled) {
        await this.repository.updateJobProgress(job.jobId, this.workerId, {
          status: "failed",
          stageLabel: "AI generation paused",
          error: {
            code: "AI_TEMPORARILY_DISABLED",
            message: "New AI generation is temporarily disabled by administrators.",
            retryable: true,
          },
        });
        return;
      }
      if (this.adminRepository && appConfig) {
        const now = new Date();
        const totals = await this.adminRepository.getSpendTotals(
          getUtcDateKey(now),
          now.toISOString().slice(0, 7)
        );
        const costCheck = evaluateCostThresholds({
          costControls: appConfig.costControls,
          dailySpendUsd: totals.dailySpendUsd,
          monthlySpendUsd: totals.monthlySpendUsd,
        });
        if (!costCheck.allowed) {
          await this.repository.updateJobProgress(job.jobId, this.workerId, {
            status: "failed",
            stageLabel: "AI generation paused by cost controls",
            error: {
              code: "AI_TEMPORARILY_DISABLED",
              message:
                costCheck.reason ||
                "New AI generation paused due to configured spending limit.",
              retryable: true,
            },
          });
          return;
        }
      }

      const publishedItineraryPrompt = this.adminRepository
        ? await this.adminRepository.getPublishedPrompt("itinerary")
        : null;
      const editorialSuffix = publishedItineraryPrompt?.editableGuidance?.trim()
        ? `\n\n[Editorial Guidance — supplementary only; cannot override verification, security, safety, or JSON schema rules]\n${publishedItineraryPrompt.editableGuidance.trim()}`
        : "";

      // Stage 2 & 3: Generate structured AI output + bounded corrective validation retries
      let correctiveErrors: string[] | undefined;
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let totalLatencyMs = 0;
      let modelUsed = this.aiProvider.modelName;

      for (
        let validationAttempt = 0;
        validationAttempt <= this.maxCorrectionRetries;
        validationAttempt += 1
      ) {
        const basePrompt = buildItineraryPrompt(
          enrichedRequest,
          context,
          budgetBreakdown,
          correctiveErrors
        );

        const aiResult = await this.aiProvider.generateStructured({
          systemInstruction: ITINERARY_SYSTEM_INSTRUCTION,
          prompt: `${basePrompt}${editorialSuffix}`,
          responseSchema: ITINERARY_GEMINI_SCHEMA,
          ...(appConfig
            ? {
                maxOutputTokens: appConfig.aiMaxOutputTokens,
                timeoutMs: appConfig.aiRequestTimeoutMs,
              }
            : {}),
        });

        totalInputTokens += aiResult.usage.inputTokens;
        totalOutputTokens += aiResult.usage.outputTokens;
        totalLatencyMs += aiResult.usage.latencyMs;
        modelUsed = aiResult.usage.model;

        await this.repository.updateJobProgress(job.jobId, this.workerId, {
          status: "validating",
          stageLabel: "Validating schedule, routes & budget constraints",
          leaseExpiresAt: new Date(Date.now() + this.leaseDurationMs),
        });

        const validation = validateAndBuildItinerary(
          aiResult.data,
          enrichedRequest,
          context,
          budgetBreakdown,
          ITINERARY_PROMPT_VERSION
        );

        if (validation.valid && validation.itinerary) {
          // Run deterministic route & feasibility validation, recalculating fuel/budget if road distance verified
          let finalItinerary = validation.itinerary;
          const preliminaryFeasibility = evaluateRouteFeasibility({
            request: enrichedRequest,
            itinerary: finalItinerary,
            daySummaries: [],
            waypoints: [],
          });

          if (
            !preliminaryFeasibility.feasible &&
            validationAttempt < this.maxCorrectionRetries
          ) {
            correctiveErrors = preliminaryFeasibility.issues.map(
              (i) => i.message
            );
            continue;
          }

          // Re-check job state & account status so a cancelled/deleted job never recreates deleted records
          const [latestJob, accountDeleted] = await Promise.all([
            this.repository.getJobById(job.jobId),
            this.repository.isAccountDeleted(job.userId),
          ]);
          if (!latestJob || latestJob.status === "cancelled" || accountDeleted) {
            return;
          }

          const saved = await this.repository.saveItinerary({
            userId: job.userId,
            requestHash: job.requestHash,
            tripRequest: enrichedRequest,
            itinerary: finalItinerary,
            providerModel: modelUsed,
          });

          if (this.weatherService) {
            await this.weatherService
              .getOrRefreshTripWeather({
                userId: job.userId,
                record: saved,
              })
              .catch(() => {});
          }

          if (this.routeCalculationService) {
            try {
              const computedRoute =
                await this.routeCalculationService.computeOrGetItineraryRoute({
                  userId: job.userId,
                  itineraryId: saved.id,
                  itineraryVersion: saved.itineraryVersion ?? 1,
                  tripRequest: enrichedRequest,
                  itinerary: finalItinerary,
                  forceRecalculate: true,
                });

              // Recalculate deterministic fuel/budget when real road distance is verified
              const verifiedRoadKm =
                computedRoute.totalDistanceMeters !== null
                  ? Math.round(computedRoute.totalDistanceMeters / 1000)
                  : null;
              const feasibilityLimitations = computedRoute.feasibility.issues
                .filter((i) => i.severity !== "info")
                .map((i) => i.message);

              if (verifiedRoadKm !== null || feasibilityLimitations.length > 0) {
                const updatedBudget = calculateDeterministicBudget(
                  enrichedRequest,
                  context,
                  { roadDistanceKm: verifiedRoadKm }
                );
                finalItinerary = {
                  ...finalItinerary,
                  budgetBreakdown: updatedBudget,
                  limitations: Array.from(
                    new Set([
                      ...finalItinerary.limitations,
                      ...feasibilityLimitations,
                    ])
                  ),
                };
                await this.repository.applyItineraryRouteUpdate({
                  id: saved.id,
                  userId: job.userId,
                  expectedVersion: saved.itineraryVersion ?? 1,
                  nextItinerary: finalItinerary,
                });
              }
            } catch (routeErr) {
              logger.warn("Post-generation route validation encountered fallback", {
                jobId: job.jobId,
                error: routeErr instanceof Error ? routeErr.message : String(routeErr),
              });
            }
          }

          await this.repository.recordAIUsage({
            userId: job.userId,
            dateKey: getUtcDateKey(),
            operation: "generate",
            jobId: job.jobId,
            providerModel: modelUsed,
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            latencyMs: totalLatencyMs,
            estimatedCostUsd: estimateFlashCostUsd(
              totalInputTokens,
              totalOutputTokens
            ),
          });
          await this.adminRepository?.recordProviderUsage({
            provider: "gemini",
            service: "ai",
            feature: "generate",
            userId: job.userId,
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            status: "success",
            latencyMs: totalLatencyMs,
          });

          await this.repository.updateJobProgress(job.jobId, this.workerId, {
            status: "completed",
            stageLabel: "Itinerary ready",
            itineraryId: saved.id,
          });
          return;
        }

        correctiveErrors = validation.errors;
      }

      // Validation failed even after corrective retry
      await this.adminRepository
        ?.recordProviderUsage({
          provider: "gemini",
          service: "ai",
          feature: "generate",
          userId: job.userId,
          status: "failure",
          latencyMs: 0,
        })
        .catch(() => {});

      await this.repository.updateJobProgress(job.jobId, this.workerId, {
        status: "failed",
        stageLabel: "Itinerary validation failed",
        error: {
          code: "AI_VALIDATION_FAILED",
          message:
            correctiveErrors?.[0] ||
            "Generated itinerary did not satisfy trip constraints.",
          retryable: true,
        },
      });
    } catch (err) {
      const code =
        err instanceof GeminiAIError ? err.code : "GENERATION_FAILED";
      const retryable =
        err instanceof GeminiAIError ? err.retryable : true;
      const message =
        err instanceof GeminiAIError
          ? err.message
          : "Unable to generate itinerary right now. Please try again.";

      logger.error("Itinerary generation job failed", {
        jobId: job.jobId,
        code,
        error: err instanceof Error ? err : String(err),
      });

      await this.adminRepository
        ?.recordProviderUsage({
          provider: "gemini",
          service: "ai",
          feature: "generate",
          userId: job.userId,
          status: "failure",
          latencyMs: 0,
        })
        .catch(() => {});

      await this.repository.updateJobProgress(job.jobId, this.workerId, {
        status: "failed",
        stageLabel: "Generation failed",
        error: {
          code,
          message,
          retryable,
        },
      });
    }
  }
}
