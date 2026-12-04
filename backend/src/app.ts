import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { AIProvider } from "./ai/aiProvider.js";
import { GeminiAIProvider } from "./ai/geminiProvider.js";
import { getDatabaseStatus } from "./config/db.js";
import { envConfig, type EnvConfig } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import {
  registerAuthTokenSecret,
  registerSessionValidator,
} from "./middleware/auth.js";
import { createGeoProvider } from "./providers/geo/createGeoProvider.js";
import type { GeoProvider } from "./providers/geo/geoProvider.js";
import { createWeatherProvider } from "./providers/weather/createWeatherProvider.js";
import type { WeatherProvider } from "./providers/weather/weatherProvider.js";
import {
  defaultTravelContextProviders,
  type TravelContextProviders,
} from "./providers/travelContextProviders.js";
import {
  createAdminRepository,
  type AdminRepository,
} from "./repositories/adminRepository.js";
import type { PlannerRepository } from "./repositories/plannerRepository.js";
import { createAccountRouter } from "./routes/accountRoutes.js";
import { createAdminRouter } from "./routes/adminRoutes.js";
import { createAIRouter } from "./routes/aiRoutes.js";
import { createAssistantRouter } from "./routes/assistantRoutes.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createBudgetRouter } from "./routes/budgetRoutes.js";
import { createItineraryRouter } from "./routes/itineraryRoutes.js";
import { createPublicPlatformRouter } from "./routes/publicPlatformRoutes.js";
import { createTripManagementRouter } from "./routes/tripManagementRoutes.js";
import { createPlacesRouter } from "./routes/placesRoutes.js";
import { createRoutesApiRouter } from "./routes/routesApiRoutes.js";
import {
  createPublicShareRouter,
  createShareAndOfflineRouter,
} from "./routes/shareAndOfflineRoutes.js";
import {
  createAlertsAndNotificationsRouter,
  createTripWeatherRouter,
  createWeatherRouter,
} from "./routes/weatherRoutes.js";
import { AssistantContextService } from "./services/assistantContextService.js";
import {
  createSmtpVerificationEmailSender,
  type AdminVerificationEmailSender,
} from "./services/emailService.js";
import { AssistantIntentService } from "./services/assistantIntentService.js";
import { AssistantModificationService } from "./services/assistantModificationService.js";
import { GeoVerificationService } from "./services/geoVerificationService.js";
import { ItineraryJobWorker } from "./services/itineraryJobWorker.js";
import { ModificationValidationService } from "./services/modificationValidationService.js";
import { RouteCalculationService } from "./services/routeCalculationService.js";
import { RouteOptimizationService } from "./services/routeOptimizationService.js";
import {
  WeatherMonitoringService,
  type ExpoPushSender,
} from "./services/weatherMonitoringService.js";
import { WeatherService } from "./services/weatherService.js";

export interface CreateAppOptions {
  repository: PlannerRepository;
  adminRepository?: AdminRepository;
  aiProvider?: AIProvider;
  geoProvider?: GeoProvider;
  weatherProvider?: WeatherProvider;
  pushSender?: ExpoPushSender;
  emailSender?: AdminVerificationEmailSender;
  contextProviders?: TravelContextProviders;
  env?: EnvConfig;
  autoProcessJobs?: boolean;
}

