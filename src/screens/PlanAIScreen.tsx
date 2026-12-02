import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  BackHandler,
  StyleSheet,
} from "react-native";
import { AlertCircle, ArrowRight } from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import AppButton from "../components/AppButton";
import PlannerProgressHeader from "../components/plan/PlannerProgressHeader";
import DraftConflictBanner from "../components/plan/DraftConflictBanner";
import ConfirmDialog from "../components/plan/ConfirmDialog";
import DiscoveryResultsView from "../components/plan/DiscoveryResultsView";
import GenerationProgressView from "../components/plan/GenerationProgressView";
import ItinerarySuccessView from "../components/plan/ItinerarySuccessView";
import Step1Destination from "../components/plan/Step1Destination";
import Step2TravelDates from "../components/plan/Step2TravelDates";
import Step3Travellers from "../components/plan/Step3Travellers";
import Step4Transportation from "../components/plan/Step4Transportation";
import Step5Budget from "../components/plan/Step5Budget";
import Step6Preferences from "../components/plan/Step6Preferences";
import Step7Review from "../components/plan/Step7Review";
import { useTripPlanner } from "../hooks/useTripPlanner";
import type { StoredItineraryDTO } from "../types/aiItinerary";
import type { AuthUser, MainTabKey, PlanAIRouteParams } from "../types/navigation";
import type { TripDraftRecord } from "../types/tripPlanning";
import { useTheme } from "../theme";

interface PlanAIScreenProps {
  user?: AuthUser | null;
  initialParams?: PlanAIRouteParams;
  onNavigateTab: (tab: MainTabKey) => void;
  onDraftUpdated?: (draft: TripDraftRecord | null) => void;
  onOpenItinerary?: (record: StoredItineraryDTO) => void;
}

