import type { ResolvedLocation, RoutingTransportMode } from "../types/aiItinerary";

const MAX_GOOGLE_INTERMEDIATE_WAYPOINTS = 8;

export interface NavigationLegLink {
  id: string;
  label: string;
  url: string;
}

function formatCoordOrName(wp: ResolvedLocation): string {
  if (wp.latitude !== null && wp.longitude !== null) {
    return `${wp.latitude},${wp.longitude}`;
  }
  return wp.displayName;
}

function mapTravelMode(mode: RoutingTransportMode): string {
  if (mode === "walk") return "walking";
  if (mode === "bike") return "two-wheeler";
  if (mode === "train" || mode === "bus") return "transit";
  return "driving";
}

/**
 * Generates Google Maps universal navigation links from verified waypoints,
 * splitting automatically into sequential segments if waypoints exceed provider limits.
 */
export function buildExternalNavigationLinks(
  waypoints: ResolvedLocation[],
  mode: RoutingTransportMode
): NavigationLegLink[] {
  const usable = waypoints.filter(
    (w) => (w.latitude !== null && w.longitude !== null) || w.displayName.trim()
  );
  if (usable.length < 2) return [];

  const travelmode = mapTravelMode(mode);

  // Single universal URL fits origin + destination + up to 8 intermediate waypoints
  if (usable.length <= MAX_GOOGLE_INTERMEDIATE_WAYPOINTS + 2) {
    const origin = formatCoordOrName(usable[0]);
    const destination = formatCoordOrName(usable[usable.length - 1]);
    const middle = usable.slice(1, -1).map(formatCoordOrName);
    const params = new URLSearchParams({
      api: "1",
      origin,
      destination,
      travelmode,
    });
    if (middle.length > 0) {
      params.set("waypoints", middle.join("|"));
    }
    return [
      {
        id: "nav-full",
        label: `Full Route (${usable.length} stops)`,
        url: `https://www.google.com/maps/dir/?${params.toString()}`,
      },
    ];
  }

  // Segment fallback when route exceeds provider waypoint cap
  const legs: NavigationLegLink[] = [];
  for (let i = 0; i < usable.length - 1; i += 1) {
    const from = usable[i];
    const to = usable[i + 1];
    const params = new URLSearchParams({
      api: "1",
      origin: formatCoordOrName(from),
      destination: formatCoordOrName(to),
      travelmode,
    });
    legs.push({
      id: `nav-seg-${i}`,
      label: `${from.displayName.split(",")[0]} → ${to.displayName.split(",")[0]}`,
      url: `https://www.google.com/maps/dir/?${params.toString()}`,
    });
  }
  return legs;
}
