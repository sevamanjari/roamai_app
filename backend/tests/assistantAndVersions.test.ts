import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { AIProvider } from "../src/ai/aiProvider.js";
import { createApp } from "../src/app.js";
import { loadEnvConfig } from "../src/config/env.js";
import { InMemoryPlannerRepository } from "../src/repositories/plannerRepository.js";
import type {
  AssistantChatSnapshotDTO,
  AssistantIntentType,
  GeneratedItinerary,
  ItineraryModificationProposalDTO,
  ItineraryUserState,
  ItineraryVersionDTO,
  TripFinanceSnapshotDTO,
  TripPlanningRequest,
} from "../src/types/shared.js";

interface StoredItineraryTestDTO {
  id: string;
  userId: string;
  itineraryVersion: number;
  tripRequest: TripPlanningRequest;
  itinerary: GeneratedItinerary;
  userState: ItineraryUserState;
}
import {
  invokeExpressApp,
  makeSampleRequest,
  makeValidRawItinerary,
} from "./fixtures.js";

async function setupAssistantFixture(options?: {
  dailyAssistantLimit?: number;
  maxTripDays?: number;
  handler?: (params: {
    callCount: number;
    prompt: string;
    systemInstruction: string;
  }) => Promise<unknown> | unknown;
}) {
  const repository = new InMemoryPlannerRepository();
  const env = loadEnvConfig({
    NODE_ENV: "test",
    AUTH_TOKEN_SECRET: "test-secret",
    GEMINI_MODEL: "gemini-2.5-flash",
    AI_DAILY_ASSISTANT_LIMIT: String(options?.dailyAssistantLimit ?? 40),
    AI_MAX_TRIP_DAYS: String(options?.maxTripDays ?? 7),
  });

  const sampleReq = makeSampleRequest();
  const rawItinerary = makeValidRawItinerary(sampleReq);
  let callCount = 0;

  const mockAI: AIProvider = {
    modelName: "gemini-2.5-flash",
    async generateStructured<T>(params: {
      prompt: string;
      systemInstruction: string;
    }) {
      callCount += 1;
      const untrustedMatch =
        /<untrusted_user_input>\s*([\s\S]*?)\s*<\/untrusted_user_input>/i.exec(
          params.prompt
        );
      const currentInputLower = (
        untrustedMatch ? untrustedMatch[1] : params.prompt
      ).toLowerCase();

      if (params.prompt.includes("Generate a practical, structured")) {
        return {
          data: rawItinerary as T,
          usage: {
            inputTokens: 120,
            outputTokens: 280,
            latencyMs: 25,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (options?.handler) {
        const custom = await options.handler({
          callCount,
          prompt: params.prompt,
          systemInstruction: params.systemInstruction,
        });
        return {
          data: custom as T,
          usage: {
            inputTokens: 90,
            outputTokens: 140,
            latencyMs: 18,
            model: "gemini-2.5-flash",
          },
        };
      }

      // Default smart dispatcher on prompt signature
      if (params.systemInstruction.includes("Intent Classifier")) {
        let intent: AssistantIntentType = "general_question";
        let needsClarification = false;
        const lower = currentInputLower;

        if (lower.includes("unclear request")) {
          intent = "clarification_required";
          needsClarification = true;
        } else if (lower.includes("replace") && lower.includes("morning trail")) {
          intent = "activity_modification";
        } else if (lower.includes("overlap conflict")) {
          intent = "activity_modification";
        } else if (lower.includes("relaxing") || lower.includes("day 2")) {
          intent = "day_modification";
        } else if (lower.includes("add destination kasol")) {
          intent = "destination_modification";
        } else if (lower.includes("extend trip")) {
          intent = "trip_extension";
        } else if (lower.includes("shorten trip")) {
          intent = "trip_shortening";
        } else if (lower.includes("reduce my trip expenses") || lower.includes("cheaper")) {
          intent = "budget_optimization";
        } else if (lower.includes("switch to train")) {
          intent = "transportation_modification";
        }

        return {
          data: {
            intent,
            confidence: 0.92,
            needsClarification,
            clarificationQuestions: needsClarification
              ? ["Which day or activity would you like to change?"]
              : [],
            affectedDays: lower.includes("day 2") ? [2] : [1],
            targetActivityId: null,
            explicitConfirmationForCompleted: lower.includes("confirm replace"),
          } as T,
          usage: {
            inputTokens: 50,
            outputTokens: 35,
            latencyMs: 12,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (params.systemInstruction.includes("Travel Question Assistant")) {
        return {
          data: {
            answer:
              "For Manali in December, pack thermal base layers, a windproof jacket, and comfortable trekking shoes.",
            verifiedFactsUsed: ["Manali curated winter advisory: December snow wear"],
            generalSuggestionsNote:
              "Layering recommendations are general travel guidance; check local weather closer to departure.",
            limitations: ["Live weather forecast is not checked."],
            followUpSuggestions: ["Make Day 2 more relaxing", "Reduce my trip expenses"],
          } as T,
          usage: {
            inputTokens: 80,
            outputTokens: 110,
            latencyMs: 15,
            model: "gemini-2.5-flash",
          },
        };
      }

      // Partial Modification responses
      const lower = currentInputLower;
      if (lower.includes("overlap conflict")) {
        return {
          data: {
            summary: "Add overlapping afternoon event on Day 1",
            assistantReply: "Adding event on Day 1.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "add_activity",
                dayNumber: 1,
                newActivity: {
                  name: "Overlapping Museum",
                  description: "Overlaps lunch schedule intentionally for test.",
                  category: "Culture",
                  location: "Manali",
                  schedule: {
                    period: "afternoon",
                    startTime: "13:30",
                    endTime: "15:00",
                  },
                  estimatedDurationMinutes: 90,
                  estimatedCost: { amount: 200, currency: "INR", scope: "per-person" },
                  isMandatory: false,
                },
                reason: "User test",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: ["Schedule Museum at 15:00–16:30 instead"],
          } as T,
          usage: {
            inputTokens: 100,
            outputTokens: 130,
            latencyMs: 20,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("replace") && lower.includes("morning trail")) {
        return {
          data: {
            summary: "Replace Day 1 Morning Trail with Hidimba Forest Walk",
            assistantReply:
              "I replaced Day 1's Morning Trail with a gentle Hidimba Cedar Forest Walk.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "replace_activity",
                dayNumber: 1,
                targetActivityId: "act-1-1",
                targetActivityName: "Manali Morning Trail",
                newActivity: {
                  name: "Hidimba Cedar Forest Walk",
                  description: "Relaxed morning forest stroll near Hidimba Temple.",
                  category: "Nature",
                  location: "Hidimba Devi Temple, Manali",
                  schedule: {
                    period: "morning",
                    startTime: "09:30",
                    endTime: "11:30",
                  },
                  estimatedDurationMinutes: 120,
                  estimatedCost: { amount: 150, currency: "INR", scope: "per-person" },
                  isMandatory: false,
                },
                reason: "Lighter paced nature activity with lower fee",
              },
            ],
            warnings: [],
            limitations: ["Entry fees are indicative estimates."],
            alternativeSuggestions: ["Reduce my trip expenses"],
          } as T,
          usage: {
            inputTokens: 110,
            outputTokens: 150,
            latencyMs: 20,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("add destination kasol")) {
        return {
          data: {
            summary: "Add Kasol as an intermediate destination stop",
            assistantReply: "Added Kasol after Manali along your route.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "add_destination",
                destinationName: "Kasol",
                insertAfterDestination: "Manali",
                reason: "Riverside stop en route",
              },
            ],
            warnings: [],
            limitations: ["Verify Parvati Valley road traffic before driving."],
            alternativeSuggestions: [],
          } as T,
          usage: {
            inputTokens: 90,
            outputTokens: 120,
            latencyMs: 19,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("extend trip by 10 days")) {
        return {
          data: {
            summary: "Extend trip by 10 days",
            assistantReply: "Extending trip by 10 days.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "extend_trip",
                deltaDays: 10,
                reason: "Longer stay",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: ["Extend trip by 2 days instead"],
          } as T,
          usage: {
            inputTokens: 85,
            outputTokens: 95,
            latencyMs: 16,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("extend trip")) {
        return {
          data: {
            summary: "Extend trip by 1 extra day in Manali",
            assistantReply: "Added 1 relaxing buffer day before your return drive.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "extend_trip",
                deltaDays: 1,
                newDayTemplate: {
                  title: "Solang Valley Leisure Day",
                  theme: "Relaxed Alpine Views",
                  primaryDestination: "Manali",
                  activities: [
                    {
                      name: "Solang Valley Morning Visit",
                      description: "Scenic alpine valley excursion.",
                      category: "Nature",
                      location: "Solang Valley, Manali",
                      schedule: {
                        period: "morning",
                        startTime: "09:30",
                        endTime: "12:30",
                      },
                      estimatedDurationMinutes: 180,
                      estimatedCost: { amount: 400, currency: "INR", scope: "per-person" },
                      isMandatory: false,
                    },
                  ],
                },
                reason: "Add leisure day before return drive",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: [],
          } as T,
          usage: {
            inputTokens: 95,
            outputTokens: 145,
            latencyMs: 21,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("shorten trip")) {
        return {
          data: {
            summary: "Shorten trip by removing intermediate Day 2",
            assistantReply: "Shortened the itinerary by removing Day 2.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "shorten_trip",
                removeDayNumbers: [2],
                reason: "Compact weekend schedule",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: [],
          } as T,
          usage: {
            inputTokens: 95,
            outputTokens: 120,
            latencyMs: 18,
            model: "gemini-2.5-flash",
          },
        };
      }

      if (lower.includes("reduce my trip expenses") || lower.includes("cheaper")) {
        return {
          data: {
            summary: "Switch stays to budget tier to reduce estimated expenses",
            assistantReply:
              "I recommend shifting accommodation tier to budget-friendly homestays while keeping your core sights intact.",
            needsClarification: false,
            clarificationQuestions: [],
            operations: [
              {
                op: "optimize_budget",
                accommodationPreference: "budget",
                reason: "Lower nightly accommodation & dining cost estimate",
              },
            ],
            warnings: [],
            limitations: [],
            alternativeSuggestions: [],
          } as T,
          usage: {
            inputTokens: 95,
            outputTokens: 115,
            latencyMs: 17,
            model: "gemini-2.5-flash",
          },
        };
      }

      return {
        data: {
          summary: "Adjust Day 2 theme for a relaxed pace",
          assistantReply: "Updated Day 2 pace.",
          needsClarification: false,
          clarificationQuestions: [],
          operations: [
            {
              op: "modify_day",
              dayNumber: 2,
              dayUpdate: {
                title: "Relaxed Cafe & River Day in Manali",
                theme: "Slow Local Pace",
              },
              reason: "User requested more relaxing day",
            },
          ],
          warnings: [],
          limitations: [],
          alternativeSuggestions: [],
        } as T,
        usage: {
          inputTokens: 85,
          outputTokens: 105,
          latencyMs: 16,
          model: "gemini-2.5-flash",
        },
      };
    },
  };

  const { app, worker } = createApp({
    repository,
    aiProvider: mockAI,
    env,
    autoProcessJobs: false,
  });

  const ownerTokenRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "owner@roamai.com" },
    }
  );
  const intruderTokenRes = await invokeExpressApp<{ data: { token: string } }>(
    app,
    {
      method: "POST",
      path: "/api/auth/token",
      body: { email: "intruder@roamai.com" },
    }
  );

  const ownerToken = ownerTokenRes.json.data.token;
  const intruderToken = intruderTokenRes.json.data.token;

  await invokeExpressApp(app, {
    method: "POST",
    path: "/api/itineraries/generate",
    token: ownerToken,
    body: sampleReq,
  });
  await worker.processNextJob();

  const listRes = await invokeExpressApp<{
    data: { id: string; itineraryVersion: number }[];
  }>(app, {
    method: "GET",
    path: "/api/itineraries",
    token: ownerToken,
  });

  return {
    app,
    repository,
    itineraryId: listRes.json.data[0].id,
    initialVersion: listRes.json.data[0].itineraryVersion,
    ownerToken,
    intruderToken,
  };
}

test("Assistant API: general travel question does not modify itinerary and distinguishes verified facts", async () => {
  const { app, itineraryId, initialVersion, ownerToken } =
    await setupAssistantFixture();

  const res = await invokeExpressApp<{
    data: {
      assistantMessage: {
        content: string;
        intent: string;
        verificationNote?: string;
        isVerifiedFactual?: boolean;
      };
      proposal: ItineraryModificationProposalDTO | null;
      snapshot: AssistantChatSnapshotDTO;
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "What should I pack for Manali in December?",
      context: { entrySource: "itinerary", selectedDayNumber: 1 },
      idempotencyKey: "qa-1",
    },
  });

  assert.equal(res.status, 201);
  assert.equal(res.json.data.proposal, null);
  assert.equal(res.json.data.assistantMessage.intent, "general_question");
  assert.equal(res.json.data.assistantMessage.isVerifiedFactual, true);
  assert.ok(res.json.data.assistantMessage.verificationNote);
  assert.equal(res.json.data.snapshot.itineraryVersion, initialVersion);

  // Duplicate idempotency key does not create duplicate message
  const dupRes = await invokeExpressApp<{
    duplicate: boolean;
    data: { snapshot: AssistantChatSnapshotDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "What should I pack for Manali in December?",
      idempotencyKey: "qa-1",
    },
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.duplicate, true);
  assert.equal(dupRes.json.data.snapshot.messages.length, 2);
});

test("Assistant API: clarification flow for underspecified prompts without mutation", async () => {
  const { app, itineraryId, ownerToken } = await setupAssistantFixture();

  const vagueRes = await invokeExpressApp<{
    data: {
      assistantMessage: { content: string; intent: string };
      proposal: ItineraryModificationProposalDTO | null;
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "modify" },
  });

  assert.equal(vagueRes.status, 201);
  assert.equal(
    vagueRes.json.data.assistantMessage.intent,
    "clarification_required"
  );
  assert.equal(vagueRes.json.data.proposal, null);
});

test("Assistant API: activity replacement, validation conflict detection, approval, rejection & version history restore", async () => {
  const { app, itineraryId, initialVersion, ownerToken } =
    await setupAssistantFixture();

  // 1. Overlapping schedule proposal must fail validation cleanly as infeasible & block Apply
  const badRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Add overlap conflict on Day 1" },
  });
  assert.equal(badRes.status, 201);
  assert.equal(badRes.json.data.proposal.status, "infeasible");
  assert.equal(badRes.json.data.proposal.validationStatus, "infeasible");

  const applyBad = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${badRes.json.data.proposal.proposalId}/apply`,
    token: ownerToken,
    body: {},
  });
  assert.equal(applyBad.status, 400);
  assert.equal(applyBad.json.error.code, "INFEASIBLE_PROPOSAL");

  // 2. Propose replacing Day 1 Morning Trail (and reject the first copy cleanly)
  const rejectCand = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "Replace Manali Morning Trail with relaxing forest walk",
      context: {
        entrySource: "activity",
        selectedDayNumber: 1,
        selectedActivityId: "act-1-1",
        selectedActivityName: "Manali Morning Trail",
      },
    },
  });
  const propToReject = rejectCand.json.data.proposal;
  assert.equal(propToReject.status, "pending");

  const rejRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${propToReject.proposalId}/reject`,
    token: ownerToken,
    body: { reason: "Want another option" },
  });
  assert.equal(rejRes.status, 200);
  assert.equal(rejRes.json.data.proposal.status, "rejected");

  // 3. Generate valid replacement proposal & another simultaneous proposal for v1 (to verify stale protection)
  const prop1Res = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "Replace Manali Morning Trail with Hidimba forest walk",
    },
  });
  const prop2Res = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "Add destination Kasol along our trip",
      context: { entrySource: "route" },
    },
  });
  const prop1 = prop1Res.json.data.proposal;
  const staleProp = prop2Res.json.data.proposal;

  // Apply prop1 -> initialVersion -> initialVersion + 1
  const apply1Res = await invokeExpressApp<{
    data: {
      proposal: ItineraryModificationProposalDTO;
      itineraryRecord: StoredItineraryTestDTO;
      version: ItineraryVersionDTO;
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${prop1.proposalId}/apply`,
    token: ownerToken,
    body: { expectedVersion: initialVersion },
  });
  assert.equal(apply1Res.status, 200);
  assert.equal(apply1Res.json.data.proposal.status, "approved");
  assert.equal(
    apply1Res.json.data.itineraryRecord.itineraryVersion,
    initialVersion + 1
  );
  assert.equal(
    apply1Res.json.data.itineraryRecord.itinerary.days[0].activities[0].name,
    "Hidimba Cedar Forest Walk"
  );
  // Unrelated Day 2 remains completely preserved!
  assert.equal(
    apply1Res.json.data.itineraryRecord.itinerary.days[1].activities[0].id,
    "act-2-1"
  );

  // Duplicate apply on prop1 -> 409 PROPOSAL_ALREADY_APPLIED
  const dupApply = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${prop1.proposalId}/apply`,
    token: ownerToken,
    body: {},
  });
  assert.equal(dupApply.status, 409);
  assert.equal(dupApply.json.error.code, "PROPOSAL_ALREADY_APPLIED");

  // Stale prop targeted initialVersion, now trip is initialVersion + 1 -> 409 STALE_PROPOSAL
  const staleApply = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${staleProp.proposalId}/apply`,
    token: ownerToken,
    body: {},
  });
  assert.equal(staleApply.status, 409);
  assert.equal(staleApply.json.error.code, "STALE_PROPOSAL");

  // Version history preserves v1 (original) and latest version
  const versionsRes = await invokeExpressApp<{ data: ItineraryVersionDTO[] }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/versions`,
      token: ownerToken,
    }
  );
  assert.equal(versionsRes.status, 200);
  const countBeforeRestore = versionsRes.json.data.length;
  assert.ok(countBeforeRestore >= 2);
  const v1 = versionsRes.json.data.find((v) => v.versionNumber === 1)!;
  assert.equal(v1.isOriginal, true);

  // Restore v1 -> creates new incremented version while preserving history
  const restoreRes = await invokeExpressApp<{
    data: {
      itineraryRecord: StoredItineraryTestDTO;
      version: ItineraryVersionDTO;
      versions: ItineraryVersionDTO[];
    };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/versions/${v1.versionId}/restore`,
    token: ownerToken,
  });
  assert.equal(restoreRes.status, 200);
  assert.equal(
    restoreRes.json.data.itineraryRecord.itineraryVersion,
    initialVersion + 2
  );
  assert.equal(
    restoreRes.json.data.itineraryRecord.itinerary.days[0].activities[0].name,
    "Manali Morning Trail"
  );
  assert.equal(restoreRes.json.data.versions.length, countBeforeRestore + 1);
});

test("Assistant API: trip extension, shortening, budget optimization & full user expense/progress preservation", async () => {
  const { app, itineraryId, ownerToken } = await setupAssistantFixture({
    maxTripDays: 5,
  });

  // Record an actual expense & mark Day 1 Morning Trail completed BEFORE assistant edits
  const finInit = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/finance`,
      token: ownerToken,
    }
  );
  const ownerParticipant = finInit.json.data.participants[0];

  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/expenses`,
    token: ownerToken,
    body: {
      amountMinor: 250000, // 2,500 INR
      categoryId: "food",
      description: "Confirmed Highway Dinner",
      expenseDate: "2026-12-10",
      dayNumber: 1,
      paidByParticipantId: ownerParticipant.participantId,
      splitMethod: "equal",
      participantIds: [ownerParticipant.participantId],
    },
  });

  await invokeExpressApp(app, {
    method: "PATCH",
    path: `/api/itineraries/${itineraryId}/activities/act-1-1`,
    token: ownerToken,
    body: { status: "completed", note: "Finished scenic trail early" },
  });

  // 1. Modifying completed activity act-1-1 requires explicit confirmation unless confirmed
  const conflictPropRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Replace Manali Morning Trail with forest walk" },
  });
  const conflictProp = conflictPropRes.json.data.proposal;
  assert.equal(conflictProp.requiresExplicitConfirmation, true);
  assert.ok(conflictProp.conflictsWithCompletedActivities.length > 0);

  const blockedApply = await invokeExpressApp<{ error: { code: string } }>(
    app,
    {
      method: "POST",
      path: `/api/itineraries/${itineraryId}/assistant/proposals/${conflictProp.proposalId}/apply`,
      token: ownerToken,
      body: { confirmConflicts: false },
    }
  );
  assert.equal(blockedApply.status, 409);
  assert.equal(blockedApply.json.error.code, "EXPLICIT_CONFIRMATION_REQUIRED");

  // Confirming explicitly applies change AND retains completed state & note on act-1-1 + actual expense!
  const confirmedApply = await invokeExpressApp<{
    data: { itineraryRecord: StoredItineraryTestDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${conflictProp.proposalId}/apply`,
    token: ownerToken,
    body: { confirmConflicts: true },
  });
  assert.equal(confirmedApply.status, 200);
  assert.equal(
    confirmedApply.json.data.itineraryRecord.userState.activityProgress["act-1-1"],
    "completed"
  );
  assert.equal(
    confirmedApply.json.data.itineraryRecord.userState.activityNotes["act-1-1"],
    "Finished scenic trail early"
  );

  // 2. Excess trip extension (> maxTripDays=5) must be marked infeasible
  const overExtRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Extend trip by 10 days" },
  });
  assert.equal(overExtRes.json.data.proposal.validationStatus, "infeasible");

  // 3. Valid 1-day trip extension (3 -> 4 days) & apply
  const extRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Extend trip by 1 day" },
  });
  assert.equal(extRes.json.data.proposal.durationImpact.previousDays, 3);
  assert.equal(extRes.json.data.proposal.durationImpact.revisedDays, 4);

  const extApplied = await invokeExpressApp<{
    data: { itineraryRecord: StoredItineraryTestDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${extRes.json.data.proposal.proposalId}/apply`,
    token: ownerToken,
    body: {},
  });
  assert.equal(extApplied.status, 200);
  assert.equal(extApplied.json.data.itineraryRecord.itinerary.totalDurationDays, 4);

  // 4. Budget optimization reduces deterministic estimate while leaving actual expense 2,500 INR intact!
  const budOptRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: {
      instruction: "Reduce my trip expenses",
      context: { entrySource: "budget" },
    },
  });
  assert.equal(budOptRes.status, 201);
  assert.ok(budOptRes.json.data.proposal.budgetImpact.note);

  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/proposals/${budOptRes.json.data.proposal.proposalId}/apply`,
    token: ownerToken,
    body: {},
  });

  // 5. Shorten trip (4 -> 3 days)
  const shortRes = await invokeExpressApp<{
    data: { proposal: ItineraryModificationProposalDTO };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Shorten trip by 1 day" },
  });
  assert.equal(shortRes.json.data.proposal.durationImpact.revisedDays, 3);

  // Verify historical recorded expense is untouched
  const finAfter = await invokeExpressApp<{ data: TripFinanceSnapshotDTO }>(
    app,
    {
      method: "GET",
      path: `/api/itineraries/${itineraryId}/finance`,
      token: ownerToken,
    }
  );
  assert.equal(finAfter.json.data.expenses.length, 1);
  assert.equal(finAfter.json.data.dashboard.actualTotalMinor, 250000);
});

