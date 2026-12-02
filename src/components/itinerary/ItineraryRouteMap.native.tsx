import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { Maximize2, Minimize2, MapPin, AlertCircle } from "lucide-react-native";
import type { ItineraryRouteMapProps } from "./mapTypes";
import type { GeoPoint } from "../../types/aiItinerary";
import { useTheme } from "../../theme";

/**
 * Native iOS & Android interactive route map backed by react-native-maps.
 */
export default function ItineraryRouteMap({
  waypoints,
  segments,
  attributionText,
  selectedDayNumber,
  selectedWaypoint,
  onSelectWaypoint,
}: ItineraryRouteMapProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const inlineMapRef = useRef<MapView | null>(null);
  const fullMapRef = useRef<MapView | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const visibleSegments = useMemo(
    () =>
      selectedDayNumber === null
        ? segments
        : segments.filter((s) => s.dayNumber === selectedDayNumber),
    [segments, selectedDayNumber]
  );

  const coordWaypoints = useMemo(() => {
    const base = waypoints.filter(
      (w): w is typeof w & { latitude: number; longitude: number } =>
        w.latitude !== null && w.longitude !== null
    );
    if (selectedDayNumber === null || visibleSegments.length === 0) {
      return base;
    }
    const segIds = new Set(
      visibleSegments.flatMap((s) => [s.fromInternalId, s.toInternalId])
    );
    const filtered = base.filter((w) => segIds.has(w.internalId));
    return filtered.length > 0 ? filtered : base;
  }, [waypoints, visibleSegments, selectedDayNumber]);

  const allFitCoords: GeoPoint[] = useMemo(() => {
    const pts: GeoPoint[] = coordWaypoints.map((w) => ({
      latitude: w.latitude,
      longitude: w.longitude,
    }));
    for (const seg of visibleSegments) {
      for (const p of seg.polylinePoints) {
        pts.push(p);
      }
    }
    return pts;
  }, [coordWaypoints, visibleSegments]);

  useEffect(() => {
    const ref = isFullscreen ? fullMapRef.current : inlineMapRef.current;
    if (ref && allFitCoords.length > 0) {
      const timer = setTimeout(() => {
        ref.fitToCoordinates(allFitCoords, {
          edgePadding: { top: 44, right: 44, bottom: 44, left: 44 },
          animated: true,
        });
      }, 250);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [allFitCoords, isFullscreen]);

  const initialRegion = coordWaypoints[0]
    ? {
        latitude: coordWaypoints[0].latitude,
        longitude: coordWaypoints[0].longitude,
        latitudeDelta: 1.8,
        longitudeDelta: 1.8,
      }
    : {
        latitude: 28.6139,
        longitude: 77.209,
        latitudeDelta: 6,
        longitudeDelta: 6,
      };

  const renderMapSurface = (
    ref: React.RefObject<MapView | null>,
    fullscreen: boolean
  ) => (
    <View
      style={[
        fullscreen ? styles.fullMapWrap : styles.inlineMapWrap,
        {
          borderRadius: fullscreen ? 0 : radius.card,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
      ]}
    >
      {coordWaypoints.length === 0 || mapError ? (
        <View style={styles.emptyFallback}>
          <AlertCircle size={sizes.icon.md} color={colors.warning} />
          <Text
            style={[
              typography.caption,
              {
                color: colors.textSecondary,
                textAlign: "center",
                marginTop: 6,
                paddingHorizontal: spacing.md,
              },
            ]}
          >
            {mapError ||
              "Verified coordinates are unavailable for this trip's stops."}
          </Text>
        </View>
      ) : (
        <MapView
          ref={ref}
          provider={PROVIDER_DEFAULT}
          style={StyleSheet.absoluteFill}
          initialRegion={initialRegion}
          showsUserLocation={false}
          showsMyLocationButton={false}
          onMapReady={() => setMapError(null)}
        >
          {coordWaypoints.map((wp, idx) => {
            const isOrigin = idx === 0;
            const isEnd =
              idx === coordWaypoints.length - 1 && coordWaypoints.length > 1;
            const pinColor = isOrigin
              ? colors.primary
              : isEnd
                ? colors.accent
                : colors.secondary;
            return (
              <Marker
                key={wp.internalId}
                coordinate={{
                  latitude: wp.latitude,
                  longitude: wp.longitude,
                }}
                title={`${idx + 1}. ${wp.displayName}`}
                description={wp.verificationStatus}
                pinColor={pinColor}
                onPress={() => onSelectWaypoint(wp)}
              />
            );
          })}

          {visibleSegments.map((seg) =>
            seg.polylinePoints.length >= 2 ? (
              <Polyline
                key={seg.id}
                coordinates={seg.polylinePoints}
                strokeColor={colors.primary}
                strokeWidth={3.5}
              />
            ) : null
          )}
        </MapView>
      )}

      {/* Minimal Top-Right Fullscreen Toggle */}
      <TouchableOpacity
        onPress={() => setIsFullscreen((v) => !v)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={
          fullscreen ? "Exit full screen map" : "Expand map full screen"
        }
        style={[
          styles.fullscreenBtn,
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

      {/* Selected Marker Info Overlay */}
      {selectedWaypoint && (
        <View
          style={[
            styles.markerOverlay,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.sm,
            },
          ]}
        >
          <View style={styles.markerHeader}>
            <MapPin size={sizes.icon.xs + 2} color={colors.primary} />
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, flex: 1 },
              ]}
              numberOfLines={1}
            >
              {selectedWaypoint.displayName}
            </Text>
            <TouchableOpacity
              onPress={() => onSelectWaypoint(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss selected marker"
            >
              <Text style={[typography.caption, { color: colors.primary }]}>
                Close
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Status: {selectedWaypoint.verificationStatus.replace(/_/g, " ")} ·{" "}
            {selectedWaypoint.dataSource}
          </Text>
        </View>
      )}

      {/* Compact Provider Attribution */}
      <View
        style={[
          styles.attributionPill,
          {
            backgroundColor: "rgba(255,255,255,0.9)",
            borderRadius: radius.xs,
          },
        ]}
      >
        <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 10 }]}>
          {attributionText}
        </Text>
      </View>
    </View>
  );

  return (
    <>
      {renderMapSurface(inlineMapRef, false)}

      <Modal
        visible={isFullscreen}
        animationType="slide"
        onRequestClose={() => setIsFullscreen(false)}
      >
        <SafeAreaView
          style={[styles.fullModalRoot, { backgroundColor: colors.background }]}
          edges={["top", "bottom"]}
        >
          {renderMapSurface(fullMapRef, true)}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  inlineMapWrap: {
    height: 240,
    borderWidth: 1,
    overflow: "hidden",
    position: "relative",
  },
  fullModalRoot: {
    flex: 1,
  },
  fullMapWrap: {
    flex: 1,
    position: "relative",
  },
  emptyFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  fullscreenBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  markerOverlay: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 28,
    borderWidth: 1,
    gap: 2,
  },
  markerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  attributionPill: {
    position: "absolute",
    left: 8,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
