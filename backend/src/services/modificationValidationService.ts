import crypto from "node:crypto";
import type { TravelContextProviders } from "../providers/travelContextProviders.js";
import { buildTravelContextBundle } from "../providers/travelContextProviders.js";
import type { StoredItineraryRecord } from "../repositories/plannerRepository.js";
import type {
  AssistantActivityPayload,
  AssistantIntentType,
  AssistantModificationOperation,
  GeneratedItinerary,
  ItineraryActivity,
  ItineraryDay,
  ItineraryRouteRecord,
  ItineraryUserState,
  ProposalActivityDiffItem,
  ProposalBudgetImpact,
  ProposalDurationImpact,
  ProposalRouteImpact,
  TripPlanningRequest,
} from "../types/shared.js";
import { calculateDeterministicBudget } from "./budgetEngine.js";
import { toMinorUnits } from "./financialEngine.js";
import type { GeoVerificationService } from "./geoVerificationService.js";
import type { RouteCalculationService } from "./routeCalculationService.js";

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const match = TIME_PATTERN.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function addDaysToIsoDate(isoDate: string, addDays: number): string {
  const base = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setUTCDate(base.getUTCDate() + addDays);
  return base.toISOString().slice(0, 10);
}

function activityCostToGroupMinor(
  act: ItineraryActivity,
  travellers: number,
  tripCurrency: string
): number | null {
  const amt = act.estimatedCost?.amount;
  if (amt === null || amt === undefined || !Number.isFinite(amt)) return null;
  if (act.estimatedCost?.currency && act.estimatedCost.currency !== tripCurrency) {
    return null;
  }
  const multiplier = act.estimatedCost?.scope === "per-person" ? travellers : 1;
  return toMinorUnits(amt * multiplier);
}

function toFullActivity(
  payload: AssistantActivityPayload,
  fallbackId: string,
  tripCurrency: string
): ItineraryActivity {
  return {
    id: payload.id || fallbackId,
    name: payload.name,
    description: payload.description,
    category: payload.category,
    location: payload.location,
    schedule: {
      period: payload.schedule.period,
      ...(payload.schedule.startTime ? { startTime: payload.schedule.startTime } : {}),
      ...(payload.schedule.endTime ? { endTime: payload.schedule.endTime } : {}),
    },
    estimatedDurationMinutes: payload.estimatedDurationMinutes,
    estimatedCost: payload.estimatedCost
      ? {
          amount: payload.estimatedCost.amount,
          currency: payload.estimatedCost.currency || tripCurrency,
          scope: payload.estimatedCost.scope,
          ...(payload.estimatedCost.note ? { note: payload.estimatedCost.note } : {}),
        }
      : {
          amount: null,
          currency: tripCurrency,
          scope: "unknown",
        },
    isMandatory: payload.isMandatory,
    verificationStatus: "unverified_ai_estimate",
  };
}

function formatScheduleLabel(act: ItineraryActivity): string {
  if (act.schedule?.startTime && act.schedule?.endTime) {
    return `${act.schedule.startTime}–${act.schedule.endTime}`;
  }
  return act.schedule?.period || "flexible";
}

export interface ValidatedModificationResult {
  valid: boolean;
  validationStatus: "valid" | "infeasible" | "needs_confirmation";
  candidateItinerary: GeneratedItinerary | null;
  candidateTripRequest: TripPlanningRequest | null;
  affectedDays: number[];
  addedActivities: ProposalActivityDiffItem[];
  removedActivities: ProposalActivityDiffItem[];
  modifiedActivities: ProposalActivityDiffItem[];
  budgetImpact: ProposalBudgetImpact;
  routeImpact: ProposalRouteImpact;
  durationImpact: ProposalDurationImpact;
  warnings: string[];
  limitations: string[];
  conflictsWithCompletedActivities: string[];
  requiresExplicitConfirmation: boolean;
}

export class ModificationValidationService {
  private readonly contextProviders: TravelContextProviders;
  private readonly geoVerificationService?: GeoVerificationService;
  private readonly routeCalculationService?: RouteCalculationService;
  private readonly maxTripDays: number;

  constructor(options: {
    contextProviders: TravelContextProviders;
    geoVerificationService?: GeoVerificationService;
    routeCalculationService?: RouteCalculationService;
    maxTripDays: number;
  }) {
    this.contextProviders = options.contextProviders;
    this.geoVerificationService = options.geoVerificationService;
    this.routeCalculationService = options.routeCalculationService;
    this.maxTripDays = options.maxTripDays;
  }

