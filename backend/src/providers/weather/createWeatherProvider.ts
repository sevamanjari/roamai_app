import type { EnvConfig } from "../../config/env.js";
import { OpenMeteoWeatherProvider } from "./openMeteoProvider.js";
import { OpenWeatherProvider } from "./openWeatherProvider.js";
import type { WeatherProvider } from "./weatherProvider.js";

export function createWeatherProvider(env: EnvConfig): WeatherProvider {
  if (env.weatherProvider === "openweather" && env.openWeatherApiKey) {
    return new OpenWeatherProvider({
      apiKey: env.openWeatherApiKey,
      timeoutMs: env.weatherRequestTimeoutMs,
    });
  }

  return new OpenMeteoWeatherProvider({
    forecastUrl: env.openMeteoForecastUrl,
    archiveUrl: env.openMeteoArchiveUrl,
    apiKey: env.openMeteoApiKey,
    timeoutMs: env.weatherRequestTimeoutMs,
    maxRetries: env.weatherMaxRetries,
  });
}

