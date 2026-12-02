import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import {
  createDefaultUserState,
  type PlannerRepository,
  type StoredItineraryRecord,
  type StoredJobRecord,
} from "../repositories/plannerRepository.js";
import {
  buildDuplicatedTripPayload,
  buildManagedTripSummary,
  computeTravelStatistics,
  evaluateDateUpdateImpact,
  filterSortPaginateTrips,
  validateLifecycleTransition,
} from "../services/tripLifecycleService.js";
import type { ItineraryUserState } from "../types/shared.js";
import { hashCanonicalObject } from "../utils/crypto.js";
import {
  ArchiveToggleSchema,
  DuplicateTripSchema,
  EditTripDatesSchema,
  LifecycleTransitionSchema,
  RenameDraftSchema,
  TripHubQuerySchema,
  UpsertDraftSchema,
} from "../validation/tripLifecycleSchemas.js";

async function requireOwnedItinerary(
  repository: PlannerRepository,
  id: string,
  userId: string
): Promise<StoredItineraryRecord> {
  const rec = await repository.getItineraryById(id);
  if (!rec) {
    throw new HttpError(404, "ITINERARY_NOT_FOUND", "Itinerary not found.");
  }
  if (rec.userId !== userId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this itinerary."
    );
  }
  return rec;
}

function toItineraryDTO(
  rec: StoredItineraryRecord,
  userState: ItineraryUserState
) {
  return {
    id: rec.id,
    userId: rec.userId,
    status: "completed" as const,
    itineraryVersion: rec.itineraryVersion ?? 1,
    tripRequest: rec.tripRequest,
    itinerary: rec.itinerary,
    userState,
    providerModel: rec.providerModel,
    createdAt: rec.createdAt.toISOString(),
    updatedAt: rec.updatedAt.toISOString(),
  };
}

