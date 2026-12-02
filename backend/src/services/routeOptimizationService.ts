import crypto from "node:crypto";
import { HttpError } from "../middleware/errorHandler.js";
import type { GeoProvider } from "../providers/geo/geoProvider.js";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type {
  GeneratedItinerary,
  LocationStop,
  OptimizationStopRef,
  RouteOptimizationProposal,
  TripPlanningRequest,
} from "../types/shared.js";
import { getUtcDateKey } from "./usageLimitService.js";

function pathCost(order: number[], matrix: (number | null)[][]): number | null {
  let sum = 0;
  for (let i = 0; i < order.length - 1; i += 1) {
    const cell = matrix[order[i]]?.[order[i + 1]];
    if (cell === null || cell === undefined) return null;
    sum += cell;
  }
  return sum;
}

/**
 * Exact search for <= 8 movable intermediate stops, keeping startIndex and endIndex fixed.
 */
function solveExactOrder(
  movableIndices: number[],
  startIndex: number,
  endIndex: number | null,
  costMatrix: (number | null)[][]
): number[] {
  let bestOrder = [startIndex, ...movableIndices, ...(endIndex !== null ? [endIndex] : [])];
  let bestCost = pathCost(bestOrder, costMatrix);

  function permute(current: number[], remaining: number[]) {
    if (remaining.length === 0) {
      const candidate = [
        startIndex,
        ...current,
        ...(endIndex !== null ? [endIndex] : []),
      ];
      const cost = pathCost(candidate, costMatrix);
      if (cost !== null && (bestCost === null || cost < bestCost)) {
        bestCost = cost;
        bestOrder = candidate;
      }
      return;
    }

    // Simple lower bound prune when partial path already exceeds bestCost
    const partial = [startIndex, ...current];
    const partialCost = pathCost(partial, costMatrix);
    if (bestCost !== null && partialCost !== null && partialCost >= bestCost) {
      return;
    }

    for (let i = 0; i < remaining.length; i += 1) {
      const next = remaining[i];
      const rest = [...remaining.slice(0, i), ...remaining.slice(i + 1)];
      permute([...current, next], rest);
    }
  }

  permute([], movableIndices);
  return bestOrder;
}

/**
 * Nearest-neighbor greedy initialization followed by 2-opt swaps for larger routes (> 8 movable stops).
 */
function solveNearestNeighborWith2Opt(
  movableIndices: number[],
  startIndex: number,
  endIndex: number | null,
  costMatrix: (number | null)[][]
): number[] {
  const unvisited = new Set(movableIndices);
  const middle: number[] = [];
  let current = startIndex;

  while (unvisited.size > 0) {
    let bestNext: number | null = null;
    let bestWeight = Infinity;
    for (const cand of unvisited) {
      const w = costMatrix[current]?.[cand];
      if (w !== null && w !== undefined && w < bestWeight) {
        bestWeight = w;
        bestNext = cand;
      }
    }
    if (bestNext === null) {
      bestNext = unvisited.values().next().value!;
    }
    middle.push(bestNext);
    unvisited.delete(bestNext);
    current = bestNext;
  }

  let route = [startIndex, ...middle, ...(endIndex !== null ? [endIndex] : [])];
  let improved = true;
  let iterations = 0;

  while (improved && iterations < 50) {
    improved = false;
    iterations += 1;
    const endBound = endIndex !== null ? route.length - 1 : route.length;
    for (let i = 1; i < endBound - 1; i += 1) {
      for (let j = i + 1; j < endBound; j += 1) {
        const nextRoute = [
          ...route.slice(0, i),
          ...route.slice(i, j + 1).reverse(),
          ...route.slice(j + 1),
        ];
        const prevCost = pathCost(route, costMatrix);
        const nextCost = pathCost(nextRoute, costMatrix);
        if (nextCost !== null && prevCost !== null && nextCost < prevCost) {
          route = nextRoute;
          improved = true;
        }
      }
    }
  }

  return route;
}

export class RouteOptimizationService {
  private readonly provider: GeoProvider;
  private readonly repository: PlannerRepository;

  constructor(options: {
    provider: GeoProvider;
    repository: PlannerRepository;
  }) {
    this.provider = options.provider;
    this.repository = options.repository;
  }

