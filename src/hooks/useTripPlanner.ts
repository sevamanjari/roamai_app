import { useCallback, useEffect, useRef, useState } from "react";
import { CURATED_DESTINATIONS } from "../data/destinations";
import { AccountService } from "../services/accountService";
import { AIGenerationService } from "../services/aiGenerationService";
import {
  getPlannerAccountId,
  TripDraftService,
} from "../services/tripDraftService";
import {
  validateAllPlanningSteps,
  validatePlanningStep,
} from "../services/tripPlannerValidation";
import type {
  DiscoveryRecommendation,
  DiscoveryResponse,
  GenerationJobDTO,
  StoredItineraryDTO,
} from "../types/aiItinerary";
import type { AuthUser, PlanAIRouteParams } from "../types/navigation";
import type {
  LocationStop,
  TripDraftRecord,
  TripPlanningState,
} from "../types/tripPlanning";
import {
  createInitialTripPlanningState,
  hasActionablePlanParams,
} from "../utils/planAIPresets";
import { buildPersonalizedPlanningState } from "../utils/planPreferenceMerger";

interface UseTripPlannerOptions {
  user?: AuthUser | null;
  initialParams?: PlanAIRouteParams;
  onDraftUpdated?: (draft: TripDraftRecord | null) => void;
}

const POLL_BACKOFF_MS = [1500, 2500, 4000];

