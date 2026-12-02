import React from "react";
import { View, ScrollView, StyleSheet } from "react-native";
import HomeHeader from "../components/home/HomeHeader";
import AIPlannerHeroCard from "../components/home/AIPlannerHeroCard";
import DestinationFinderCard from "../components/home/DestinationFinderCard";
import QuickPlanRow from "../components/home/QuickPlanRow";
import ExistingTripCard from "../components/home/ExistingTripCard";
import { useTheme } from "../theme";

/**
 * Minimal, action-oriented Home screen centered on AI trip planning.
 *
 * @param {{
 *   user: import("../types/navigation").AuthUser;
 *   activeTrip?: import("../types/navigation").ExistingTripSummary | null;
 *   onNavigateTab: (tab: import("../types/navigation").MainTabKey) => void;
 *   onOpenPlanAI?: (params?: import("../types/navigation").PlanAIRouteParams) => void;
 *   onOpenItinerary?: (itineraryId: string, initialDayNumber?: number, initialTab?: "overview" | "itinerary" | "route" | "budget") => void;
 * }} props
 */
export default function HomeScreen({
  user,
  activeTrip = null,
  onNavigateTab,
  onOpenPlanAI,
  onOpenItinerary,
}) {
  const { colors, spacing, sizes } = useTheme();

  const handlePlanTrip = () => {
    if (onOpenPlanAI) {
      onOpenPlanAI({ mode: "planner" });
      return;
    }
    onNavigateTab("plan");
  };

  const handleDestinationDiscovery = () => {
    if (onOpenPlanAI) {
      onOpenPlanAI({ mode: "discovery" });
      return;
    }
    onNavigateTab("plan");
  };

  const handleSelectQuickPlan = (option) => {
    if (onOpenPlanAI) {
      onOpenPlanAI({ mode: "planner", preset: option.id, presetLabel: option.label });
      return;
    }
    onNavigateTab("plan");
  };

  const handleExistingTripPress = (trip, isUnfinished) => {
    if (isUnfinished && onOpenPlanAI) {
      onOpenPlanAI({ mode: "planner", tripId: trip.id, resumeDraft: true });
      return;
    }
    if (!isUnfinished && trip?.id && trip?.source === "itinerary" && onOpenItinerary) {
      onOpenItinerary(
        trip.id,
        trip.currentDayNumber,
        trip.status === "ongoing" ? "itinerary" : "overview"
      );
      return;
    }
    onNavigateTab("trips");
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <HomeHeader
        user={user}
        onProfilePress={() => onNavigateTab("profile")}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.xs,
            paddingBottom: spacing.lg,
            gap: spacing.md,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <AIPlannerHeroCard onPlanTripPress={handlePlanTrip} />

        <DestinationFinderCard onPress={handleDestinationDiscovery} />

        <QuickPlanRow onSelectOption={handleSelectQuickPlan} />

        <ExistingTripCard
          trip={activeTrip}
          onPress={handleExistingTripPress}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
});
