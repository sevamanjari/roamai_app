import { envConfig, type EnvConfig } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import { CuratedGeoProvider } from "./curatedGeoProvider.js";
import { GeoapifyGeoProvider } from "./geoapifyProvider.js";
import type { GeoProvider } from "./geoProvider.js";
import { GoogleMapsGeoProvider } from "./googleMapsProvider.js";

/**
 * Selects the configured geo/routing provider without enabling paid APIs unless credentials exist.
 */
export function createGeoProvider(env: EnvConfig = envConfig): GeoProvider {
  if (env.geoProvider === "geoapify") {
    if (env.geoapifyApiKey) {
      return new GeoapifyGeoProvider({
        apiKey: env.geoapifyApiKey,
        timeoutMs: env.geoRequestTimeoutMs,
        maxRetries: env.geoMaxRetries,
        maxWaypoints: env.geoMaxWaypoints,
      });
    }
    logger.warn(
      "GEO_PROVIDER=geoapify requested without GEOAPIFY_API_KEY; falling back to CuratedLocalCatalogue."
    );
  }

  if (env.geoProvider === "google") {
    if (env.googleMapsApiKey) {
      return new GoogleMapsGeoProvider({
        apiKey: env.googleMapsApiKey,
        timeoutMs: env.geoRequestTimeoutMs,
        maxWaypoints: env.geoMaxWaypoints,
      });
    }
    logger.warn(
      "GEO_PROVIDER=google requested without GOOGLE_MAPS_API_KEY; falling back to CuratedLocalCatalogue."
    );
  }

  return new CuratedGeoProvider();
}