function toJobDTO(job: StoredJobRecord) {
  return {
    jobId: job.jobId,
    status: job.status,
    stageLabel: job.stageLabel,
    attempt: job.attempt,
    maxAttempts: job.maxAttempts,
    ...(job.itineraryId ? { itineraryId: job.itineraryId } : {}),
    ...(job.error ? { error: job.error } : {}),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export function createTripManagementRouter(deps: {
  repository: PlannerRepository;
}) {
  const router = Router();

  // GET /api/itineraries/trips/hub (paginated, filtered, searched, sorted trips + stats)
  router.get(
    "/trips/hub",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const query = TripHubQuerySchema.parse(req.query);
        const records = await deps.repository.listItinerariesByUser(userId);
        const [stateMap, financeMap] = await Promise.all([
          deps.repository.getUserStatesByItineraryIds(
            userId,
            records.map((r) => r.id)
          ),
          deps.repository.getTripFinanceStatesByItineraryIds(userId, records),
        ]);

        const summaries = records.map((record) =>
          buildManagedTripSummary({
            record,
            userState:
              stateMap.get(record.id) ??
              createDefaultUserState(record.updatedAt),
            financeState: financeMap.get(record.id),
            timezoneOverride: query.timezone,
          })
        );

        const stats = computeTravelStatistics(summaries, {
          records,
          stateMap,
          financeMap,
        });
        const paged = filterSortPaginateTrips({
          summaries,
          filter: query.filter,
          sort: query.sort,
          search: query.search,
          page: query.page,
          limit: query.limit,
        });

        res.status(200).json({
          success: true,
          data: {
            ...paged,
            stats,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/trips/stats
  router.get(
    "/trips/stats",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const records = await deps.repository.listItinerariesByUser(userId);
        const [stateMap, financeMap] = await Promise.all([
          deps.repository.getUserStatesByItineraryIds(
            userId,
            records.map((r) => r.id)
          ),
          deps.repository.getTripFinanceStatesByItineraryIds(userId, records),
        ]);
        const summaries = records.map((record) =>
          buildManagedTripSummary({
            record,
            userState: stateMap.get(record.id) ?? createDefaultUserState(),
            financeState: financeMap.get(record.id),
            timezoneOverride:
              typeof req.query.timezone === "string"
                ? req.query.timezone
                : undefined,
          })
        );
        res.status(200).json({
          success: true,
          data: computeTravelStatistics(summaries, {
            records,
            stateMap,
            financeMap,
          }),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/jobs (recover pending/failed generation jobs for My Trips)
  router.get(
    "/jobs",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const jobs = await deps.repository.listJobsByUser(userId);
        res.status(200).json({
          success: true,
          data: jobs.map(toJobDTO),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /api/itineraries/jobs/:jobId (cancel pending or dismiss failed job)
  router.delete(
    "/jobs/:jobId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const job = await deps.repository.getJobById(req.params.jobId);
        if (!job) {
          throw new HttpError(404, "JOB_NOT_FOUND", "Generation job not found.");
        }
        if (job.userId !== userId) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "You do not have permission to manage this generation job."
          );
        }
        const resCancel = await deps.repository.cancelOrRemoveJob(
          req.params.jobId,
          userId
        );
        res.status(200).json({
          success: true,
          data: {
            cancelled: resCancel.cancelled,
            job: resCancel.job ? toJobDTO(resCancel.job) : null,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Backend-Synced Draft Endpoints
  router.get(
    "/drafts",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const drafts = await deps.repository.listSyncedDrafts(req.auth!.userId);
        res.status(200).json({ success: true, data: drafts });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    "/drafts/:draftId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = UpsertDraftSchema.parse(req.body);
        const draft = await deps.repository.upsertSyncedDraft({
          userId: req.auth!.userId,
          draftId: req.params.draftId,
          title: parsed.title,
          currentStep: parsed.currentStep,
          state: parsed.state,
        });
        res.status(200).json({ success: true, data: draft });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/drafts/:draftId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = RenameDraftSchema.parse(req.body);
        const draft = await deps.repository.renameSyncedDraft(
          req.auth!.userId,
          req.params.draftId,
          parsed.title
        );
        if (!draft) {
          throw new HttpError(404, "DRAFT_NOT_FOUND", "Draft not found.");
        }
        res.status(200).json({ success: true, data: draft });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/drafts/:draftId",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        await deps.repository.deleteSyncedDraft(
          req.auth!.userId,
          req.params.draftId
        );
        res.status(200).json({ success: true, data: { deleted: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/itineraries/:id/summary
  router.get(
    "/:id/summary",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const [userState, financeState] = await Promise.all([
          deps.repository.getItineraryUserState(userId, rec.id),
          deps.repository.getOrInitTripFinanceState(userId, rec),
        ]);
        const summary = buildManagedTripSummary({
          record: rec,
          userState,
          financeState,
          timezoneOverride:
            typeof req.query.timezone === "string"
              ? req.query.timezone
              : undefined,
        });
        res.status(200).json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/lifecycle
  router.patch(
    "/:id/lifecycle",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = LifecycleTransitionSchema.parse(req.body);
        const currentState = await deps.repository.getItineraryUserState(
          userId,
          rec.id
        );

        validateLifecycleTransition({
          currentStatus: currentState.lifecycleStatus ?? "planned",
          action: parsed.action,
          totalDays: rec.itinerary.totalDurationDays,
          selectedDay: parsed.selectedDay,
        });

        const nowIso = new Date().toISOString();
        const patch: Parameters<
          PlannerRepository["updateTripLifecycleState"]
        >[0]["patch"] = {
          ...(parsed.timezone ? { timezone: parsed.timezone } : {}),
        };

        if (parsed.action === "start") {
          patch.lifecycleStatus = "ongoing";
          patch.startedAt = nowIso;
          patch.selectedCurrentDay = parsed.selectedDay ?? 1;
        } else if (parsed.action === "complete") {
          patch.lifecycleStatus = "completed";
          patch.completedAt = nowIso;
          if (parsed.visitedDestinations !== undefined) {
            patch.visitedDestinations = parsed.visitedDestinations;
          }
        } else if (parsed.action === "cancel") {
          patch.lifecycleStatus = "cancelled";
          patch.cancelledAt = nowIso;
        } else if (parsed.action === "reopen_planned") {
          patch.lifecycleStatus = "planned";
          patch.selectedCurrentDay = null;
          patch.completedAt = null;
          patch.cancelledAt = null;
        } else if (parsed.action === "select_day") {
          patch.selectedCurrentDay = parsed.selectedDay!;
        }

        const updateRes = await deps.repository.updateTripLifecycleState({
          userId,
          itineraryId: rec.id,
          expectedMetadataVersion: parsed.expectedMetadataVersion,
          patch,
        });

        if (updateRes.conflict || !updateRes.userState) {
          throw new HttpError(
            409,
            "METADATA_VERSION_CONFLICT",
            "Trip lifecycle state was modified concurrently; please refresh."
          );
        }

        const financeState = await deps.repository.getOrInitTripFinanceState(
          userId,
          rec
        );
        const summary = buildManagedTripSummary({
          record: rec,
          userState: updateRes.userState,
          financeState,
        });

        res.status(200).json({
          success: true,
          data: {
            itineraryRecord: toItineraryDTO(rec, updateRes.userState),
            summary,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/archive
  router.patch(
    "/:id/archive",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = ArchiveToggleSchema.parse(req.body);
        const updateRes = await deps.repository.updateTripLifecycleState({
          userId,
          itineraryId: rec.id,
          patch: {
            isArchived: parsed.archived,
            archivedAt: parsed.archived ? new Date().toISOString() : null,
          },
        });

        const userState =
          updateRes.userState ??
          (await deps.repository.getItineraryUserState(userId, rec.id));
        res.status(200).json({
          success: true,
          data: toItineraryDTO(rec, userState),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/itineraries/:id/dates (updates dates without silently calling AI regeneration)
  router.patch(
    "/:id/dates",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const rec = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = EditTripDatesSchema.parse(req.body);
        const currentVersion = rec.itineraryVersion ?? 1;

        if (
          parsed.expectedVersion !== undefined &&
          parsed.expectedVersion !== currentVersion
        ) {
          throw new HttpError(
            409,
            "ITINERARY_VERSION_CONFLICT",
            "Itinerary version changed concurrently; please refresh."
          );
        }

        const { nextRequest, warnings } = evaluateDateUpdateImpact({
          record: rec,
          dateMode: parsed.dateMode,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          preferredMonth: parsed.preferredMonth,
          flexibleDays: parsed.flexibleDays,
        });

        const commitRes = await deps.repository.commitNewItineraryVersion({
          userId,
          itineraryId: rec.id,
          expectedItineraryVersion: currentVersion,
          parentVersionNumber: currentVersion,
          modificationInstruction: "Update travel dates (manual schedule preserved)",
          modificationSummary:
            parsed.dateMode === "fixed"
              ? `Updated dates to ${parsed.startDate} – ${parsed.endDate}`
              : `Updated dates to flexible (${nextRequest.dates.computedDays} days)`,
          proposalId: null,
          nextItinerary: rec.itinerary,
          nextTripRequest: nextRequest,
        });

        if (commitRes.conflict || !commitRes.updated) {
          throw new HttpError(
            409,
            "ITINERARY_VERSION_CONFLICT",
            "Concurrent itinerary update detected; please retry."
          );
        }

        const metaRes = await deps.repository.updateTripLifecycleState({
          userId,
          itineraryId: rec.id,
          patch: {
            ...(parsed.timezone ? { timezone: parsed.timezone } : {}),
            dateRevalidationWarnings: warnings,
          },
        });

        const updatedState =
          metaRes.userState ??
          (await deps.repository.getItineraryUserState(userId, rec.id));
        const financeState = await deps.repository.getOrInitTripFinanceState(
          userId,
          commitRes.updated
        );

        res.status(200).json({
          success: true,
          data: {
            itineraryRecord: toItineraryDTO(commitRes.updated, updatedState),
            summary: buildManagedTripSummary({
              record: commitRes.updated,
              userState: updatedState,
              financeState,
            }),
            warnings,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/itineraries/:id/duplicate (clones trip safely without invoking AI)
  router.post(
    "/:id/duplicate",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.auth!.userId;
        const source = await requireOwnedItinerary(
          deps.repository,
          req.params.id,
          userId
        );
        const parsed = DuplicateTripSchema.parse(req.body ?? {});
        const sourceState = await deps.repository.getItineraryUserState(
          userId,
          source.id
        );

        const dupPayload = buildDuplicatedTripPayload({
          source,
          sourceState,
          customTitle: parsed.title,
          copyPersonalNotes: parsed.copyPersonalNotes,
        });

        const created = await deps.repository.createDuplicatedItinerary({
          userId,
          requestHash: hashCanonicalObject(dupPayload.nextRequest),
          tripRequest: dupPayload.nextRequest,
          itinerary: dupPayload.nextItinerary,
          providerModel: source.providerModel,
          initialUserState: {
            customTitle: dupPayload.newCustomTitle,
            timezone: sourceState.timezone,
            dateRevalidationWarnings: dupPayload.revalidationWarnings,
            duplicatedFromItineraryId: source.id,
            activityNotes: dupPayload.remappedNotes,
          },
        });

        const summary = buildManagedTripSummary({
          record: created.record,
          userState: created.userState,
        });

        res.status(201).json({
          success: true,
          data: {
            itineraryRecord: toItineraryDTO(created.record, created.userState),
            summary,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
