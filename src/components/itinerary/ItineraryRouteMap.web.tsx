import React, { useState } from "react";
import { View, Text, TouchableOpacity, Modal, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MapPin, Maximize2, Minimize2, Compass } from "lucide-react-native";
import type { ItineraryRouteMapProps } from "./mapTypes";
import { useTheme } from "../../theme";

/**
 * Web-safe interactive route stop & coordinate preview (avoids bundling native-only
 * react-native-maps primitives in react-native-web).
 */
export default function ItineraryRouteMapWeb({
  waypoints,
  segments,
  attributionText,
  selectedDayNumber,
  selectedWaypoint,
  onSelectWaypoint,
}: ItineraryRouteMapProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const visibleSegments =
    selectedDayNumber === null
      ? segments
      : segments.filter((s) => s.dayNumber === selectedDayNumber);

  const hasVerifiedPolyline = visibleSegments.some(
    (s) => s.polylinePoints.length >= 2
  );

  const renderCanvas = (fullscreen: boolean) => (
    <View
      style={[
        fullscreen ? styles.fullBox : styles.inlineBox,
        {
          backgroundColor: colors.primarySoft,
          borderColor: colors.border,
          borderRadius: fullscreen ? 0 : radius.card,
          padding: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <Compass size={sizes.icon.sm} color={colors.primary} />
          <Text style={[typography.label, { color: colors.primary }]}>
            {hasVerifiedPolyline
              ? "Verified Route Waypoints"
              : "Geographical Stop Map (Web Preview)"}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => setIsFullscreen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={
            fullscreen ? "Exit full screen view" : "Expand full screen"
          }
          style={[
            styles.expandBtn,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.button,
              minWidth: sizes.touchTargetMin,
              minHeight: sizes.touchTargetMin,
            },
          ]}
        >
          {fullscreen ? (
            <Minimize2 size={sizes.icon.sm} color={colors.textPrimary} />
          ) : (
            <Maximize2 size={sizes.icon.sm} color={colors.textPrimary} />
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.pinsWrap}>
        {waypoints.map((wp, idx) => {
          const isSelected = selectedWaypoint?.internalId === wp.internalId;
          return (
            <TouchableOpacity
              key={wp.internalId}
              onPress={() => onSelectWaypoint(wp)}
              activeOpacity={0.75}
              style={[
                styles.pinChip,
                {
                  backgroundColor: isSelected ? colors.primary : colors.surface,
                  borderColor: isSelected ? colors.primary : colors.border,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <MapPin
                size={sizes.icon.xs}
                color={isSelected ? colors.onPrimary : colors.secondary}
              />
              <Text
                style={[
                  typography.caption,
                  { color: isSelected ? colors.onPrimary : colors.textPrimary },
                ]}
              >
                {idx + 1}. {wp.displayName.split(",")[0]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {selectedWaypoint && (
        <View
          style={[
            styles.detailCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.sm,
            },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {selectedWaypoint.displayName}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {selectedWaypoint.latitude !== null &&
            selectedWaypoint.longitude !== null
              ? `${selectedWaypoint.latitude.toFixed(4)}, ${selectedWaypoint.longitude.toFixed(4)}`
              : "Coordinates unverified"}{" "}
            · {selectedWaypoint.verificationStatus.replace(/_/g, " ")}
          </Text>
        </View>
      )}

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {attributionText}
      </Text>
    </View>
  );

  return (
    <>
      {renderCanvas(false)}
      <Modal
        visible={isFullscreen}
        animationType="slide"
        onRequestClose={() => setIsFullscreen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>{renderCanvas(true)}</SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  inlineBox: {
    borderWidth: 1,
    minHeight: 190,
    justifyContent: "space-between",
  },
  fullBox: {
    flex: 1,
    justifyContent: "flex-start",
  },
  modalSafe: {
    flex: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  expandBtn: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pinsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pinChip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
  },
  detailCard: {
    borderWidth: 1,
  },
});
