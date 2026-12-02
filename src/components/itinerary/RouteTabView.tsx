import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  StyleSheet,
} from "react-native";
import {
  Navigation,
  Sparkles,
  ExternalLink,
  AlertTriangle,
  MapPin,
  ArrowUp,
  ArrowDown,
  Compass,
  Clock,
  CheckCircle2,
  ListChecks,
} from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import ItineraryRouteMap from "./ItineraryRouteMap";
import RouteOptimizationModal from "./RouteOptimizationModal";
import NearbyAttractionsModal from "./NearbyAttractionsModal";
import { RouteService } from "../../services/routeService";
import { OfflineStorageService } from "../../services/offlineStorageService";
import type {
  AssistantModificationContext,
  ItineraryRouteDTO,
  NearbyAttraction,
  ResolvedLocation,
  RouteOptimizationProposal,
  StoredItineraryDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import { buildExternalNavigationLinks } from "../../utils/externalNavigation";
import {
  formatDurationMinutes,
  formatTransportModeLabel,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface RouteTabViewProps {
  record: StoredItineraryDTO;
  user?: AuthUser | null;
  offlineRouteSnapshot?: ItineraryRouteDTO | null;
  isOfflineMode?: boolean;
  onItineraryUpdated?: (updated: StoredItineraryDTO) => void;
  onOpenAssistant?: (context: AssistantModificationContext) => void;
}

function formatDistanceKm(meters: number | null): string {
  if (meters === null || meters === undefined) return "Unavailable";
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatSecondsDuration(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "Unavailable";
  return formatDurationMinutes(Math.round(seconds / 60)) || "0 min";
}

export default function RouteTabView({
  record,
  user = null,
  offlineRouteSnapshot = null,
  isOfflineMode = false,
  onItineraryUpdated,
  onOpenAssistant,
}: RouteTabViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { itinerary } = record;

  const [routeData, setRouteData] = useState<ItineraryRouteDTO | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState<boolean>(true);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [selectedDayFilter, setSelectedDayFilter] = useState<number | null>(
    null
  );
  const [selectedWaypoint, setSelectedWaypoint] =
    useState<ResolvedLocation | null>(null);

  const [isReordering, setIsReordering] = useState(false);
  const [draftDestOrder, setDraftDestOrder] = useState<string[]>(
    itinerary.destinationSequence
  );

  const [optProposal, setOptProposal] =
    useState<RouteOptimizationProposal | null>(null);
  const [manualPreview, setManualPreview] = useState<{
    originalOrder: string[];
    proposedOrder: string[];
    feasible: boolean;
    warnings: string[];
  } | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [showNearby, setShowNearby] = useState(false);
  const [nearbyTargetLabel, setNearbyTargetLabel] = useState("");
  const [nearbyItems, setNearbyItems] = useState<NearbyAttraction[]>([]);
  const [nearbyNote, setNearbyNote] = useState<string | null>(null);
  const [isLoadingNearby, setIsLoadingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const [showNavLegs, setShowNavLegs] = useState(false);

  useEffect(() => {
    let active = true;
    if (isOfflineMode && offlineRouteSnapshot) {
      Promise.resolve(offlineRouteSnapshot).then((snap) => {
        if (!active) return;
        setRouteData(snap);
        setRouteError(null);
        setIsLoadingRoute(false);
      });
      return () => {
        active = false;
      };
    }

    RouteService.getItineraryRoute(record.id, user)
      .then((res) => {
        if (active) {
          setRouteData(res);
          setRouteError(null);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        const offlinePkg = await OfflineStorageService.getDownloadedTrip(
          record.id,
          user
        ).catch(() => null);
        if (active && offlinePkg?.pkg.route) {
          setRouteData(offlinePkg.pkg.route);
          setRouteError(null);
        } else if (active) {
          setRouteError(
            err instanceof Error ? err.message : "Unable to load verified route."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingRoute(false);
      });

    return () => {
      active = false;
    };
  }, [isOfflineMode, offlineRouteSnapshot, record.id, record.itineraryVersion, user]);

  const handleOptimizePress = async () => {
    setIsOptimizing(true);
    setActionMessage(null);
    setManualPreview(null);
    try {
      const proposal = await RouteService.optimizeRoute(record.id, [], user);
      setOptProposal(proposal);
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to generate optimization preview."
      );
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleValidateManualOrder = async () => {
    setIsOptimizing(true);
    setActionMessage(null);
    setOptProposal(null);
    try {
      const check = await RouteService.validateReorder(
        record.id,
        draftDestOrder,
        user
      );
      if (!check.validReorder) {
        setActionMessage(check.reorderReason || "Invalid stop order.");
        return;
      }
      setManualPreview({
        originalOrder: itinerary.destinationSequence,
        proposedOrder: draftDestOrder,
        feasible: check.feasibility?.feasible ?? true,
        warnings:
          check.feasibility?.issues.map((i) => i.message) ?? [],
      });
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to validate stop order."
      );
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleApplyRouteChange = async () => {
    setIsApplying(true);
    setActionMessage(null);
    try {
      const payload = optProposal
        ? {
            proposalId: optProposal.proposalId,
            expectedVersion: record.itineraryVersion,
          }
        : {
            orderedDestinations: manualPreview!.proposedOrder,
            expectedVersion: record.itineraryVersion,
          };

      const res = await RouteService.applyRouteChange(record.id, payload, user);
      setRouteData(res.route);
      setDraftDestOrder(res.itineraryRecord.itinerary.destinationSequence);
      setOptProposal(null);
      setManualPreview(null);
      setIsReordering(false);
      onItineraryUpdated?.(res.itineraryRecord);
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to apply route update."
      );
    } finally {
      setIsApplying(false);
    }
  };

  const handleOpenExternalNav = async () => {
    if (!routeData) return;
    const links = buildExternalNavigationLinks(
      routeData.waypoints,
      routeData.mode
    );
    if (links.length === 0) {
      setActionMessage("Not enough stops available to open external navigation.");
      return;
    }
    if (links.length === 1) {
      await Linking.openURL(links[0].url).catch(() => {
        setActionMessage("Unable to launch maps application on this device.");
      });
      return;
    }
    setShowNavLegs((v) => !v);
  };

  const handleDiscoverNearby = async () => {
    const target =
      selectedWaypoint &&
      selectedWaypoint.latitude !== null &&
      selectedWaypoint.longitude !== null
        ? selectedWaypoint
        : routeData?.waypoints.find(
            (w) =>
              w.category === "destination" &&
              w.latitude !== null &&
              w.longitude !== null
          ) ??
          routeData?.waypoints.find(
            (w) => w.latitude !== null && w.longitude !== null
          );

    if (!target || target.latitude === null || target.longitude === null) {
      setActionMessage(
        "Select or verify a destination with coordinates to explore nearby places."
      );
      return;
    }

    setNearbyTargetLabel(target.displayName.split(",")[0]);
    setShowNearby(true);
    setIsLoadingNearby(true);
    setNearbyError(null);
    try {
      const res = await RouteService.discoverNearbyAttractions(
        target.latitude,
        target.longitude,
        record.tripRequest?.preferences?.interests ?? [],
        15000,
        user
      );
      setNearbyItems(res.attractions);
      setNearbyNote(res.note);
    } catch (err) {
      setNearbyError(
        err instanceof Error ? err.message : "Unable to load nearby attractions."
      );
    } finally {
      setIsLoadingNearby(false);
    }
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draftDestOrder.length) return;
    const copy = [...draftDestOrder];
    const [removed] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, removed);
    setDraftDestOrder(copy);
  };

  const activeDaySummary =
    selectedDayFilter !== null && routeData
      ? routeData.daySummaries.find((d) => d.dayNumber === selectedDayFilter)
      : null;

  const displayedDistance = activeDaySummary
    ? activeDaySummary.totalDistanceMeters
    : routeData?.totalDistanceMeters ?? null;
  const displayedDriving = activeDaySummary
    ? activeDaySummary.drivingDurationSeconds
    : routeData?.totalDrivingSeconds ?? null;
  const displayedTotalJourney = activeDaySummary
    ? activeDaySummary.totalJourneyDurationSeconds
    : routeData?.totalJourneySeconds ?? null;

  const navLinks = routeData
    ? buildExternalNavigationLinks(routeData.waypoints, routeData.mode)
    : [];

  return (
    <View style={{ gap: spacing.md }}>
      {isLoadingRoute ? (
        <SurfaceCard style={{ alignItems: "center", paddingVertical: spacing.lg }}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
          >
            Verifying route & geographical waypoints...
          </Text>
        </SurfaceCard>
      ) : routeError || !routeData ? (
        <SurfaceCard style={{ gap: spacing.xs }}>
          <Text style={[typography.label, { color: colors.error }]}>
            Route Verification Unavailable
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {routeError || "Unable to load route data."}
          </Text>
        </SurfaceCard>
      ) : (
        <>
          {/* Complete Journey vs Day Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.xs }}
          >
            <TouchableOpacity
              onPress={() => setSelectedDayFilter(null)}
              activeOpacity={0.75}
              style={[
                styles.filterPill,
                {
                  minHeight: sizes.touchTargetMin - 6,
                  backgroundColor:
                    selectedDayFilter === null ? colors.primary : colors.surface,
                  borderColor:
                    selectedDayFilter === null ? colors.primary : colors.border,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      selectedDayFilter === null
                        ? colors.onPrimary
                        : colors.textPrimary,
                  },
                ]}
              >
                Complete Journey
              </Text>
            </TouchableOpacity>

            {itinerary.days.map((d) => {
              const selected = selectedDayFilter === d.dayNumber;
              return (
                <TouchableOpacity
                  key={`rf-${d.dayNumber}`}
                  onPress={() => setSelectedDayFilter(d.dayNumber)}
                  activeOpacity={0.75}
                  style={[
                    styles.filterPill,
                    {
                      minHeight: sizes.touchTargetMin - 6,
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: selected ? colors.onPrimary : colors.textPrimary },
                    ]}
                  >
                    Day {d.dayNumber}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Interactive Map (Platform-Safe Native vs Web) */}
          <ItineraryRouteMap
            waypoints={routeData.waypoints}
            segments={routeData.segments}
            attributionText={routeData.attributionText}
            selectedDayNumber={selectedDayFilter}
            selectedWaypoint={selectedWaypoint}
            onSelectWaypoint={setSelectedWaypoint}
          />

          {/* Compact Route Metrics Strip */}
          <View style={[styles.metricsGrid, { gap: spacing.xs }]}>
            <SurfaceCard style={styles.metricTile}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Distance
              </Text>
              <Text
                style={[
                  typography.label,
                  { color: colors.textPrimary, marginTop: 2 },
                ]}
              >
                {formatDistanceKm(displayedDistance)}
              </Text>
            </SurfaceCard>

            <SurfaceCard style={styles.metricTile}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Driving Time
              </Text>
              <Text
                style={[
                  typography.label,
                  { color: colors.textPrimary, marginTop: 2 },
                ]}
              >
                {formatSecondsDuration(displayedDriving)}
              </Text>
            </SurfaceCard>

            <SurfaceCard style={styles.metricTile}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Stops
              </Text>
              <Text
                style={[
                  typography.label,
                  { color: colors.textPrimary, marginTop: 2 },
                ]}
              >
                {routeData.waypoints.length}
              </Text>
            </SurfaceCard>
          </View>

          <SurfaceCard style={{ gap: spacing.xs }}>
            <View style={[styles.inlineRow, { gap: spacing.xs }]}>
              <Clock size={sizes.icon.xs + 2} color={colors.secondary} />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Mode: {formatTransportModeLabel(record)} ·{" "}
                {displayedTotalJourney !== null
                  ? `Total journey (incl. activities & breaks): ${formatSecondsDuration(
                      displayedTotalJourney
                    )}`
                  : `Scheduled activities & rest buffer: ${formatSecondsDuration(
                      activeDaySummary
                        ? activeDaySummary.activityAndRestDurationSeconds
                        : routeData.totalActivityAndRestSeconds
                    )}`}
              </Text>
            </View>
          </SurfaceCard>

          {/* Feasibility & Limitations */}
          {(routeData.feasibility.issues.length > 0 ||
            routeData.limitations.length > 0) && (
            <SurfaceCard style={{ gap: spacing.xs }}>
              <View style={[styles.inlineRow, { gap: spacing.xs }]}>
                <AlertTriangle size={sizes.icon.sm} color={colors.warning} />
                <Text style={[typography.label, { color: colors.warning }]}>
                  Feasibility & Route Notes
                </Text>
              </View>

              {routeData.feasibility.issues.map((issue, idx) => (
                <Text
                  key={`iss-${idx}`}
                  style={[typography.caption, { color: colors.textPrimary }]}
                >
                  • {issue.message}
                  {issue.recommendation ? ` (${issue.recommendation})` : ""}
                </Text>
              ))}

              {routeData.limitations.map((lim, idx) => (
                <Text
                  key={`lim-${idx}`}
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  • {lim}
                </Text>
              ))}

              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {routeData.feasibility.safetyDisclaimer}
              </Text>
            </SurfaceCard>
          )}

          {/* Action Feedback */}
          {actionMessage && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: colors.infoSoft,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textPrimary }]}>
                {actionMessage}
              </Text>
            </View>
          )}

          {isOfflineMode && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: colors.warningSoft,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              <Text style={[typography.caption, { color: colors.warning }]}>
                Offline mode: showing cached route summary. Live route
                optimization, nearby discovery, and real-time traffic are disabled
                without internet.
              </Text>
            </View>
          )}

          {/* Route Actions Bar */}
          <View style={[styles.actionsGrid, { gap: spacing.xs }]}>
            <AppButton
              title={isOptimizing ? "Analyzing..." : "Optimize Route"}
              variant="primary"
              disabled={isOptimizing || isOfflineMode}
              onPress={handleOptimizePress}
              iconLeft={
                <Sparkles size={sizes.icon.xs + 2} color={colors.onPrimary} />
              }
              style={{ flex: 1 }}
            />
            <AppButton
              title="Open in Maps"
              variant="secondary"
              onPress={handleOpenExternalNav}
              iconLeft={
                <ExternalLink size={sizes.icon.xs + 2} color={colors.primary} />
              }
              style={{ flex: 1 }}
            />
          </View>

          <View style={[styles.actionsGrid, { gap: spacing.xs }]}>
            <AppButton
              title={isReordering ? "Cancel Reorder" : "Reorder Stops"}
              variant="outline"
              disabled={isOfflineMode}
              onPress={() => {
                setDraftDestOrder(itinerary.destinationSequence);
                setIsReordering((v) => !v);
                setActionMessage(null);
              }}
              iconLeft={
                <ListChecks size={sizes.icon.xs + 2} color={colors.primary} />
              }
              style={{ flex: 1 }}
            />
            <AppButton
              title="Nearby Places"
              variant="outline"
              disabled={isOfflineMode}
              onPress={handleDiscoverNearby}
              iconLeft={
                <Compass size={sizes.icon.xs + 2} color={colors.secondary} />
              }
              style={{ flex: 1 }}
            />
          </View>

          {onOpenAssistant && !isOfflineMode && (
            <AppButton
              title="Ask RoamAI to Adjust Route"
              variant="ai"
              onPress={() =>
                onOpenAssistant({
                  entrySource: "route",
                  selectedDayNumber: selectedDayFilter,
                })
              }
              iconLeft={
                <Sparkles size={sizes.icon.xs + 2} color={colors.onAI} />
              }
            />
          )}

          {/* Multi-Segment External Navigation Links when >10 waypoints */}
          {showNavLegs && navLinks.length > 1 && (
            <SurfaceCard style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Select Route Segment for Maps App
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Route exceeds single-link waypoint limit; open each leg individually:
              </Text>
              {navLinks.map((leg) => (
                <TouchableOpacity
                  key={leg.id}
                  onPress={() => Linking.openURL(leg.url)}
                  style={[
                    styles.legLinkRow,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      minHeight: sizes.touchTargetMin,
                      paddingHorizontal: spacing.sm,
                    },
                  ]}
                >
                  <Navigation size={sizes.icon.xs} color={colors.primary} />
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.primary, flex: 1 },
                    ]}
                  >
                    {leg.label}
                  </Text>
                  <ExternalLink size={sizes.icon.xs} color={colors.primary} />
                </TouchableOpacity>
              ))}
            </SurfaceCard>
          )}

          {/* Manual Destination Reordering Panel */}
          {isReordering && (
            <SurfaceCard style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Reorder Intermediate Stops
              </Text>
              {draftDestOrder.map((stopName, idx) => (
                <View
                  key={`reorder-${stopName}-${idx}`}
                  style={[
                    styles.reorderRow,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.body,
                      { color: colors.textPrimary, flex: 1 },
                    ]}
                  >
                    {idx + 1}. {stopName}
                  </Text>
                  <TouchableOpacity
                    onPress={() => moveStop(idx, -1)}
                    disabled={idx === 0}
                    style={[
                      styles.arrowBtn,
                      {
                        minWidth: sizes.touchTargetMin,
                        minHeight: sizes.touchTargetMin,
                        opacity: idx === 0 ? 0.35 : 1,
                      },
                    ]}
                  >
                    <ArrowUp size={sizes.icon.sm} color={colors.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => moveStop(idx, 1)}
                    disabled={idx === draftDestOrder.length - 1}
                    style={[
                      styles.arrowBtn,
                      {
                        minWidth: sizes.touchTargetMin,
                        minHeight: sizes.touchTargetMin,
                        opacity: idx === draftDestOrder.length - 1 ? 0.35 : 1,
                      },
                    ]}
                  >
                    <ArrowDown size={sizes.icon.sm} color={colors.textPrimary} />
                  </TouchableOpacity>
                </View>
              ))}
              <AppButton
                title={isOptimizing ? "Validating..." : "Validate & Preview Order"}
                variant="primary"
                disabled={isOptimizing}
                onPress={handleValidateManualOrder}
                iconLeft={
                  <CheckCircle2 size={sizes.icon.xs + 2} color={colors.onPrimary} />
                }
              />
            </SurfaceCard>
          )}

          {/* Ordered Destination & Segment Timeline */}
          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Ordered Waypoints & Legs
            </Text>

            {routeData.waypoints.map((wp, idx) => {
              const legOut = routeData.segments[idx];
              return (
                <View
                  key={`${wp.internalId}-${idx}`}
                  style={[
                    styles.wpRow,
                    {
                      borderBottomColor: colors.divider,
                      paddingBottom:
                        idx === routeData.waypoints.length - 1 ? 0 : spacing.xs,
                      borderBottomWidth:
                        idx === routeData.waypoints.length - 1 ? 0 : 1,
                    },
                  ]}
                >
                  <View style={styles.wpTitleRow}>
                    <MapPin size={sizes.icon.xs + 2} color={colors.secondary} />
                    <Text
                      style={[
                        typography.label,
                        { color: colors.textPrimary, flex: 1 },
                      ]}
                    >
                      {idx + 1}. {wp.displayName}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      {wp.verificationStatus.replace(/_/g, " ")}
                    </Text>
                  </View>

                  {legOut && (
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.textSecondary, marginLeft: 20 },
                      ]}
                    >
                      Next leg:{" "}
                      {legOut.distanceMeters !== null
                        ? `${formatDistanceKm(legOut.distanceMeters)} · ${formatSecondsDuration(
                            legOut.durationSeconds
                          )}`
                        : legOut.verificationStatus.replace(/_/g, " ")}
                    </Text>
                  )}
                </View>
              );
            })}
          </SurfaceCard>
        </>
      )}

      <RouteOptimizationModal
        visible={Boolean(optProposal || manualPreview)}
        proposal={optProposal}
        manualPreview={manualPreview}
        isApplying={isApplying}
        onClose={() => {
          setOptProposal(null);
          setManualPreview(null);
        }}
        onApproveApply={handleApplyRouteChange}
      />

      <NearbyAttractionsModal
        visible={showNearby}
        destinationLabel={nearbyTargetLabel}
        attractions={nearbyItems}
        note={nearbyNote}
        isLoading={isLoadingNearby}
        error={nearbyError}
        onClose={() => setShowNearby(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  filterPill: {
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  metricsGrid: {
    flexDirection: "row",
  },
  metricTile: {
    flex: 1,
    padding: 12,
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  feedbackBox: {},
  actionsGrid: {
    flexDirection: "row",
  },
  legLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  reorderRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  arrowBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  wpRow: {
    gap: 4,
  },
  wpTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
