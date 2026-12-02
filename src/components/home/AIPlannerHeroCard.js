import React, { useState } from "react";
import { View, Text, Image, StyleSheet } from "react-native";
import { Sparkles, ArrowRight, Compass } from "lucide-react-native";
import AppButton from "../AppButton";
import { DESTINATION_IMAGES } from "../../constants/media";
import { useTheme } from "../../theme";

/**
 * Primary focal hero card on Home introducing the AI itinerary planner.
 */
export default function AIPlannerHeroCard({ onPlanTripPress }) {
  const { colors, typography, spacing, radius, shadows, sizes } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.primary,
          borderRadius: radius.card,
        },
        shadows.md,
      ]}
    >
      {/* Travel Landscape Image with graceful fallback */}
      <View
        style={[
          styles.imageContainer,
          { backgroundColor: colors.primaryPressed },
        ]}
      >
        {imageFailed ? (
          <View style={styles.fallbackBanner}>
            <Compass size={sizes.icon.xl} color={colors.onPrimary} />
          </View>
        ) : (
          <Image
            source={{ uri: DESTINATION_IMAGES.coastalEscape }}
            style={styles.image}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
            accessibilityLabel="Coastal travel landscape"
          />
        )}
      </View>

      {/* Deep Ocean Body & Warm Amber CTA */}
      <View style={{ padding: spacing.lg }}>
        <View
          style={[
            styles.aiLabelPill,
            {
              backgroundColor: colors.aiSoft,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.sm - 2,
              paddingVertical: spacing.xxs,
              marginBottom: spacing.xs + 2,
            },
          ]}
        >
          <Sparkles size={sizes.icon.xs} color={colors.ai} />
          <Text style={[typography.caption, { color: colors.ai }]}>
            Your AI travel companion
          </Text>
        </View>

        <Text style={[typography.h1, { color: colors.onPrimary }]}>
          Dream it. Plan it. Explore it.
        </Text>

        <Text
          style={[
            typography.body,
            {
              color: colors.primarySoft,
              marginTop: spacing.xs,
            },
          ]}
        >
          Personalized itineraries for your interests, budget and travel style.
        </Text>

        <AppButton
          title="Plan my trip"
          variant="accent"
          onPress={onPlanTripPress}
          iconRight={
            <ArrowRight size={sizes.icon.md - 2} color={colors.onAccent} />
          }
          style={{ marginTop: spacing.md }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
  },
  imageContainer: {
    width: "100%",
    height: 148,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  fallbackBanner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  aiLabelPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
});