  /**
   * Deterministically applies allowlisted modification operations to a cloned itinerary,
   * verifies schedules/mandatory constraints/locations/route feasibility/budget arithmetic,
   * and returns the validation summary before user approval.
   */
  async validateAndSimulate(params: {
    userId: string;
    record: StoredItineraryRecord;
    userState: ItineraryUserState;
    previousRoute: ItineraryRouteRecord | null;
    intent: AssistantIntentType;
    operations: AssistantModificationOperation[];
    explicitConfirmInInstruction: boolean;
    warnings: string[];
    limitations: string[];
    alternativeSuggestions: string[];
  }): Promise<ValidatedModificationResult> {
    const {
      record,
      userState,
      previousRoute,
      operations,
      explicitConfirmInInstruction,
    } = params;

    const nextItinerary = deepClone(record.itinerary);
    const nextRequest = deepClone(record.tripRequest);
    const currency = nextRequest.budget.currency;
    const travellers = Math.max(1, nextRequest.travellers.totalTravellers);

    const affectedDaySet = new Set<number>();
    const addedActivities: ProposalActivityDiffItem[] = [];
    const removedActivities: ProposalActivityDiffItem[] = [];
    const modifiedActivities: ProposalActivityDiffItem[] = [];
    const conflictsWithCompletedActivities = new Set<string>();
    const structuralErrors: string[] = [];
    const warnings = [...params.warnings];
    const limitations = new Set<string>(params.limitations);
    const newLocationsToVerify = new Set<string>();

    let requiresExplicitConfirmation = false;
    let activityCostDeltaMinor = 0;
    let hasUnknownActivityCostDelta = false;

    const findActivityInDay = (
      day: ItineraryDay,
      op: AssistantModificationOperation
    ): number => {
      if (op.targetActivityId) {
        const idxById = day.activities.findIndex(
          (a) => a.id === op.targetActivityId
        );
        if (idxById >= 0) return idxById;
      }
      if (op.targetActivityName) {
        const needle = op.targetActivityName.trim().toLowerCase();
        const idxByName = day.activities.findIndex(
          (a) => a.name.trim().toLowerCase() === needle || a.name.trim().toLowerCase().includes(needle)
        );
        if (idxByName >= 0) return idxByName;
      }
      return -1;
    };

    for (const op of operations) {
      switch (op.op) {
        case "add_activity": {
          const targetDayNum = op.dayNumber ?? 1;
          const day = nextItinerary.days.find(
            (d) => d.dayNumber === targetDayNum
          );
          if (!day || !op.newActivity) {
            structuralErrors.push(
              `Cannot add activity: Day ${targetDayNum} or activity payload is invalid.`
            );
            break;
          }
          const created = toFullActivity(
            op.newActivity,
            `day-${day.dayNumber}-act-${crypto.randomUUID().slice(0, 6)}`,
            currency
          );
          day.activities.push(created);
          affectedDaySet.add(day.dayNumber);
          newLocationsToVerify.add(created.location);
          addedActivities.push({
            dayNumber: day.dayNumber,
            activityId: created.id,
            name: created.name,
            location: created.location,
            scheduleLabel: formatScheduleLabel(created),
            changeType: "added",
            reason: op.reason,
          });
          const addedMinor = activityCostToGroupMinor(created, travellers, currency);
          if (addedMinor !== null) activityCostDeltaMinor += addedMinor;
          else hasUnknownActivityCostDelta = true;
          break;
        }

        case "replace_activity": {
          const candidateDays = op.dayNumber
            ? nextItinerary.days.filter((d) => d.dayNumber === op.dayNumber)
            : nextItinerary.days;
          let replaced = false;
          for (const day of candidateDays) {
            const idx = findActivityInDay(day, op);
            if (idx >= 0 && op.newActivity) {
              const oldAct = day.activities[idx];
              if (userState.activityProgress[oldAct.id] === "completed") {
                conflictsWithCompletedActivities.add(
                  `${oldAct.name} (Day ${day.dayNumber})`
                );
                if (!explicitConfirmInInstruction) {
                  requiresExplicitConfirmation = true;
                }
              }
              const nextAct = toFullActivity(
                op.newActivity,
                oldAct.id,
                currency
              );
              // Keep stable activity ID only if identical concept, or mint clean replacement ID so old completion progress stays safe
              if (oldAct.name.toLowerCase() !== nextAct.name.toLowerCase()) {
                nextAct.id =
                  op.newActivity.id && op.newActivity.id !== oldAct.id
                    ? op.newActivity.id
                    : `${oldAct.id}-v${(record.itineraryVersion ?? 1) + 1}`;
              }
              day.activities[idx] = nextAct;
              affectedDaySet.add(day.dayNumber);
              newLocationsToVerify.add(nextAct.location);
              modifiedActivities.push({
                dayNumber: day.dayNumber,
                activityId: nextAct.id,
                name: nextAct.name,
                location: nextAct.location,
                scheduleLabel: formatScheduleLabel(nextAct),
                changeType: "modified",
                beforeSummary: `${oldAct.name} (${formatScheduleLabel(oldAct)})`,
                afterSummary: `${nextAct.name} (${formatScheduleLabel(nextAct)})`,
                reason: op.reason,
              });
              const oldMinor = activityCostToGroupMinor(oldAct, travellers, currency);
              const newMinor = activityCostToGroupMinor(nextAct, travellers, currency);
              if (oldMinor !== null && newMinor !== null) {
                activityCostDeltaMinor += newMinor - oldMinor;
              } else if (oldMinor !== null && newMinor === null) {
                hasUnknownActivityCostDelta = true;
              } else if (newMinor !== null) {
                activityCostDeltaMinor += newMinor;
              }
              replaced = true;
              break;
            }
          }
          if (!replaced) {
            structuralErrors.push(
              `Could not locate target activity${
                op.targetActivityName ? ` "${op.targetActivityName}"` : ""
              } to replace.`
            );
          }
          break;
        }

        case "remove_activity": {
          const candidateDays = op.dayNumber
            ? nextItinerary.days.filter((d) => d.dayNumber === op.dayNumber)
            : nextItinerary.days;
          let removed = false;
          for (const day of candidateDays) {
            const idx = findActivityInDay(day, op);
            if (idx >= 0) {
              if (day.activities.length <= 1) {
                structuralErrors.push(
                  `Cannot remove the only remaining activity on Day ${day.dayNumber}. Consider replacing it instead.`
                );
                removed = true;
                break;
              }
              const oldAct = day.activities[idx];
              if (userState.activityProgress[oldAct.id] === "completed") {
                conflictsWithCompletedActivities.add(
                  `${oldAct.name} (Day ${day.dayNumber})`
                );
                if (!explicitConfirmInInstruction) {
                  requiresExplicitConfirmation = true;
                }
              }
              if (oldAct.isMandatory) {
                warnings.push(
                  `Removing mandatory activity "${oldAct.name}" on Day ${day.dayNumber}.`
                );
              }
              day.activities.splice(idx, 1);
              affectedDaySet.add(day.dayNumber);
              removedActivities.push({
                dayNumber: day.dayNumber,
                activityId: oldAct.id,
                name: oldAct.name,
                location: oldAct.location,
                scheduleLabel: formatScheduleLabel(oldAct),
                changeType: "removed",
                reason: op.reason,
              });
              const oldMinor = activityCostToGroupMinor(oldAct, travellers, currency);
              if (oldMinor !== null) activityCostDeltaMinor -= oldMinor;
              removed = true;
              break;
            }
          }
          if (!removed) {
            structuralErrors.push(
              `Could not find activity${
                op.targetActivityName ? ` "${op.targetActivityName}"` : ""
              } to remove.`
            );
          }
          break;
        }

        case "adjust_activity_timing": {
          const candidateDays = op.dayNumber
            ? nextItinerary.days.filter((d) => d.dayNumber === op.dayNumber)
            : nextItinerary.days;
          let updatedTiming = false;
          for (const day of candidateDays) {
            const idx = findActivityInDay(day, op);
            if (idx >= 0 && op.timing) {
              const act = day.activities[idx];
              const prevLabel = formatScheduleLabel(act);
              act.schedule = {
                period: op.timing.period ?? act.schedule?.period ?? "morning",
                startTime: op.timing.startTime ?? act.schedule?.startTime,
                endTime: op.timing.endTime ?? act.schedule?.endTime,
              };
              affectedDaySet.add(day.dayNumber);
              modifiedActivities.push({
                dayNumber: day.dayNumber,
                activityId: act.id,
                name: act.name,
                location: act.location,
                scheduleLabel: formatScheduleLabel(act),
                changeType: "modified",
                beforeSummary: prevLabel,
                afterSummary: formatScheduleLabel(act),
                reason: op.reason,
              });
              updatedTiming = true;
              break;
            }
          }
          if (!updatedTiming) {
            structuralErrors.push("Could not find activity to reschedule.");
          }
          break;
        }

        case "modify_day": {
          const targetDayNum = op.dayNumber ?? 1;
          const day = nextItinerary.days.find(
            (d) => d.dayNumber === targetDayNum
          );
          if (!day || !op.dayUpdate) {
            structuralErrors.push(
              `Day ${targetDayNum} could not be updated because target day details are missing.`
            );
            break;
          }
          if (op.dayUpdate.title) day.title = op.dayUpdate.title;
          if (op.dayUpdate.theme) day.theme = op.dayUpdate.theme;
          if (op.dayUpdate.primaryDestination) {
            day.primaryDestination = op.dayUpdate.primaryDestination;
            newLocationsToVerify.add(op.dayUpdate.primaryDestination);
          }
          if (op.dayUpdate.overnightStay) {
            day.overnightStay = op.dayUpdate.overnightStay;
          }
          affectedDaySet.add(day.dayNumber);
          break;
        }

        case "add_destination": {
          if (!op.destinationName) {
            structuralErrors.push("Destination name is required to add a destination.");
            break;
          }
          const destName = op.destinationName.trim();
          if (
            !nextItinerary.destinationSequence.some(
              (d) => d.toLowerCase() === destName.toLowerCase()
            )
          ) {
            if (op.insertAfterDestination) {
              const afterIdx = nextItinerary.destinationSequence.findIndex(
                (d) =>
                  d.toLowerCase() === op.insertAfterDestination!.toLowerCase()
              );
              if (afterIdx >= 0) {
                nextItinerary.destinationSequence.splice(afterIdx + 1, 0, destName);
              } else {
                nextItinerary.destinationSequence.push(destName);
              }
            } else {
              nextItinerary.destinationSequence.push(destName);
            }
            nextRequest.destinations.push({
              id: `dest-${crypto.randomUUID().slice(0, 6)}`,
              name: destName,
              source: "manual",
              isMandatory: false,
            });
          }
          newLocationsToVerify.add(destName);

          if (op.newDayTemplate) {
            const newDayNum = nextItinerary.days.length + 1;
            const activities = op.newDayTemplate.activities.map((a, idx) =>
              toFullActivity(
                a,
                `day-${newDayNum}-act-${idx + 1}`,
                currency
              )
            );
            nextItinerary.days.push({
              dayNumber: newDayNum,
              title: op.newDayTemplate.title,
              theme: op.newDayTemplate.theme,
              primaryDestination: op.newDayTemplate.primaryDestination,
              activities,
              overnightStay: op.newDayTemplate.overnightStay,
              estimatedDailyExpenses: deepClone(
                nextItinerary.days[0]?.estimatedDailyExpenses ?? {
                  groupAmount: null,
                  perPersonAmount: null,
                  currency,
                  breakdownNote: "Estimated from trip budget.",
                }
              ),
            });
            affectedDaySet.add(newDayNum);
            activities.forEach((a) =>
              addedActivities.push({
                dayNumber: newDayNum,
                activityId: a.id,
                name: a.name,
                location: a.location,
                scheduleLabel: formatScheduleLabel(a),
                changeType: "added",
                reason: op.reason,
              })
            );
          }
          break;
        }

        case "remove_destination": {
          if (!op.destinationName) {
            structuralErrors.push("Destination name is required to remove a destination.");
            break;
          }
          const targetDest = op.destinationName.trim().toLowerCase();
          const isMandatory = nextRequest.destinations.some(
            (d) => d.isMandatory && d.name.toLowerCase() === targetDest
          );
          if (isMandatory && !explicitConfirmInInstruction) {
            requiresExplicitConfirmation = true;
            warnings.push(
              `"${op.destinationName}" is a mandatory destination in your original trip request. Explicit approval is required before removing it.`
            );
          }
          if (nextItinerary.destinationSequence.length <= 1) {
            structuralErrors.push(
              "Cannot remove the only destination in the itinerary."
            );
            break;
          }
          nextItinerary.destinationSequence =
            nextItinerary.destinationSequence.filter(
              (d) => d.toLowerCase() !== targetDest
            );
          nextRequest.destinations = nextRequest.destinations.filter(
            (d) => d.name.toLowerCase() !== targetDest
          );
          break;
        }

        case "extend_trip": {
          const addCount = Math.max(1, op.deltaDays ?? 1);
          const nextTotal = nextItinerary.days.length + addCount;
          if (nextTotal > this.maxTripDays) {
            structuralErrors.push(
              `Extending trip to ${nextTotal} days exceeds the configured maximum of ${this.maxTripDays} days.`
            );
            break;
          }
          for (let k = 0; k < addCount; k += 1) {
            const insertBeforeReturn =
              nextRequest.journeyType === "round-trip" &&
              nextItinerary.days.length >= 2;
            const insertIdx = insertBeforeReturn
              ? nextItinerary.days.length - 1
              : nextItinerary.days.length;
            const template = op.newDayTemplate;
            const refDest =
              template?.primaryDestination ||
              nextItinerary.destinationSequence[
                nextItinerary.destinationSequence.length - 1
              ] ||
              nextItinerary.days[Math.max(0, insertIdx - 1)]?.primaryDestination ||
              "Destination";

            const acts: ItineraryActivity[] = template
              ? template.activities.map((a, i) =>
                  toFullActivity(
                    a,
                    `day-ext-${nextItinerary.days.length + 1}-${i + 1}`,
                    currency
                  )
                )
              : [
                  {
                    id: `day-ext-${nextItinerary.days.length + 1}-1`,
                    name: `Relaxed Exploration in ${refDest}`,
                    description:
                      "Unscheduled exploration, scenic walks, and local dining pace.",
                    category: "Relaxation",
                    location: refDest,
                    schedule: {
                      period: "morning",
                      startTime: "09:30",
                      endTime: "12:30",
                    },
                    estimatedDurationMinutes: 180,
                    estimatedCost: {
                      amount: null,
                      currency,
                      scope: "unknown",
                    },
                    isMandatory: false,
                    verificationStatus: "curated_partial",
                  },
                ];
            const insertedDay: ItineraryDay = {
              dayNumber: insertIdx + 1,
              title: template?.title || `Extra Day in ${refDest}`,
              theme: template?.theme || "Relaxed Exploration",
              primaryDestination: refDest,
              activities: acts,
              overnightStay:
                template?.overnightStay ??
                nextItinerary.days[Math.max(0, insertIdx - 1)]?.overnightStay,
              estimatedDailyExpenses: deepClone(
                nextItinerary.days[0]?.estimatedDailyExpenses ?? {
                  groupAmount: null,
                  perPersonAmount: null,
                  currency,
                  breakdownNote: "Estimated from trip budget.",
                }
              ),
            };
            nextItinerary.days.splice(insertIdx, 0, insertedDay);
            acts.forEach((a) => {
              addedActivities.push({
                dayNumber: insertedDay.dayNumber,
                activityId: a.id,
                name: a.name,
                location: a.location,
                scheduleLabel: formatScheduleLabel(a),
                changeType: "added",
                reason: op.reason,
              });
            });
          }
          // Re-index sequential day numbers
          nextItinerary.days.forEach((d, idx) => {
            d.dayNumber = idx + 1;
            if (idx >= nextItinerary.days.length - addCount - 1) {
              affectedDaySet.add(d.dayNumber);
            }
          });
          nextItinerary.totalDurationDays = nextItinerary.days.length;
          nextRequest.dates.computedDays = nextItinerary.days.length;
          if (nextRequest.dates.dateMode === "fixed" && nextRequest.dates.endDate) {
            nextRequest.dates.endDate = addDaysToIsoDate(
              nextRequest.dates.endDate,
              addCount
            );
          } else {
            nextRequest.dates.flexibleDays = nextItinerary.days.length;
          }
          break;
        }

        case "shorten_trip": {
          const removeNums = op.removeDayNumbers?.length
            ? op.removeDayNumbers
            : [
                nextRequest.journeyType === "round-trip" &&
                nextItinerary.days.length > 2
                  ? nextItinerary.days.length - 1
                  : nextItinerary.days.length,
              ];
          const removeSet = new Set(removeNums);
          if (nextItinerary.days.length - removeSet.size < 1) {
            structuralErrors.push(
              "Cannot shorten trip below 1 day."
            );
            break;
          }
          const kept: ItineraryDay[] = [];
          for (const d of nextItinerary.days) {
            if (removeSet.has(d.dayNumber)) {
              for (const act of d.activities) {
                if (userState.activityProgress[act.id] === "completed") {
                  conflictsWithCompletedActivities.add(
                    `${act.name} (Day ${d.dayNumber})`
                  );
                  if (!explicitConfirmInInstruction) {
                    requiresExplicitConfirmation = true;
                  }
                }
                removedActivities.push({
                  dayNumber: d.dayNumber,
                  activityId: act.id,
                  name: act.name,
                  location: act.location,
                  scheduleLabel: formatScheduleLabel(act),
                  changeType: "removed",
                  reason: op.reason,
                });
              }
            } else {
              kept.push(d);
            }
          }
          kept.forEach((d, idx) => {
            d.dayNumber = idx + 1;
          });
          const removedCount = nextItinerary.days.length - kept.length;
          nextItinerary.days = kept;
          nextItinerary.totalDurationDays = kept.length;
          nextRequest.dates.computedDays = kept.length;
          if (nextRequest.dates.dateMode === "fixed" && nextRequest.dates.endDate) {
            nextRequest.dates.endDate = addDaysToIsoDate(
              nextRequest.dates.endDate,
              -removedCount
            );
          } else {
            nextRequest.dates.flexibleDays = kept.length;
          }
          kept.forEach((d) => affectedDaySet.add(d.dayNumber));
          break;
        }

        case "update_accommodation": {
          if (op.accommodationPreference) {
            nextRequest.budget.accommodationPreference =
              op.accommodationPreference;
            nextItinerary.overnightStayRecommendations =
              nextItinerary.overnightStayRecommendations.map((rec) => ({
                ...rec,
                tier: op.accommodationPreference!,
              }));
            nextItinerary.days.forEach((d) => {
              if (d.overnightStay) {
                d.overnightStay.style = op.accommodationPreference!;
                affectedDaySet.add(d.dayNumber);
              }
            });
          }
          break;
        }

        case "update_transportation": {
          if (op.transportMode) {
            nextRequest.transport.mode = op.transportMode;
            nextItinerary.transportationRequirements.primaryMode =
              op.transportMode;
          }
          if (op.localTransport) {
            nextRequest.transport.localTransport = op.localTransport;
            nextItinerary.transportationRequirements.localTransport =
              op.localTransport;
          }
          affectedDaySet.add(1);
          break;
        }

        case "optimize_route": {
          if (op.routeDestinationOrder && op.routeDestinationOrder.length > 0) {
            nextItinerary.destinationSequence = [...op.routeDestinationOrder];
            nextItinerary.days.forEach((d) => affectedDaySet.add(d.dayNumber));
          }
          break;
        }

        case "optimize_budget": {
          if (op.accommodationPreference) {
            nextRequest.budget.accommodationPreference =
              op.accommodationPreference;
            nextItinerary.overnightStayRecommendations =
              nextItinerary.overnightStayRecommendations.map((rec) => ({
                ...rec,
                tier: op.accommodationPreference!,
              }));
          }
          break;
        }
      }
    }

    // Check schedule validity & overlaps across all days
    for (const day of nextItinerary.days) {
      const windows: { start: number; end: number; name: string }[] = [];
      for (const act of day.activities) {
        if (act.schedule?.startTime && act.schedule?.endTime) {
          const s = parseMinutes(act.schedule.startTime);
          const e = parseMinutes(act.schedule.endTime);
          if (s === null || e === null || e <= s) {
            structuralErrors.push(
              `Day ${day.dayNumber} activity "${act.name}" has an invalid time window (${act.schedule.startTime}–${act.schedule.endTime}).`
            );
          } else {
            for (const prev of windows) {
              if (s < prev.end && e > prev.start) {
                structuralErrors.push(
                  `Schedule conflict on Day ${day.dayNumber}: "${prev.name}" overlaps with "${act.name}".`
                );
              }
            }
            windows.push({ start: s, end: e, name: act.name });
          }
        }
      }
    }

    // Verify mandatory destinations unless removed via explicit remove_destination
    const destText = [
      ...nextItinerary.destinationSequence,
      ...nextItinerary.days.map((d) => d.primaryDestination),
      ...nextItinerary.days.map((d) => d.title),
    ]
      .join(" ")
      .toLowerCase();
    for (const dest of nextRequest.destinations) {
      if (dest.isMandatory && !destText.includes(dest.name.toLowerCase())) {
        structuralErrors.push(
          `Mandatory destination "${dest.name}" is missing from the modified itinerary.`
        );
      }
    }

    // Verify round-trip return check
    if (nextRequest.journeyType === "round-trip" && nextItinerary.days.length > 0) {
      const lastDay = nextItinerary.days[nextItinerary.days.length - 1];
      const lastText = [
        lastDay.title,
        ...lastDay.activities.map((a) => `${a.name} ${a.location} ${a.description}`),
        ...nextItinerary.transportationRequirements.notes,
      ]
        .join(" ")
        .toLowerCase();
      const originTokens = nextRequest.origin.name
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const hasReturn =
        lastText.includes("return") ||
        lastText.includes("back to") ||
        originTokens.some((t) => lastText.includes(t));
      if (!hasReturn) {
        // Ensure round-trip return reminder is added to final day note or flag warning
        nextItinerary.transportationRequirements.notes = Array.from(
          new Set([
            ...nextItinerary.transportationRequirements.notes,
            `Includes return journey to ${nextRequest.origin.name}.`,
          ])
        );
      }
    }

    // Verify new locations if GeoVerificationService is present
    if (this.geoVerificationService && newLocationsToVerify.size > 0) {
      for (const loc of newLocationsToVerify) {
        try {
          const verified = await this.geoVerificationService.verifyLocation({
            userId: params.userId,
            name: loc,
            category: "attraction",
          });
          if (verified.verificationStatus !== "verified") {
            limitations.add(
              `"${loc}" coordinates/details could not be fully verified via external geocoding provider.`
            );
          }
        } catch {
          limitations.add(`Location verification skipped for "${loc}" (provider unavailable).`);
        }
      }
    }

    // Route recalculation preview (non-mutating!)
    let nextRoute: ItineraryRouteRecord | null = null;
    if (this.routeCalculationService && structuralErrors.length === 0) {
      try {
        nextRoute = await this.routeCalculationService.computeOrGetItineraryRoute({
          userId: params.userId,
          itineraryId: record.id,
          itineraryVersion: (record.itineraryVersion ?? 1) + 1,
          tripRequest: nextRequest,
          itinerary: nextItinerary,
          previewOnly: true,
        });
        if (!nextRoute.feasibility.feasible) {
          const prevCriticalSet = new Set(
            (previousRoute?.feasibility.issues ?? [])
              .filter((i) => i.severity === "critical")
              .map((i) => `${i.code}:${i.dayNumber ?? ""}`)
          );
          for (const issue of nextRoute.feasibility.issues) {
            const sig = `${issue.code}:${issue.dayNumber ?? ""}`;
            if (issue.severity === "critical" && !prevCriticalSet.has(sig)) {
              structuralErrors.push(issue.message);
            } else {
              warnings.push(issue.message);
            }
          }
        }
      } catch {
        limitations.add("Live route distance recalculation was unavailable.");
      }
    }

    // Deterministic budget recalculation
    const prevBudget = record.itinerary.budgetBreakdown;
    const prevKnownMinor =
      prevBudget.estimatedTotalGroupCost !== null
        ? toMinorUnits(prevBudget.estimatedTotalGroupCost)
        : null;

    const contextBundle = await buildTravelContextBundle(
      nextRequest,
      this.contextProviders
    );
    const recalculatedBudget = calculateDeterministicBudget(
      nextRequest,
      contextBundle,
      {
        roadDistanceKm:
          nextRoute?.totalDistanceMeters !== null &&
          nextRoute?.totalDistanceMeters !== undefined
            ? nextRoute.totalDistanceMeters / 1000
            : previousRoute?.totalDistanceMeters !== null &&
                previousRoute?.totalDistanceMeters !== undefined
              ? previousRoute.totalDistanceMeters / 1000
              : null,
      }
    );

    // Apply concrete activity cost delta deterministically if trip costs are known
    const baseRevisedMinor =
      recalculatedBudget.estimatedTotalGroupCost !== null
        ? toMinorUnits(recalculatedBudget.estimatedTotalGroupCost)
        : null;

    const revisedEstimatedGroupMinor =
      baseRevisedMinor !== null
        ? Math.max(0, baseRevisedMinor + activityCostDeltaMinor)
        : prevKnownMinor !== null && !hasUnknownActivityCostDelta && activityCostDeltaMinor !== 0 && operations.every((o) => ["add_activity", "replace_activity", "remove_activity", "adjust_activity_timing"].includes(o.op))
          ? Math.max(0, prevKnownMinor + activityCostDeltaMinor)
          : null;

    nextItinerary.budgetBreakdown = {
      ...recalculatedBudget,
      ...(revisedEstimatedGroupMinor !== null
        ? {
            estimatedTotalGroupCost: Math.round(revisedEstimatedGroupMinor / 100),
            estimatedTotalPerPersonCost: Math.round(
              revisedEstimatedGroupMinor / 100 / travellers
            ),
          }
        : {}),
    };

    // Update daily expense summary deterministically
    const avgGroupPerDay =
      nextItinerary.budgetBreakdown.estimatedTotalGroupCost !== null
        ? Math.round(
            nextItinerary.budgetBreakdown.estimatedTotalGroupCost /
              Math.max(1, nextItinerary.days.length)
          )
        : null;
    const avgPerPersonPerDay =
      nextItinerary.budgetBreakdown.estimatedTotalPerPersonCost !== null
        ? Math.round(
            nextItinerary.budgetBreakdown.estimatedTotalPerPersonCost /
              Math.max(1, nextItinerary.days.length)
          )
        : null;
    nextItinerary.days.forEach((d) => {
      d.estimatedDailyExpenses = {
        ...d.estimatedDailyExpenses,
        groupAmount: avgGroupPerDay,
        perPersonAmount: avgPerPersonPerDay,
        currency,
      };
    });
    nextItinerary.estimatedDailyExpensesSummary = {
      ...nextItinerary.estimatedDailyExpensesSummary,
      averageGroupPerDay: avgGroupPerDay,
      averagePerPersonPerDay: avgPerPersonPerDay,
    };

    const budgetDeltaMinor =
      prevKnownMinor !== null && revisedEstimatedGroupMinor !== null
        ? revisedEstimatedGroupMinor - prevKnownMinor
        : activityCostDeltaMinor !== 0 && !hasUnknownActivityCostDelta
          ? activityCostDeltaMinor
          : null;

    const budgetImpact: ProposalBudgetImpact = {
      previousEstimatedGroupMinor: prevKnownMinor,
      revisedEstimatedGroupMinor,
      currency,
      deltaMinor: budgetDeltaMinor,
      note:
        revisedEstimatedGroupMinor === null
          ? "Estimated total includes unverified cost categories; known historical expenses remain unchanged."
          : budgetDeltaMinor !== null && budgetDeltaMinor < 0
            ? `Estimated trip cost reduces by ${currency} ${Math.abs(
                Math.round(budgetDeltaMinor / 100)
              )}.`
            : budgetDeltaMinor !== null && budgetDeltaMinor > 0
              ? `Estimated trip cost increases by ${currency} ${Math.round(
                  budgetDeltaMinor / 100
                )}.`
              : "Estimated trip cost remains aligned; actual expenses remain untouched.",
    };

    const prevDist = previousRoute?.totalDistanceMeters ?? null;
    const nextDist = nextRoute?.totalDistanceMeters ?? null;
    const prevDur = previousRoute?.totalDrivingSeconds ?? null;
    const nextDur = nextRoute?.totalDrivingSeconds ?? null;
    const routeImpact: ProposalRouteImpact = {
      previousDistanceMeters: prevDist,
      revisedDistanceMeters: nextDist,
      previousDurationSeconds: prevDur,
      revisedDurationSeconds: nextDur,
      summary:
        prevDist !== null && nextDist !== null
          ? `Route distance changes from ${(prevDist / 1000).toFixed(1)} km to ${(
              nextDist / 1000
            ).toFixed(1)} km.`
          : "Route segment distances remain partially unavailable without live routing coverage.",
    };

    const durationImpact: ProposalDurationImpact = {
      previousDays: record.itinerary.days.length,
      revisedDays: nextItinerary.days.length,
    };

    if (structuralErrors.length > 0) {
      warnings.push(...structuralErrors);
      if (params.alternativeSuggestions.length > 0) {
        warnings.push(`Suggested alternative: ${params.alternativeSuggestions[0]}`);
      }
      return {
        valid: false,
        validationStatus: "infeasible",
        candidateItinerary: null,
        candidateTripRequest: null,
        affectedDays: Array.from(affectedDaySet).sort((a, b) => a - b),
        addedActivities,
        removedActivities,
        modifiedActivities,
        budgetImpact,
        routeImpact,
        durationImpact,
        warnings,
        limitations: Array.from(limitations),
        conflictsWithCompletedActivities: Array.from(conflictsWithCompletedActivities),
        requiresExplicitConfirmation,
      };
    }

    return {
      valid: true,
      validationStatus: requiresExplicitConfirmation
        ? "needs_confirmation"
        : "valid",
      candidateItinerary: nextItinerary,
      candidateTripRequest: nextRequest,
      affectedDays: Array.from(affectedDaySet).sort((a, b) => a - b),
      addedActivities,
      removedActivities,
      modifiedActivities,
      budgetImpact,
      routeImpact,
      durationImpact,
      warnings,
      limitations: Array.from(limitations),
      conflictsWithCompletedActivities: Array.from(conflictsWithCompletedActivities),
      requiresExplicitConfirmation,
    };
  }
}