test("Assistant API: provider failure retry, clear conversation, daily usage limit & cross-account isolation", async () => {
  let shouldFailNext = true;
  const { app, itineraryId, initialVersion, ownerToken, intruderToken } =
    await setupAssistantFixture({
      dailyAssistantLimit: 2,
      handler: async ({ systemInstruction }) => {
        if (shouldFailNext && systemInstruction.includes("Intent Classifier")) {
          throw new Error("Simulated transient network timeout");
        }
        if (systemInstruction.includes("Intent Classifier")) {
          return {
            intent: "general_question",
            confidence: 0.9,
            needsClarification: false,
            clarificationQuestions: [],
            affectedDays: [],
            targetActivityId: null,
            explicitConfirmationForCompleted: false,
          };
        }
        return {
          answer: "Manali Mall Road offers cafes and walkable dining options.",
          verifiedFactsUsed: [],
          generalSuggestionsNote: "General suggestion.",
          limitations: ["Hours not verified."],
          followUpSuggestions: [],
        };
      },
    });

  // 1. Unauthorized intruder blocked cleanly on all assistant/version routes
  const intruderChat = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/assistant`,
    token: intruderToken,
  });
  assert.equal(intruderChat.status, 403);

  const intruderVersions = await invokeExpressApp(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/versions`,
    token: intruderToken,
  });
  assert.equal(intruderVersions.status, 403);

  // 2. AI failure stores failed retryable user message, then retry succeeds cleanly
  const failRes = await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Where can we find cafes in Manali?" },
  });
  assert.equal(failRes.status, 503);

  const snapAfterFail = await invokeExpressApp<{
    data: AssistantChatSnapshotDTO;
  }>(app, {
    method: "GET",
    path: `/api/itineraries/${itineraryId}/assistant`,
    token: ownerToken,
  });
  const failedUserMsg = snapAfterFail.json.data.messages.find(
    (m) => m.role === "user" && m.status === "failed"
  );
  assert.ok(failedUserMsg);
  assert.equal(failedUserMsg.retryable, true);

  shouldFailNext = false;
  const retryRes = await invokeExpressApp<{
    data: { assistantMessage: { status: string; content: string } };
  }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages/${failedUserMsg.messageId}/retry`,
    token: ownerToken,
    body: { conversationId: snapAfterFail.json.data.activeConversation!.conversationId },
  });
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.json.data.assistantMessage.status, "completed");

  // 3. Clearing conversation deletes chat messages but preserves versions
  const convId = snapAfterFail.json.data.activeConversation!.conversationId;
  const clearRes = await invokeExpressApp<{
    data: { cleared: boolean; snapshot: AssistantChatSnapshotDTO };
  }>(app, {
    method: "DELETE",
    path: `/api/itineraries/${itineraryId}/assistant/conversations/${convId}`,
    token: ownerToken,
  });
  assert.equal(clearRes.status, 200);
  assert.equal(clearRes.json.data.snapshot.messages.length, 0);
  assert.equal(clearRes.json.data.snapshot.versions.length, initialVersion);

  // 4. Daily assistant limit enforcement (limit = 2)
  await invokeExpressApp(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Second daily question?" },
  });
  const limitRes = await invokeExpressApp<{ error: { code: string } }>(app, {
    method: "POST",
    path: `/api/itineraries/${itineraryId}/assistant/messages`,
    token: ownerToken,
    body: { instruction: "Third question exceeds daily cap" },
  });
  assert.equal(limitRes.status, 429);
  assert.equal(limitRes.json.error.code, "DAILY_ASSISTANT_LIMIT_EXCEEDED");
});

test("Security check: mobile src files never expose Gemini credentials or assistant system prompts", () => {
  const srcRoot = path.resolve(process.cwd(), "..", "src");
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });

  for (const file of walk(srcRoot)) {
    const content = fs.readFileSync(file, "utf8");
    assert.ok(!content.includes("GEMINI_API_KEY"), `Secret reference in ${file}`);
    assert.ok(
      !content.includes("INTENT_SYSTEM_INSTRUCTION"),
      `Internal prompt leaked in ${file}`
    );
  }
});