  async createProposal(params: {
    userId: string;
    itineraryId: string;
    itineraryVersion: number;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    stops: OptimizationStopRef[];
  }): Promise<RouteOptimizationProposal> {
    const constraintsRespected: string[] = [
      "Fixed starting origin preserved",
    ];
    if (params.tripRequest.journeyType === "round-trip") {
      constraintsRespected.push("Round-trip return to origin preserved");
    }

    // Stops marked fixedOrder (or fixed mandatory origin/return anchors) are never reordered
    const fixedIndices = new Set<number>([0]);
    if (params.stops.length > 1 && params.tripRequest.journeyType === "one-way") {
      const last = params.stops[params.stops.length - 1];
      if (last.isFixedOrder) {
        fixedIndices.add(params.stops.length - 1);
      }
    }

    params.stops.forEach((s, idx) => {
      if (s.isFixedOrder) fixedIndices.add(idx);
    });

    if (fixedIndices.size > 1) {
      constraintsRespected.push("User-locked & fixed-order stops preserved");
    }

    const movableIndices = params.stops
      .map((_, i) => i)
      .filter((i) => !fixedIndices.has(i));

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    if (movableIndices.length < 2) {
      const prop: RouteOptimizationProposal = {
        proposalId: `opt-${crypto.randomUUID().slice(0, 12)}`,
        userId: params.userId,
        itineraryId: params.itineraryId,
        baseItineraryVersion: params.itineraryVersion,
        status: "pending",
        algorithmUsed: "no_eligible_reordering",
        matrixVerified: false,
        originalStops: params.stops,
        proposedStops: params.stops,
        estimatedDistanceDeltaMeters: 0,
        estimatedDurationDeltaSeconds: 0,
        affectedDays: [],
        constraintsRespected,
        note: "Fewer than two movable intermediate stops are available for reordering.",
        createdAt: now.toISOString(),
        expiresAt,
      };
      await this.repository.saveOptimizationProposal(prop);
      return prop;
    }

    const mode =
      params.tripRequest.transport.mode === "bike" ? "bike" : "car";

    const started = Date.now();
    const matrix = await this.provider.calculateDistanceMatrix({
      locations: params.stops.map((s) => ({
        internalId: s.internalId,
        externalPlaceId: null,
        displayName: s.name,
        latitude: s.latitude,
        longitude: s.longitude,
        category: "destination",
        dataSource: this.provider.policy.providerName,
        verificationStatus: s.latitude !== null ? "verified" : "unresolved",
        lastVerifiedAt: null,
      })),
      mode,
    });

    await this.repository.recordProviderUsage({
      userId: params.userId,
      dateKey: getUtcDateKey(),
      provider: this.provider.policy.providerName,
      operation: "matrix",
      creditsUsed: matrix.creditsUsed,
      cacheHit: false,
      latencyMs: Date.now() - started,
      status: "success",
    });

    if (!matrix.verified) {
      const prop: RouteOptimizationProposal = {
        proposalId: `opt-${crypto.randomUUID().slice(0, 12)}`,
        userId: params.userId,
        itineraryId: params.itineraryId,
        baseItineraryVersion: params.itineraryVersion,
        status: "pending",
        algorithmUsed: "no_eligible_reordering",
        matrixVerified: false,
        originalStops: params.stops,
        proposedStops: params.stops,
        estimatedDistanceDeltaMeters: null,
        estimatedDurationDeltaSeconds: null,
        affectedDays: [],
        constraintsRespected,
        note: "Provider distance/travel-time matrix is unavailable; automatic road-distance optimization requires an active routing provider.",
        createdAt: now.toISOString(),
        expiresAt,
      };
      await this.repository.saveOptimizationProposal(prop);
      return prop;
    }

    // Optimize only contiguous/free stops cleanly while keeping start=0 and return/end anchor
    const endAnchor =
      params.tripRequest.journeyType === "round-trip" ? 0 : null;
    const algorithmUsed =
      movableIndices.length <= 8
        ? ("exact_branch_and_bound" as const)
        : ("nearest_neighbor_2opt" as const);

    const bestSequence =
      algorithmUsed === "exact_branch_and_bound"
        ? solveExactOrder(movableIndices, 0, endAnchor, matrix.distanceMeters)
        : solveNearestNeighborWith2Opt(
            movableIndices,
            0,
            endAnchor,
            matrix.distanceMeters
          );

    const originalSeq = [
      ...params.stops.map((_, i) => i),
      ...(endAnchor !== null ? [0] : []),
    ];

    const origDist = pathCost(originalSeq, matrix.distanceMeters);
    const propDist = pathCost(bestSequence, matrix.distanceMeters);
    const origDur = pathCost(originalSeq, matrix.durationSeconds);
    const propDur = pathCost(bestSequence, matrix.durationSeconds);

    const proposedIntermediate =
      endAnchor !== null ? bestSequence.slice(0, -1) : bestSequence;
    const proposedStops = proposedIntermediate.map((i) => params.stops[i]);

    const affectedDays: number[] = [];
    proposedStops.forEach((s, idx) => {
      if (s.internalId !== params.stops[idx]?.internalId && s.dayNumber) {
        affectedDays.push(s.dayNumber);
      }
    });

    const prop: RouteOptimizationProposal = {
      proposalId: `opt-${crypto.randomUUID().slice(0, 12)}`,
      userId: params.userId,
      itineraryId: params.itineraryId,
      baseItineraryVersion: params.itineraryVersion,
      status: "pending",
      algorithmUsed,
      matrixVerified: true,
      originalStops: params.stops,
      proposedStops,
      estimatedDistanceDeltaMeters:
        origDist !== null && propDist !== null ? propDist - origDist : null,
      estimatedDurationDeltaSeconds:
        origDur !== null && propDur !== null ? propDur - origDur : null,
      affectedDays,
      constraintsRespected,
      note:
        affectedDays.length > 0
          ? "Review proposed stop order and approve before applying changes."
          : "Current stop order is already optimal under active constraints.",
      createdAt: now.toISOString(),
      expiresAt,
    };

    await this.repository.saveOptimizationProposal(prop);
    return prop;
  }

