import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { AlertCircle, Compass } from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import AppButton from "../components/AppButton";
import ExploreSearchBar from "../components/explore/ExploreSearchBar";
import CategoryFilterRow from "../components/explore/CategoryFilterRow";
import AIDestinationFinderCard from "../components/explore/AIDestinationFinderCard";
import DestinationGridCard from "../components/explore/DestinationGridCard";
import ExploreFilterSheet from "../components/explore/ExploreFilterSheet";
import { useDestinations } from "../hooks/useDestinations";
import type { Destination } from "../types/destination";
import { useTheme } from "../theme";

interface ExploreScreenProps {
  onSelectDestination: (destination: Destination) => void;
  onOpenDiscovery: () => void;
}

type GridItem =
  | { kind: "destination"; data: Destination }
  | { kind: "spacer"; id: string };

/**
 * Minimal, decision-oriented Explore screen with search, category pills,
 * advanced filter bottom sheet, AI destination finder, and 2-column grid.
 */
export default function ExploreScreen({
  onSelectDestination,
  onOpenDiscovery,
}: ExploreScreenProps) {
  const { colors, typography, spacing, sizes } = useTheme();
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);

  const {
    filteredDestinations,
    loading,
    error,
    filters,
    activeAdvancedFilterCount,
    reload,
    setSearchQuery,
    setCategory,
    applyAdvancedFilters,
    resetAdvancedFilters,
    resetAllFilters,
  } = useDestinations();

  const hasAnyActiveFilter =
    Boolean(filters.searchQuery.trim()) ||
    filters.category !== "All" ||
    activeAdvancedFilterCount > 0;

  const gridItems = useMemo<GridItem[]>(() => {
    const items: GridItem[] = filteredDestinations.map((dest) => ({
      kind: "destination",
      data: dest,
    }));
    if (items.length % 2 === 1) {
      items.push({ kind: "spacer", id: "grid-trailing-spacer" });
    }
    return items;
  }, [filteredDestinations]);

  const advancedValues = useMemo(
    () => ({
      budgetTier: filters.budgetTier,
      durationBucket: filters.durationBucket,
      preferredMonth: filters.preferredMonth,
      region: filters.region,
    }),
    [
      filters.budgetTier,
      filters.durationBucket,
      filters.preferredMonth,
      filters.region,
    ]
  );

  const renderHeader = () => (
    <View style={{ gap: spacing.sm + 2, marginBottom: spacing.md }}>
      <ExploreSearchBar
        value={filters.searchQuery}
        onChangeText={setSearchQuery}
        onOpenFilters={() => setFilterSheetVisible(true)}
        activeFilterCount={activeAdvancedFilterCount}
      />

      <CategoryFilterRow
        selectedCategory={filters.category}
        onSelectCategory={setCategory}
      />

      <AIDestinationFinderCard onPress={onOpenDiscovery} />

      <View style={styles.resultsBar}>
        <Text style={[typography.label, { color: colors.textSecondary }]}>
          {filteredDestinations.length}{" "}
          {filteredDestinations.length === 1 ? "destination" : "destinations"}
        </Text>
        {hasAnyActiveFilter && (
          <TouchableOpacity
            onPress={resetAllFilters}
            activeOpacity={0.7}
            style={{ minHeight: sizes.touchTargetMin, justifyContent: "center" }}
          >
            <Text style={[typography.label, { color: colors.primary }]}>
              Clear all
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
          >
            Loading destinations...
          </Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateBox}>
          <AlertCircle size={sizes.icon.lg} color={colors.error} />
          <Text
            style={[
              typography.h3,
              { color: colors.textPrimary, marginTop: spacing.xs },
            ]}
          >
            Unable to load destinations
          </Text>
          <Text
            style={[
              typography.body,
              styles.stateSubtitle,
              { color: colors.textSecondary, marginTop: spacing.xxs },
            ]}
          >
            {error}
          </Text>
          <AppButton
            title="Retry"
            variant="primary"
            onPress={reload}
            style={{ marginTop: spacing.md }}
          />
        </View>
      );
    }

    return (
      <View style={styles.stateBox}>
        <Compass size={sizes.icon.xl} color={colors.textMuted} />
        <Text
          style={[
            typography.h3,
            { color: colors.textPrimary, marginTop: spacing.sm },
          ]}
        >
          No matching destinations
        </Text>
        <Text
          style={[
            typography.body,
            styles.stateSubtitle,
            { color: colors.textSecondary, marginTop: spacing.xxs },
          ]}
        >
          Try adjusting your search or clearing active filters.
        </Text>
        <AppButton
          title="Reset Filters"
          variant="outline"
          onPress={resetAllFilters}
          style={{ marginTop: spacing.md }}
        />
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Explore"
        subtitle="Find your next unforgettable journey."
      />

      <FlatList
        data={loading || error ? [] : gridItems}
        keyExtractor={(item) =>
          item.kind === "destination" ? item.data.id : item.id
        }
        numColumns={2}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={renderEmpty()}
        contentContainerStyle={{
          paddingHorizontal: spacing.screenPadding,
          paddingTop: spacing.md,
          paddingBottom: spacing.xl,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
          flexGrow: 1,
        }}
        columnWrapperStyle={{
          gap: spacing.sm,
          marginBottom: spacing.sm,
        }}
        renderItem={({ item }) => {
          if (item.kind === "spacer") {
            return <View style={styles.spacer} />;
          }
          return (
            <DestinationGridCard
              destination={item.data}
              onPress={onSelectDestination}
            />
          );
        }}
      />

      <ExploreFilterSheet
        visible={filterSheetVisible}
        initialValues={advancedValues}
        onClose={() => setFilterSheetVisible(false)}
        onApply={applyAdvancedFilters}
        onReset={resetAdvancedFilters}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  resultsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
  },
  spacer: {
    flex: 1,
  },
  stateBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  stateSubtitle: {
    textAlign: "center",
  },
});
