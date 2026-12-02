import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";
import { envConfig, validateProductionStartupEnv } from "./config/env.js";
import { MongoPlannerRepository } from "./repositories/plannerRepository.js";
import { logger } from "./utils/logger.js";

async function start() {
  validateProductionStartupEnv(envConfig);
  await connectDatabase(envConfig.mongoUri);

  const repository = new MongoPlannerRepository();
  const { app, worker, weatherMonitoringService } = createApp({
    repository,
    env: envConfig,
    autoProcessJobs: true,
  });

  // Periodic background recovery sweep for queued or expired-lease jobs
  const recoveryInterval = setInterval(() => {
    worker.processNextJob().catch((err) => {
      logger.error("Background worker sweep error", {
        error: err instanceof Error ? err : String(err),
      });
    });
  }, 3000);

  // Periodic lease-locked weather monitoring & alert generation sweep
  const weatherMonitorInterval = setInterval(() => {
    weatherMonitoringService.runMonitoringSweep().catch((err) => {
      logger.error("Weather monitoring sweep error", {
        error: err instanceof Error ? err : String(err),
      });
    });
  }, envConfig.weatherMonitorIntervalMs);

  const server = app.listen(envConfig.port, "0.0.0.0", () => {
    logger.info(`RoamAI backend listening on 0.0.0.0:${envConfig.port}`, {
      env: envConfig.nodeEnv,
      model: envConfig.geminiModel,
      aiConfigured: Boolean(envConfig.geminiApiKey),
      geoProvider: envConfig.geoProvider,
    });
  });

  const shutdown = async () => {
    clearInterval(recoveryInterval);
    clearInterval(weatherMonitorInterval);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  logger.error("Failed to start RoamAI backend", {
    error: err instanceof Error ? err : String(err),
  });
  process.exit(1);
});
