import React from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Clock,
  Wallet,
  Info,
  Sparkles,
} from "lucide-react-native";
import DestinationImage from "../components/explore/DestinationImage";
import ExploreClimateSection from "../components/weather/ExploreClimateSection";
import SurfaceCard from "../components/SurfaceCard";
import AppButton from "../components/AppButton";
import { formatDailyExpenseRange } from "../services/destinationService";
import type { Destination } from "../types/destination";
import type { AuthUser } from "../types/navigation";
import { useTheme } from "../theme";

interface DestinationDetailsScreenProps {
  destination: Destination;
  user?: AuthUser | null;
  onBack: () => void;
  onPlanTripHere: (destination: Destination) => void;
}

/**
 * Dedicated Destination Details view presenting practical decision context
 * and a primary CTA to launch Plan AI with the destination prefilled.
 */
export default function DestinationDetailsScreen({
  destination,
  user = null,
  onBack,
  onPlanTripHere,
}: DestinationDetailsScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      {/* Top Bar */}
      <View
        style={[
          styles.topBar,
          {
            minHeight: sizes.headerMinHeight,
            paddingHorizontal: spacing.sm,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Back to Explore"
          style={{
            width: sizes.touchTargetMin,
            height: sizes.touchTargetMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
        </TouchableOpacity>

        <Text
          style={[
            typography.h3,
            styles.topBarTitle,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {destination.name}
        </Text>

        <View style={{ width: sizes.touchTargetMin }} />
      </View>

      {/* Scrollable Body */}
      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          gap: spacing.md,
          maxWidth: sizes.contentMaxWidth,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        <DestinationImage
          uri={destination.coverImage}
          containerStyle={[
            styles.heroImage,
            { borderRadius: radius.card },
          ]}
          accessibilityLabel={`${destination.name} cover photograph`}
        />

        {/* Identity & Overview */}
        <View>
          <Text style={[typography.display, { color: colors.textPrimary }]}>
            {destination.name}
          </Text>
          <View
            style={[
              styles.locationRow,
              { marginTop: spacing.xxs, gap: spacing.xxs + 2 },
            ]}
          >
            <MapPin size={sizes.icon.sm} color={colors.secondary} />
            <Text style={[typography.bodyMedium, { color: colors.textSecondary }]}>
              {destination.stateOrRegion}, {destination.country}
            </Text>
          </View>
          <Text
            style={[
              typography.bodyLg,
              { color: colors.textSecondary, marginTop: spacing.sm },
            ]}
          >
            {destination.shortDescription}
          </Text>
        </View>

        {/* Key Practical Facts */}
        <SurfaceCard style={{ gap: spacing.sm + 2 }}>
          <View style={[styles.factRow, { gap: spacing.sm }]}>
            <View
              style={[
                styles.factIcon,
                {
                  borderRadius: radius.sm,
                  backgroundColor: colors.secondarySoft,
                },
              ]}
            >
              <Calendar size={sizes.icon.sm} color={colors.secondary} />
            </View>
            <View style={styles.factTextCol}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Recommended visit months
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {destination.recommendedMonths.join(", ")}
              </Text>
            </View>
          </View>

          <View style={[styles.factRow, { gap: spacing.sm }]}>
            <View
              style={[
                styles.factIcon,
                {
                  borderRadius: radius.sm,
                  backgroundColor: colors.primarySoft,
                },
              ]}
            >
              <Clock size={sizes.icon.sm} color={colors.primary} />
            </View>
            <View style={styles.factTextCol}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Recommended duration
              </Text>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {destination.recommendedDuration.label}
              </Text>
            </View>
          </View>

          {destination.estimatedDailyExpenses && (
            <View style={[styles.factRow, { gap: spacing.sm }]}>
              <View
                style={[
                  styles.factIcon,
                  {
                    borderRadius: radius.sm,
                    backgroundColor: colors.accentSoft,
                  },
                ]}
              >
                <Wallet size={sizes.icon.sm} color={colors.warning} />
              </View>
              <View style={styles.factTextCol}>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  Estimated daily destination expenses
                </Text>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  {formatDailyExpenseRange(destination.estimatedDailyExpenses)}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                >
                  {destination.estimatedDailyExpenses.note}
                </Text>
              </View>
            </View>
          )}
        </SurfaceCard>

        {/* Travel Interests */}
        <SurfaceCard>
          <Text
            style={[
              typography.h3,
              { color: colors.textPrimary, marginBottom: spacing.xs + 2 },
            ]}
          >
            Travel interests
          </Text>
          <View style={[styles.pillsWrap, { gap: spacing.xs }]}>
            {destination.categories.map((cat) => (
              <View
                key={cat}
                style={[
                  styles.interestPill,
                  {
                    backgroundColor: colors.secondarySoft,
                    borderRadius: radius.pill,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.xxs + 2,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.label,
                    { color: colors.secondaryAccessibleText },
                  ]}
                >
                  {cat}
                </Text>
              </View>
            ))}
          </View>
        </SurfaceCard>

        {/* Seasonal Climate Guidance */}
        <ExploreClimateSection
          locationName={destination.name}
          latitude={destination.coordinates?.latitude}
          longitude={destination.coordinates?.longitude}
          user={user}
        />

        {/* Major Attractions */}
        <SurfaceCard>
          <Text
            style={[
              typography.h3,
              { color: colors.textPrimary, marginBottom: spacing.xs + 2 },
            ]}
          >
            Major attractions
          </Text>
          <View style={{ gap: spacing.xs + 2 }}>
            {destination.majorAttractions.map((attraction) => (
              <View
                key={attraction}
                style={[styles.bulletRow, { gap: spacing.xs }]}
              >
                <MapPin
                  size={sizes.icon.xs}
                  color={colors.primary}
                  style={styles.bulletIcon}
                />
                <Text
                  style={[
                    typography.body,
                    styles.bulletText,
                    { color: colors.textPrimary },
                  ]}
                >
                  {attraction}
                </Text>
              </View>
            ))}
          </View>
        </SurfaceCard>

        {/* Essential Travel Considerations */}
        <SurfaceCard>
          <Text
            style={[
              typography.h3,
              { color: colors.textPrimary, marginBottom: spacing.xs + 2 },
            ]}
          >
            Essential travel considerations
          </Text>
          <View style={{ gap: spacing.xs + 2 }}>
            {destination.travelTips.map((tip) => (
              <View key={tip} style={[styles.bulletRow, { gap: spacing.xs }]}>
                <Info
                  size={sizes.icon.xs}
                  color={colors.info}
                  style={styles.bulletIcon}
                />
                <Text
                  style={[
                    typography.body,
                    styles.bulletText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {tip}
                </Text>
              </View>
            ))}
          </View>
        </SurfaceCard>
      </ScrollView>

      {/* Bottom Sticky CTA */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingVertical: spacing.sm + 2,
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
        ]}
      >
        <View
          style={{
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <AppButton
            title="Plan a trip here"
            variant="accent"
            size="lg"
            onPress={() => onPlanTripHere(destination)}
            iconLeft={<Sparkles size={sizes.icon.md - 2} color={colors.onAccent} />}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  topBarTitle: {
    flex: 1,
    textAlign: "center",
  },
  heroImage: {
    height: 210,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  factRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  factIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  factTextCol: {
    flex: 1,
  },
  pillsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  interestPill: {},
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  bulletIcon: {
    marginTop: 3,
  },
  bulletText: {
    flex: 1,
  },
  bottomBar: {
    borderTopWidth: 1,
  },
});
