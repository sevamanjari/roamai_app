import React from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { X, Compass, MapPin, PlusCircle } from "lucide-react-native";
import type { NearbyAttraction } from "../../types/aiItinerary";
import { useTheme } from "../../theme";

interface NearbyAttractionsModalProps {
  visible: boolean;
  destinationLabel: string;
  attractions: NearbyAttraction[];
  note: string | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}

export default function NearbyAttractionsModal({
  visible,
  destinationLabel,
  attractions,
  note,
  isLoading,
  error,
  onClose,
}: NearbyAttractionsModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                paddingHorizontal: spacing.screenPadding,
                paddingVertical: spacing.md,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Nearby Attractions
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Near {destinationLabel} · Suggestions only (not auto-added)
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close nearby attractions"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: spacing.screenPadding,
              gap: spacing.sm,
            }}
            showsVerticalScrollIndicator={false}
          >
            {isLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, marginTop: spacing.xs },
                  ]}
                >
                  Finding nearby attractions...
                </Text>
              </View>
            ) : error ? (
              <Text style={[typography.body, { color: colors.error }]}>
                {error}
              </Text>
            ) : attractions.length === 0 ? (
              <View style={styles.centerBox}>
                <Compass size={sizes.icon.md} color={colors.textMuted} />
                <Text
                  style={[
                    typography.body,
                    { color: colors.textSecondary, marginTop: spacing.xs },
                  ]}
                >
                  No nearby attractions found within range.
                </Text>
              </View>
            ) : (
              attractions.map((attr) => (
                <View
                  key={attr.externalPlaceId}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      padding: spacing.md,
                      gap: 4,
                    },
                  ]}
                >
                  <View style={styles.topRow}>
                    <View style={[styles.nameRow, { flex: 1 }]}>
                      <MapPin size={sizes.icon.xs + 2} color={colors.secondary} />
                      <Text
                        style={[typography.label, { color: colors.textPrimary, flex: 1 }]}
                      >
                        {attr.name}
                      </Text>
                    </View>
                    {attr.distanceMeters !== null && (
                      <Text style={[typography.caption, { color: colors.primary }]}>
                        {(attr.distanceMeters / 1000).toFixed(1)} km
                      </Text>
                    )}
                  </View>

                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {attr.category}
                    {attr.address ? ` · ${attr.address}` : ""}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {attr.verificationNote}
                  </Text>

                  {/* Disabled integration hook for upcoming AI itinerary editing */}
                  <View
                    style={[
                      styles.disabledAdd,
                      { opacity: 0.5, marginTop: 4, gap: 4 },
                    ]}
                  >
                    <PlusCircle size={sizes.icon.xs} color={colors.textMuted} />
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      Add to Itinerary via AI Editor (Coming Soon)
                    </Text>
                  </View>
                </View>
              ))
            )}

            {note && (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {note}
              </Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "86%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  centerBox: {
    paddingVertical: 28,
    alignItems: "center",
  },
  card: {
    borderWidth: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  disabledAdd: {
    flexDirection: "row",
    alignItems: "center",
  },
});
