import type { ManagedTripSummaryDTO } from "../types/aiItinerary";
import type { ExistingTripSummary } from "../types/navigation";
import type { TripDraftRecord } from "../types/tripPlanning";
import { toExistingTripSummary } from "../services/tripDraftService";

export function getClientTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

export function formatTripDateLabel(trip: ManagedTripSummaryDTO): string {
  if (trip.dateMode === "fixed" && trip.startDate && trip.endDate) {
    return `${trip.startDate} – ${trip.endDate}`;
  }
  if (trip.preferredMonth) {
    return `Flexible (${trip.preferredMonth}) · ${trip.totalDurationDays}d`;
  }
  return `Flexible Dates · ${trip.totalDurationDays}d`;
}

/**
 * Computes at most ONE contextual card for Home in strict Section 13 priority:
 * 1. Ongoing journey
 * 2. Upcoming journey
 * 3. Unfinished draft
 */
export function selectHomePriorityTrip(params: {
  trips: ManagedTripSummaryDTO[];
  drafts: TripDraftRecord[];
}): ExistingTripSummary | null {
  const nonArchived = params.trips.filter((t) => !t.isArchived);

  const ongoing = nonArchived.find((t) => t.lifecycleStatus === "ongoing");
  if (ongoing) {
    const dayNum = ongoing.ongoingSummary?.currentDayNumber ?? 1;
    const dest =
      ongoing.ongoingSummary?.currentDestination || ongoing.destinations[0];
    return {
      id: ongoing.id,
      title: ongoing.title,
      destination: dest,
      dateRange: `Ongoing · Day ${dayNum} of ${ongoing.totalDurationDays}${
        dest ? ` in ${dest}` : ""
      }`,
      status: "ongoing",
      source: "itinerary",
      isSaved: ongoing.isSaved,
      currentDayNumber: dayNum,
    };
  }

  const upcomingCandidates = nonArchived
    .filter((t) => t.lifecycleStatus === "planned" && (t.isUpcoming || t.dateMode === "flexible"))
    .sort((a, b) => {
      if (a.startDate && b.startDate) return a.startDate.localeCompare(b.startDate);
      if (a.startDate) return -1;
      if (b.startDate) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const upcoming = upcomingCandidates[0];
  if (upcoming) {
    return {
      id: upcoming.id,
      title: upcoming.title,
      destination: upcoming.destinations[0],
      dateRange: formatTripDateLabel(upcoming),
      status: "upcoming",
      source: "itinerary",
      isSaved: upcoming.isSaved,
    };
  }

  const latestDraft = params.drafts[0] ?? null;
  if (latestDraft) {
    return toExistingTripSummary(latestDraft);
  }

  return null;
}

export function filterAndSortDrafts(
  drafts: TripDraftRecord[],
  search: string
): TripDraftRecord[] {
  const q = search.trim().toLowerCase();
  const list = q
    ? drafts.filter((d) => {
        const title = d.title || "";
        const origin = d.state.origin?.name || "";
        const dests = d.state.destinations.map((x) => `${x.name} ${x.stateOrRegion || ""} ${x.country || ""}`).join(" ");
        return `${title} ${origin} ${dests}`.toLowerCase().includes(q);
      })
    : drafts;
  return list.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