  /**
   * Validates manual destination reordering against fixed/mandatory constraints.
   */
  validateManualReorder(
    originalStops: LocationStop[],
    proposedStopNames: string[],
    journeyType: TripPlanningRequest["journeyType"]
  ): { valid: boolean; reason?: string } {
    if (originalStops.length !== proposedStopNames.length) {
      return {
        valid: false,
        reason: "Reordered stops count must match existing destinations.",
      };
    }

    const origNames = originalStops.map((s) => s.name.trim().toLowerCase());
    const nextNames = proposedStopNames.map((n) => n.trim().toLowerCase());

    if (new Set(origNames).size !== origNames.length) {
      return { valid: false, reason: "Duplicate destinations detected." };
    }
    if (
      origNames.slice().sort().join("|") !==
      nextNames.slice().sort().join("|")
    ) {
      return {
        valid: false,
        reason: "Manual route reordering can only reorder existing stops without adding or removing destinations.",
      };
    }

    if (journeyType === "one-way" && originalStops.length > 0) {
      const lastIdx = originalStops.length - 1;
      if (
        originalStops[lastIdx].isMandatory &&
        origNames[lastIdx] !== nextNames[lastIdx]
      ) {
        return {
          valid: false,
          reason: `Mandatory final destination "${originalStops[lastIdx].name}" cannot be moved from the end of a one-way journey.`,
        };
      }
    }

    return { valid: true };
  }

  async applyProposalOrManualOrder(params: {
    userId: string;
    itineraryId: string;
    currentVersion: number;
    tripRequest: TripPlanningRequest;
    itinerary: GeneratedItinerary;
    proposalId?: string;
    orderedDestinations?: string[];
  }): Promise<{
    nextItinerary: GeneratedItinerary;
    nextTripRequest: TripPlanningRequest;
  }> {
    let targetOrder: string[] | undefined = params.orderedDestinations;

    if (params.proposalId) {
      const proposal = await this.repository.getOptimizationProposal(
        params.proposalId
      );
      if (!proposal || proposal.itineraryId !== params.itineraryId) {
        throw new HttpError(
          404,
          "PROPOSAL_NOT_FOUND",
          "Optimization proposal not found or expired."
        );
      }
      if (proposal.userId !== params.userId) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "You do not have permission to apply this proposal."
        );
      }
      if (proposal.status !== "pending") {
        throw new HttpError(
          409,
          "PROPOSAL_NOT_PENDING",
          `Proposal cannot be applied (status: ${proposal.status}).`
        );
      }
      if (proposal.baseItineraryVersion !== params.currentVersion) {
        await this.repository.markProposalStatus(params.proposalId, "stale");
        throw new HttpError(
          409,
          "STALE_PROPOSAL",
          "This itinerary changed since the optimization proposal was created. Please generate a fresh optimization preview."
        );
      }

      // Skip index 0 if origin was included as anchor
      const stopsOnly = proposal.proposedStops.slice(1);
      targetOrder = stopsOnly.map((s) => s.name);
      await this.repository.markProposalStatus(params.proposalId, "applied");
    }

    if (!targetOrder || targetOrder.length === 0) {
      throw new HttpError(
        400,
        "MISSING_STOP_ORDER",
        "Either proposalId or orderedDestinations must be supplied."
      );
    }

    const validation = this.validateManualReorder(
      params.tripRequest.destinations,
      targetOrder,
      params.tripRequest.journeyType
    );
    if (!validation.valid) {
      throw new HttpError(
        400,
        "INVALID_REORDER",
        validation.reason || "Invalid stop order."
      );
    }

    // Reorder destination list while preserving LocationStop metadata
    const reorderedTripStops = targetOrder.map((name) => {
      const found = params.tripRequest.destinations.find(
        (d) => d.name.trim().toLowerCase() === name.trim().toLowerCase()
      );
      return found!;
    });

    // Reorder itinerary days matching destination sequence while keeping activities intact and renumbering days 1..N
    const remainingDays = [...params.itinerary.days];
    const reorderedDays: typeof params.itinerary.days = [];

    for (const destName of targetOrder) {
      const lower = destName.toLowerCase();
      for (let i = 0; i < remainingDays.length; ) {
        const day = remainingDays[i];
        if (
          day.primaryDestination.toLowerCase().includes(lower) ||
          lower.includes(day.primaryDestination.toLowerCase())
        ) {
          reorderedDays.push(day);
          remainingDays.splice(i, 1);
        } else {
          i += 1;
        }
      }
    }
    reorderedDays.push(...remainingDays);

    const normalizedDays = reorderedDays.map((day, idx) => ({
      ...day,
      dayNumber: idx + 1,
    }));

    return {
      nextTripRequest: {
        ...params.tripRequest,
        destinations: reorderedTripStops,
      },
      nextItinerary: {
        ...params.itinerary,
        destinationSequence: targetOrder,
        days: normalizedDays,
      },
    };
  }
}
