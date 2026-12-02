import type {
  ResolvedLocation,
  RouteSegment,
} from "../../types/aiItinerary";

export interface ItineraryRouteMapProps {
  waypoints: ResolvedLocation[];
  segments: RouteSegment[];
  attributionText: string;
  selectedDayNumber: number | null;
  selectedWaypoint: ResolvedLocation | null;
  onSelectWaypoint: (waypoint: ResolvedLocation | null) => void;
}