export default function PlanAIScreen({
  user,
  initialParams = {},
  onNavigateTab,
  onDraftUpdated,
  onOpenItinerary,
}: PlanAIScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [confirmMode, setConfirmMode] = useState<"new" | "discard" | null>(null);

  const {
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
    startNewTrip,
    discardDraft,
    selectDiscoveryRecommendation,
    dismissDiscovery,
    submitRequest,
    retryActiveJob,
    dismissActiveJob,
  } = useTripPlanner({ user, initialParams, onDraftUpdated });

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (confirmMode) {
          setConfirmMode(null);
          return true;
        }
        if (discoveryResult) {
          dismissDiscovery();
          return true;
        }
        if (!activeJob && !completedItinerary && currentStep > 1) {
          return goBack();
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [
    confirmMode,
    discoveryResult,
    dismissDiscovery,
    activeJob,
    completedItinerary,
    currentStep,
    goBack,
  ]);

  useEffect(() => {
    if (completedItinerary && onOpenItinerary) {
      const generatedRecord = completedItinerary;
      startNewTrip().catch(() => {});
      onOpenItinerary(generatedRecord);
    }
  }, [completedItinerary, onOpenItinerary, startNewTrip]);

  const handleConfirmAction = async () => {
    const mode = confirmMode;
    setConfirmMode(null);
    if (mode === "discard") {
      await discardDraft();
    } else if (mode === "new") {
      await startNewTrip();
    }
  };

  if (isLoadingDraft) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader
          title="Plan AI"
          subtitle="Loading your trip planning workspace..."
        />
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (completedItinerary) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader
          title="Plan AI"
          subtitle="Your itinerary is ready"
        />
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          <ItinerarySuccessView
            record={completedItinerary}
            onPlanAnother={startNewTrip}
            onGoToTrips={() => onNavigateTab("trips")}
          />
        </ScrollView>
      </View>
    );
  }

  if (activeJob) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader
          title="Plan AI"
          subtitle="Preparing your personalized trip"
        />
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          <GenerationProgressView
            job={activeJob}
            pollingError={pollingError}
            isRetrying={isSubmitting}
            onRetry={retryActiveJob}
            onBackToReview={dismissActiveJob}
          />
        </ScrollView>
      </View>
    );
  }

  if (discoveryResult) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader
          title="Plan AI"
          subtitle="Destination discovery results"
        />
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          <DiscoveryResultsView
            discovery={discoveryResult}
            onSelectRecommendation={selectDiscoveryRecommendation}
            onBackToPlanner={dismissDiscovery}
          />
        </ScrollView>
      </View>
    );
  }

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return <Step1Destination state={state} onChangeState={updateState} />;
      case 2:
        return <Step2TravelDates state={state} onChangeState={updateState} />;
      case 3:
        return <Step3Travellers state={state} onChangeState={updateState} />;
      case 4:
        return <Step4Transportation state={state} onChangeState={updateState} />;
      case 5:
        return <Step5Budget state={state} onChangeState={updateState} />;
      case 6:
        return <Step6Preferences state={state} onChangeState={updateState} />;
      case 7:
        return (
          <Step7Review
            state={state}
            isSubmitting={isSubmitting || isDiscovering}
            onEditStep={goToStep}
            onGenerate={submitRequest}
          />
        );
      default:
        return <Step1Destination state={state} onChangeState={updateState} />;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <PlannerProgressHeader
        currentStep={currentStep}
        hasSavedDraft={hasSavedDraft}
        onBack={goBack}
        onStartNewPress={() => setConfirmMode("new")}
        onDiscardPress={() => setConfirmMode("discard")}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            gap: spacing.md,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {pendingParamsConflict && (
            <DraftConflictBanner
              pendingParams={pendingParamsConflict}
              onKeepDraft={resolveConflictKeepDraft}
              onApplyNew={resolveConflictApplyNew}
            />
          )}

          {stepErrors.length > 0 && (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: colors.errorSoft,
                  borderColor: colors.error,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                  gap: spacing.xs,
                },
              ]}
            >
              <AlertCircle size={sizes.icon.sm} color={colors.error} />
              <View style={styles.errorTextCol}>
                {stepErrors.map((err) => (
                  <Text
                    key={err}
                    style={[typography.label, { color: colors.error }]}
                  >
                    {err}
                  </Text>
                ))}
              </View>
            </View>
          )}

          {renderStepContent()}
        </ScrollView>

        {currentStep < 7 && (
          <View
            style={[
              styles.bottomBar,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingHorizontal: spacing.screenPadding,
                paddingVertical: spacing.sm,
              },
            ]}
          >
            <View
              style={[
                styles.bottomBarInner,
                { maxWidth: sizes.contentMaxWidth, gap: spacing.sm },
              ]}
            >
              {currentStep > 1 && (
                <AppButton
                  title="Back"
                  variant="outline"
                  onPress={goBack}
                  style={styles.backBtn}
                />
              )}
              <AppButton
                title={currentStep === 6 ? "Review Trip" : "Continue"}
                variant="primary"
                onPress={goNext}
                iconRight={
                  <ArrowRight size={sizes.icon.sm} color={colors.onPrimary} />
                }
                style={styles.continueBtn}
              />
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmMode !== null}
        title={
          confirmMode === "discard" ? "Discard saved draft?" : "Start a new trip?"
        }
        message={
          confirmMode === "discard"
            ? "This will permanently delete your unfinished trip draft for this account."
            : "This will clear your current planning inputs and start from Step 1."
        }
        confirmLabel={confirmMode === "discard" ? "Discard Draft" : "Start New"}
        confirmVariant={confirmMode === "discard" ? "danger" : "primary"}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmMode(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderWidth: 1,
  },
  errorTextCol: {
    flex: 1,
    gap: 2,
  },
  bottomBar: {
    borderTopWidth: 1,
  },
  bottomBarInner: {
    flexDirection: "row",
    width: "100%",
    alignSelf: "center",
  },
  backBtn: {
    minWidth: 96,
  },
  continueBtn: {
    flex: 1,
  },
});