export function createApp(options: CreateAppOptions) {
  const env = options.env ?? envConfig;
  const adminRepository =
    options.adminRepository ?? createAdminRepository(options.repository);
  const aiProvider = options.aiProvider ?? new GeminiAIProvider();
  const geoProvider = options.geoProvider ?? createGeoProvider(env);
  const weatherProvider =
    options.weatherProvider ?? createWeatherProvider(env);
  const contextProviders =
    options.contextProviders ?? defaultTravelContextProviders;
  const emailSender =
    options.emailSender ?? createSmtpVerificationEmailSender(env);

  const geoVerificationService = new GeoVerificationService({
    provider: geoProvider,
    repository: options.repository,
    config: {
      geoDailyCreditLimit: env.geoDailyCreditLimit,
      geoLocationCacheTtlHours: env.geoLocationCacheTtlHours,
    },
  });

  const routeCalculationService = new RouteCalculationService({
    provider: geoProvider,
    repository: options.repository,
    verificationService: geoVerificationService,
    maxWaypoints: env.geoMaxWaypoints,
    dailyCreditLimit: env.geoDailyCreditLimit,
    routeCacheTtlHours: env.geoRouteCacheTtlHours,
  });

  const routeOptimizationService = new RouteOptimizationService({
    provider: geoProvider,
    repository: options.repository,
  });

  const weatherService = new WeatherService({
    provider: weatherProvider,
    repository: options.repository,
    geoVerificationService,
    cacheTtlMinutes: env.weatherCacheTtlMinutes,
    historicalCacheTtlHours: env.weatherHistoricalCacheTtlHours,
    dailyRefreshLimit: env.weatherDailyRefreshLimit,
  });

  const weatherMonitoringService = new WeatherMonitoringService({
    repository: options.repository,
    weatherService,
    pushSender: options.pushSender,
  });

  const assistantContextService = new AssistantContextService({
    repository: options.repository,
    contextProviders,
    maxTripDays: env.aiMaxTripDays,
    weatherService,
  });

  const assistantIntentService = new AssistantIntentService(aiProvider);

  const modificationValidationService = new ModificationValidationService({
    contextProviders,
    geoVerificationService,
    routeCalculationService,
    maxTripDays: env.aiMaxTripDays,
  });

  const assistantModificationService = new AssistantModificationService({
    repository: options.repository,
    aiProvider,
    contextService: assistantContextService,
    intentService: assistantIntentService,
    validationService: modificationValidationService,
    routeCalculationService,
    adminRepository,
    dailyAssistantLimit: env.aiDailyAssistantLimit,
  });

  const worker = new ItineraryJobWorker({
    repository: options.repository,
    adminRepository,
    aiProvider,
    contextProviders,
    geoVerificationService,
    routeCalculationService,
    weatherService,
    leaseDurationMs: env.jobLeaseTimeoutMs,
  });

  const kickWorker = () => {
    if (options.autoProcessJobs === false) return;
    setImmediate(() => {
      worker.processNextJob().catch(() => {});
    });
  };

  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  const allowedOrigins =
    env.corsOrigin === "*"
      ? true
      : Array.from(
          new Set([
            ...env.corsOrigin
              .split(",")
              .map((origin) => origin.trim())
              .filter(Boolean),
            ...env.adminCorsOrigin
              .split(",")
              .map((origin) => origin.trim())
              .filter(Boolean),
          ])
        );
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "256kb" }));

  app.get("/health", (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: "ok",
        env: env.nodeEnv,
        database: getDatabaseStatus(),
        uptimeSeconds: Math.round(process.uptime()),
        model: env.geminiModel,
        aiConfigured: Boolean(env.geminiApiKey),
        geoProvider: geoProvider.policy.providerName,
      },
    });
  });

  registerAuthTokenSecret(env.authTokenSecret);
  registerSessionValidator(async (userId, sessionId) => {
    if (
      (await options.repository.isAccountDeleted(userId)) ||
      (await adminRepository.isUserSuspended(userId))
    ) {
      return false;
    }
    if (sessionId) {
      return options.repository.isUserSessionActive(userId, sessionId);
    }
    return true;
  });

  app.use(
    "/api/auth",
    createAuthRouter(options.repository, {
      nodeEnv: env.nodeEnv,
      authTokenSecret: env.authTokenSecret,
      adminRepository,
    })
  );
  app.use(
    "/api/admin",
    createAdminRouter({
      adminRepository,
      plannerRepository: options.repository,
      adminTokenSecret: env.adminTokenSecret,
      adminSessionTtlSeconds: env.adminSessionTtlSeconds,
      adminMfaIssuer: env.adminMfaIssuer,
      nodeEnv: env.nodeEnv,
      aiConfigured: Boolean(env.geminiApiKey),
      geoProviderName: geoProvider.policy.providerName,
      weatherProviderName: weatherProvider.policy.providerName,
      aiProvider,
      pushSender: options.pushSender,
      emailSender,
      onJobQueued: kickWorker,
    })
  );
  app.use(
    "/api",
    createPublicPlatformRouter({
      adminRepository,
      plannerRepository: options.repository,
    })
  );
  app.use(
    "/api/places",
    createPlacesRouter({
      verificationService: geoVerificationService,
      rateLimitWindowMs: env.geoRateLimitWindowMs,
      rateLimitMaxRequests: env.geoRateLimitMaxRequests,
    })
  );
  app.use(
    "/api/routes",
    createRoutesApiRouter({
      repository: options.repository,
      routeCalculationService,
      routeOptimizationService,
      rateLimitWindowMs: env.geoRateLimitWindowMs,
      rateLimitMaxRequests: env.geoRateLimitMaxRequests,
    })
  );
  app.use(
    "/api/ai",
    createAIRouter({
      aiProvider,
      contextProviders,
      repository: options.repository,
      adminRepository,
      dailyLimit: env.aiDailyGenerationLimit,
      rateLimitWindowMs: env.aiRateLimitWindowMs,
      rateLimitMaxRequests: env.aiRateLimitMaxRequests,
    })
  );
  app.use(
    "/api/itineraries",
    createBudgetRouter({
      repository: options.repository,
    })
  );
  app.use(
    "/api/itineraries",
    createAssistantRouter({
      repository: options.repository,
      assistantService: assistantModificationService,
      maxInstructionChars: env.aiAssistantMaxInstructionChars,
      rateLimitWindowMs: env.aiRateLimitWindowMs,
      rateLimitMaxRequests: env.aiRateLimitMaxRequests,
    })
  );
  app.use(
    "/",
    createPublicShareRouter({
      repository: options.repository,
    })
  );
  app.use(
    "/api/itineraries",
    createShareAndOfflineRouter({
      repository: options.repository,
      geoProvider,
    })
  );
  app.use(
    "/api/itineraries",
    createTripManagementRouter({
      repository: options.repository,
    })
  );
  app.use(
    "/api/weather",
    createWeatherRouter({
      weatherService,
      rateLimitWindowMs: env.weatherRateLimitWindowMs,
      rateLimitMaxRequests: env.weatherRateLimitMaxRequests,
    })
  );
  app.use(
    "/api",
    createAccountRouter({
      repository: options.repository,
      nodeEnv: env.nodeEnv,
    })
  );
  app.use(
    "/api",
    createAlertsAndNotificationsRouter({
      repository: options.repository,
    })
  );
  app.use(
    "/api/itineraries",
    createTripWeatherRouter({
      repository: options.repository,
      weatherService,
      rateLimitWindowMs: env.weatherRateLimitWindowMs,
      rateLimitMaxRequests: env.weatherRateLimitMaxRequests,
    })
  );
  app.use(
    "/api/itineraries",
    createItineraryRouter({
      repository: options.repository,
      adminRepository,
      maxTripDays: env.aiMaxTripDays,
      dailyLimit: env.aiDailyGenerationLimit,
      maxJobAttempts: env.aiMaxRetries + 1,
      rateLimitWindowMs: env.aiRateLimitWindowMs,
      rateLimitMaxRequests: env.aiRateLimitMaxRequests,
      onJobQueued: kickWorker,
      routeCalculationService,
      routeOptimizationService,
    })
  );

  app.use(errorHandler);

  return {
    app,
    worker,
    weatherService,
    weatherMonitoringService,
    adminRepository,
  };
}