export function useTripPlanner({
  user,
  initialParams,
  onDraftUpdated,
}: UseTripPlannerOptions) {
  const accountId = getPlannerAccountId(user);
  const [state, setState] = useState<TripPlanningState>(() =>
    createInitialTripPlanningState()
  );
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  const [isLoadingDraft, setIsLoadingDraft] = useState<boolean>(true);
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isDiscovering, setIsDiscovering] = useState<boolean>(false);
  const [discoveryResult, setDiscoveryResult] =
    useState<DiscoveryResponse | null>(null);
  const [activeJob, setActiveJob] = useState<GenerationJobDTO | null>(null);
  const [pollingError, setPollingError] = useState<string | null>(null);
  const [completedItinerary, setCompletedItinerary] =
    useState<StoredItineraryDTO | null>(null);
  const [pendingParamsConflict, setPendingParamsConflict] =
    useState<PlanAIRouteParams | null>(null);

  const draftIdRef = useRef<string>("");
  const submissionKeyRef = useRef<string>("");
  const isDirtyRef = useRef<boolean>(false);
  const submitLockRef = useRef<boolean>(false);
  const onDraftUpdatedRef = useRef(onDraftUpdated);

  useEffect(() => {
    onDraftUpdatedRef.current = onDraftUpdated;
  }, [onDraftUpdated]);

  const initialParamsKey = JSON.stringify(initialParams || {});

  const persistDraftNow = useCallback(
    async (nextState: TripPlanningState, nextStep: number) => {
      if (!draftIdRef.current) {
        draftIdRef.current = `draft-${Date.now()}`;
      }
      const saved = await TripDraftService.saveDraft(user, {
        id: draftIdRef.current,
        currentStep: nextStep,
        state: nextState,
      });
      setHasSavedDraft(true);
      onDraftUpdatedRef.current?.(saved);
    },
    [user]
  );

  // Load account-scoped draft and any pending generation job on mount / account switch
  useEffect(() => {
    let active = true;
    const parsedParams: PlanAIRouteParams = initialParamsKey
      ? (JSON.parse(initialParamsKey) as PlanAIRouteParams)
      : {};

    Promise.all([
      parsedParams.tripId && parsedParams.resumeDraft
        ? TripDraftService.loadDraftById(user, parsedParams.tripId)
        : parsedParams.forceNewDraft
          ? Promise.resolve(null)
          : TripDraftService.loadDraft(user),
      parsedParams.resumeJobId
        ? AIGenerationService.getJobStatus(parsedParams.resumeJobId, user).catch(
            () => AIGenerationService.loadPendingJob(user)
          )
        : parsedParams.forceNewDraft
          ? Promise.resolve(null)
          : AIGenerationService.loadPendingJob(user),
      AccountService.loadCachedSettingsBundle(user).catch(() => null),
    ])
      .then(async ([savedDraft, pendingJob, cachedSettings]) => {
        if (!active) return;

        if (
          pendingJob &&
          pendingJob.status !== "completed" &&
          pendingJob.status !== "cancelled"
        ) {
          setActiveJob(pendingJob);
        } else {
          setActiveJob(null);
        }

        if (savedDraft) {
          draftIdRef.current = savedDraft.id;
          setState(savedDraft.state);
          setCurrentStep(savedDraft.currentStep);
          setHasSavedDraft(true);
          isDirtyRef.current = true;
          onDraftUpdatedRef.current?.(savedDraft);

          if (!parsedParams.resumeDraft && hasActionablePlanParams(parsedParams)) {
            setPendingParamsConflict(parsedParams);
          } else {
            setPendingParamsConflict(null);
          }
        } else {
          const liveSettings =
            cachedSettings?.travelPreferences && cachedSettings?.privacyPreferences
              ? cachedSettings
              : await AccountService.getSettingsBundle(user).catch(
                  () => cachedSettings
                );
          if (!active) return;
          draftIdRef.current = `draft-${Date.now()}`;
          const freshState = buildPersonalizedPlanningState({
            initialParams: parsedParams,
            travelPrefs: liveSettings?.travelPreferences,
            privacyPrefs: liveSettings?.privacyPreferences,
            preferredAppCurrency:
              liveSettings?.applicationPreferences?.preferredCurrency,
          });
          setState(freshState);
          setCurrentStep(1);
          setHasSavedDraft(false);
          setPendingParamsConflict(null);
          isDirtyRef.current = hasActionablePlanParams(parsedParams);
          onDraftUpdatedRef.current?.(null);
        }
        setStepErrors([]);
      })
      .finally(() => {
        if (active) setIsLoadingDraft(false);
      });

    return () => {
      active = false;
    };
  }, [accountId, initialParamsKey, user]);

  const activeJobId = activeJob?.jobId ?? null;
  const activeJobStatus = activeJob?.status ?? null;
  const activeJobItineraryId = activeJob?.itineraryId ?? null;

  // Controlled polling with backoff while a generation job is active
  useEffect(() => {
    if (
      !activeJobId ||
      activeJobStatus === "failed" ||
      activeJobStatus === "cancelled"
    ) {
      return;
    }

    let cancelled = false;
    let pollAttempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finalizeCompletedJob = async (itineraryId: string) => {
      const stored = await AIGenerationService.getItineraryById(
        itineraryId,
        user
      );
      if (cancelled) return;
      await TripDraftService.clearDraft(user, draftIdRef.current);
      if (cancelled) return;
      await AIGenerationService.clearPendingJob(user);
      if (cancelled) return;
      isDirtyRef.current = false;
      setHasSavedDraft(false);
      onDraftUpdatedRef.current?.(null);
      setCompletedItinerary(stored);
      setActiveJob(null);
    };

    if (activeJobStatus === "completed" && activeJobItineraryId) {
      finalizeCompletedJob(activeJobItineraryId).catch((err) => {
        if (!cancelled) {
          setPollingError(
            err instanceof Error
              ? err.message
              : "Temporary error loading your completed itinerary."
          );
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const scheduleNext = () => {
      const delay =
        POLL_BACKOFF_MS[Math.min(pollAttempt, POLL_BACKOFF_MS.length - 1)];
      pollAttempt += 1;
      timer = setTimeout(runPoll, delay);
    };

    const runPoll = async () => {
      try {
        const updatedJob = await AIGenerationService.getJobStatus(
          activeJobId,
          user
        );
        if (cancelled) return;
        setPollingError(null);

        if (updatedJob.status === "completed" && updatedJob.itineraryId) {
          // Fetch full itinerary before mutating activeJob state so cleanup cannot abort completion
          await finalizeCompletedJob(updatedJob.itineraryId);
          return;
        }

        setActiveJob(updatedJob);
        if (
          updatedJob.status !== "failed" &&
          updatedJob.status !== "cancelled"
        ) {
          scheduleNext();
        }
      } catch (err) {
        if (cancelled) return;
        setPollingError(
          err instanceof Error
            ? err.message
            : "Temporary error checking generation status."
        );
      }
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeJobId, activeJobStatus, activeJobItineraryId, user]);

  // Auto-save draft changes
  useEffect(() => {
    if (
      isLoadingDraft ||
      !isDirtyRef.current ||
      completedItinerary ||
      activeJob
    ) {
      return;
    }

    const timer = setTimeout(() => {
      persistDraftNow(state, currentStep).catch(() => {});
    }, 250);

    return () => clearTimeout(timer);
  }, [
    state,
    currentStep,
    isLoadingDraft,
    completedItinerary,
    activeJob,
    persistDraftNow,
  ]);

  const updateState = useCallback(
    (updater: (prev: TripPlanningState) => TripPlanningState) => {
      isDirtyRef.current = true;
      submissionKeyRef.current = "";
      setCompletedItinerary(null);
      setStepErrors([]);
      setState((prev) => updater(prev));
    },
    []
  );

  const goToStep = useCallback((step: number) => {
    const clamped = Math.min(Math.max(step, 1), 7);
    isDirtyRef.current = true;
    setStepErrors([]);
    setCurrentStep(clamped);
  }, []);

  const goNext = useCallback(() => {
    const errors = validatePlanningStep(currentStep, state);
    if (errors.length > 0) {
      setStepErrors(errors);
      return false;
    }
    setStepErrors([]);
    if (currentStep < 7) {
      isDirtyRef.current = true;
      setCurrentStep((prev) => prev + 1);
    }
    return true;
  }, [currentStep, state]);

  const goBack = useCallback(() => {
    setStepErrors([]);
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
      return true;
    }
    return false;
  }, [currentStep]);

  const resolveConflictKeepDraft = useCallback(() => {
    setPendingParamsConflict(null);
  }, []);

  const resolveConflictApplyNew = useCallback(async () => {
    if (!pendingParamsConflict) return;
    const cachedSettings = await AccountService.loadCachedSettingsBundle(user).catch(
      () => null
    );
    const nextState = buildPersonalizedPlanningState({
      initialParams: pendingParamsConflict,
      travelPrefs: cachedSettings?.travelPreferences,
      privacyPrefs: cachedSettings?.privacyPreferences,
      preferredAppCurrency:
        cachedSettings?.applicationPreferences?.preferredCurrency,
    });
    draftIdRef.current = `draft-${Date.now()}`;
    submissionKeyRef.current = "";
    isDirtyRef.current = true;
    setPendingParamsConflict(null);
    setStepErrors([]);
    setCompletedItinerary(null);
    setDiscoveryResult(null);
    setState(nextState);
    setCurrentStep(1);
    await persistDraftNow(nextState, 1);
  }, [pendingParamsConflict, persistDraftNow, user]);

  const resetToFreshPlanner = useCallback(async () => {
    const [, , cachedSettings] = await Promise.all([
      TripDraftService.clearDraft(user, draftIdRef.current),
      AIGenerationService.clearPendingJob(user),
      AccountService.loadCachedSettingsBundle(user).catch(() => null),
    ]);
    draftIdRef.current = `draft-${Date.now()}`;
    submissionKeyRef.current = "";
    isDirtyRef.current = false;
    submitLockRef.current = false;
    setPendingParamsConflict(null);
    setStepErrors([]);
    setActiveJob(null);
    setPollingError(null);
    setDiscoveryResult(null);
    setCompletedItinerary(null);
    setHasSavedDraft(false);
    setState(
      buildPersonalizedPlanningState({
        travelPrefs: cachedSettings?.travelPreferences,
        privacyPrefs: cachedSettings?.privacyPreferences,
        preferredAppCurrency:
          cachedSettings?.applicationPreferences?.preferredCurrency,
      })
    );
    setCurrentStep(1);
    onDraftUpdatedRef.current?.(null);
  }, [user]);

  const runDiscovery = useCallback(async () => {
    const allErrors = validateAllPlanningSteps(state);
    const failedSteps = Object.keys(allErrors)
      .map(Number)
      .sort((a, b) => a - b);

    if (failedSteps.length > 0) {
      const firstInvalid = failedSteps[0];
      setCurrentStep(firstInvalid);
      setStepErrors(allErrors[firstInvalid]);
      return null;
    }

    setIsDiscovering(true);
    setStepErrors([]);
    try {
      const res = await AIGenerationService.discoverDestinations(state, user);
      setDiscoveryResult(res);
      return res;
    } catch (err) {
      setStepErrors([
        err instanceof Error
          ? err.message
          : "Unable to find destination recommendations right now.",
      ]);
      return null;
    } finally {
      setIsDiscovering(false);
    }
  }, [state, user]);

  const selectDiscoveryRecommendation = useCallback(
    (rec: DiscoveryRecommendation) => {
      const matched = CURATED_DESTINATIONS.find(
        (d) =>
          d.id === rec.id || d.name.toLowerCase() === rec.name.toLowerCase()
      );
      const stop: LocationStop = matched
        ? {
            id: `dest-${matched.id}`,
            name: matched.name,
            stateOrRegion: matched.stateOrRegion,
            country: matched.country,
            destinationId: matched.id,
            coordinates: matched.coordinates,
            source: "curated",
            isMandatory: true,
          }
        : {
            id: `disc-${rec.id}`,
            name: rec.name,
            stateOrRegion: rec.stateOrRegion,
            country: rec.country,
            source: "manual",
            isMandatory: true,
          };

      isDirtyRef.current = true;
      submissionKeyRef.current = "";
      setDiscoveryResult(null);
      setStepErrors([]);
      setState((prev) => ({
        ...prev,
        mode: "known",
        destinations: [stop],
      }));
      setCurrentStep(7);
    },
    []
  );

  const dismissDiscovery = useCallback(() => {
    setDiscoveryResult(null);
  }, []);

  const submitRequest = useCallback(async () => {
    if (submitLockRef.current || activeJob) return null;

    if (state.mode === "discovery") {
      return runDiscovery();
    }

    const allErrors = validateAllPlanningSteps(state);
    const failedSteps = Object.keys(allErrors)
      .map(Number)
      .sort((a, b) => a - b);

    if (failedSteps.length > 0) {
      const firstInvalidStep = failedSteps[0];
      setCurrentStep(firstInvalidStep);
      setStepErrors(allErrors[firstInvalidStep]);
      return null;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setStepErrors([]);
    setPollingError(null);

    if (!submissionKeyRef.current) {
      submissionKeyRef.current = `idem-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
    }

    try {
      const job = await AIGenerationService.startItineraryGeneration(
        state,
        user,
        submissionKeyRef.current
      );
      setActiveJob(job);
      return job;
    } catch (err) {
      setStepErrors([
        err instanceof Error
          ? err.message
          : "Unable to start itinerary generation. Please try again.",
      ]);
      return null;
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }, [activeJob, runDiscovery, state, user]);

  const retryActiveJob = useCallback(async () => {
    if (!activeJob) return;
    setIsSubmitting(true);
    setPollingError(null);
    try {
      if (activeJob.status === "failed") {
        const retried = await AIGenerationService.retryJob(
          activeJob.jobId,
          user
        );
        setActiveJob(retried);
      } else if (activeJob.status === "completed" && activeJob.itineraryId) {
        const stored = await AIGenerationService.getItineraryById(
          activeJob.itineraryId,
          user
        );
        await TripDraftService.clearDraft(user, draftIdRef.current);
        await AIGenerationService.clearPendingJob(user);
        setCompletedItinerary(stored);
        setActiveJob(null);
      } else {
        const refreshed = await AIGenerationService.getJobStatus(
          activeJob.jobId,
          user
        );
        setActiveJob(refreshed);
      }
    } catch (err) {
      setPollingError(
        err instanceof Error ? err.message : "Unable to retry generation job."
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [activeJob, user]);

  const dismissActiveJob = useCallback(async () => {
    await AIGenerationService.clearPendingJob(user);
    submissionKeyRef.current = "";
    setActiveJob(null);
    setPollingError(null);
  }, [user]);

  return {
    state,
    currentStep,
    stepErrors,
    isLoadingDraft,
    hasSavedDraft,
    isSubmitting,
    isDiscovering,
    discoveryResult,
    activeJob,
    pollingError,
    completedItinerary,
    pendingParamsConflict,
    updateState,
    goToStep,
    goNext,
    goBack,
    resolveConflictKeepDraft,
    resolveConflictApplyNew,
    startNewTrip: resetToFreshPlanner,
    discardDraft: resetToFreshPlanner,
    selectDiscoveryRecommendation,
    dismissDiscovery,
    submitRequest,
    retryActiveJob,
    dismissActiveJob,
  };
}
