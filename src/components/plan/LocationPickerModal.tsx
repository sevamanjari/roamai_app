import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Search, X, MapPin, Plus, Globe, CheckCircle2 } from "lucide-react-native";
import {
  LocationService,
  type LocationSuggestion,
} from "../../services/locationService";
import type { LocationStop } from "../../types/tripPlanning";
import { useTheme } from "../../theme";

interface LocationPickerModalProps {
  visible: boolean;
  title: string;
  scope: "all" | "destinations";
  onClose: () => void;
  onSelectLocation: (stop: LocationStop) => void;
}

/**
 * Searchable location picker with debounced provider autocomplete,
 * request cancellation, curated destination fallback, and manual entry.
 */
export default function LocationPickerModal({
  visible,
  title,
  scope,
  onClose,
  onSelectLocation,
}: LocationPickerModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [query, setQuery] = useState<string>("");
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [attributionText, setAttributionText] = useState<string | null>(null);
  const [countryFilter, setCountryFilter] = useState<"IN" | undefined>("IN");

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const trimmed = query.trim();

    if (trimmed.length === 1) {
      LocationService.searchLocations(trimmed, scope, countryFilter).then(
        (results) => {
          if (!controller.signal.aborted) {
            setSuggestions(results);
            setIsSearching(false);
            setStatusNotice("Type at least 2 characters for full place autocomplete.");
          }
        }
      );
      return () => controller.abort();
    }

    const delayMs = trimmed.length === 0 ? 0 : 320;
    const timer = setTimeout(() => {
      setIsSearching(true);
      LocationService.searchWithProvider(trimmed, {
        scope,
        countryCode: countryFilter,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          setSuggestions(res.suggestions);
          setStatusNotice(res.errorMessage ?? null);
          setAttributionText(
            res.usedFallback ? null : res.attributionText
          );
        })
        .catch(() => {
          // Ignore aborted requests cleanly
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, query, scope, countryFilter]);

  const handleClose = () => {
    setQuery("");
    setStatusNotice(null);
    onClose();
  };

  const handleSelectSuggestion = async (item: LocationSuggestion) => {
    const resolved = await LocationService.resolveCandidateCoordinates(item);
    onSelectLocation(LocationService.toLocationStop(resolved, true));
    handleClose();
  };

  const handleSelectManual = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    onSelectLocation(LocationService.createManualLocation(trimmed, true));
    handleClose();
  };

  const trimmedQuery = query.trim();
  const hasExactMatch = suggestions.some(
    (s) => s.name.toLowerCase() === trimmedQuery.toLowerCase()
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.surface,
              borderBottomColor: colors.border,
              paddingHorizontal: spacing.screenPadding,
              paddingVertical: spacing.sm,
            },
          ]}
        >
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            {title}
          </Text>
          <TouchableOpacity
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Close location picker"
            style={{
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={sizes.icon.md} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View
          style={{
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.md,
            paddingBottom: spacing.xs,
            gap: spacing.xs,
          }}
        >
          <View
            style={[
              styles.searchBox,
              {
                height: sizes.inputHeight,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
                paddingHorizontal: spacing.md - 2,
                gap: spacing.xs,
              },
            ]}
          >
            <Search size={sizes.icon.md - 2} color={colors.secondary} />
            <TextInput
              style={[
                styles.input,
                typography.body,
                { color: colors.textPrimary },
              ]}
              placeholder="Search city, destination, or type custom place..."
              placeholderTextColor={colors.textMuted}
              value={query}
              onChangeText={setQuery}
              autoFocus
              returnKeyType="done"
            />
            {isSearching && (
              <ActivityIndicator size="small" color={colors.primary} />
            )}
            {Boolean(query) && (
              <TouchableOpacity
                onPress={() => setQuery("")}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                style={{
                  width: sizes.touchTargetMin,
                  height: sizes.touchTargetMin,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={sizes.icon.sm} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Region scope toggle */}
          <View style={[styles.filterRow, { gap: spacing.xs }]}>
            <TouchableOpacity
              onPress={() => setCountryFilter("IN")}
              activeOpacity={0.75}
              style={[
                styles.scopeChip,
                {
                  backgroundColor:
                    countryFilter === "IN"
                      ? colors.secondarySoft
                      : colors.surface,
                  borderColor:
                    countryFilter === "IN" ? colors.secondary : colors.border,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      countryFilter === "IN"
                        ? colors.secondary
                        : colors.textSecondary,
                  },
                ]}
              >
                India Focus
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setCountryFilter(undefined)}
              activeOpacity={0.75}
              style={[
                styles.scopeChip,
                {
                  backgroundColor:
                    countryFilter === undefined
                      ? colors.primarySoft
                      : colors.surface,
                  borderColor:
                    countryFilter === undefined ? colors.primary : colors.border,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Globe
                size={sizes.icon.xs}
                color={
                  countryFilter === undefined
                    ? colors.primary
                    : colors.textSecondary
                }
              />
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      countryFilter === undefined
                        ? colors.primary
                        : colors.textSecondary,
                  },
                ]}
              >
                International
              </Text>
            </TouchableOpacity>
          </View>

          {statusNotice && (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {statusNotice}
            </Text>
          )}
        </View>

        <FlatList
          data={suggestions}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.xs,
            paddingBottom: spacing.xl,
            gap: spacing.xs,
          }}
          ListHeaderComponent={
            trimmedQuery && !hasExactMatch ? (
              <TouchableOpacity
                onPress={handleSelectManual}
                activeOpacity={0.75}
                style={[
                  styles.itemRow,
                  {
                    minHeight: sizes.touchTargetMin + 8,
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                    borderRadius: radius.md,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    marginBottom: spacing.xs,
                    gap: spacing.sm,
                  },
                ]}
              >
                <Plus size={sizes.icon.sm} color={colors.primary} />
                <View style={styles.itemTextCol}>
                  <Text style={[typography.label, { color: colors.primary }]}>
                    Use &ldquo;{trimmedQuery}&rdquo;
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    Custom location entry (coordinates verified on server when available)
                  </Text>
                </View>
              </TouchableOpacity>
            ) : undefined
          }
          ListEmptyComponent={
            !isSearching ? (
              <View style={styles.emptyWrap}>
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  No curated or provider matches found for &ldquo;{trimmedQuery}&rdquo;.
                </Text>
              </View>
            ) : undefined
          }
          ListFooterComponent={
            attributionText ? (
              <Text
                style={[
                  typography.caption,
                  {
                    color: colors.textMuted,
                    textAlign: "center",
                    marginTop: spacing.sm,
                  },
                ]}
              >
                {attributionText}
              </Text>
            ) : undefined
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => handleSelectSuggestion(item)}
              activeOpacity={0.75}
              style={[
                styles.itemRow,
                {
                  minHeight: sizes.touchTargetMin + 8,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  gap: spacing.sm,
                },
              ]}
            >
              <MapPin size={sizes.icon.sm} color={colors.secondary} />
              <View style={styles.itemTextCol}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  {item.name}
                </Text>
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  {[item.stateOrRegion, item.country].filter(Boolean).join(", ")}
                </Text>
              </View>
              {item.coordinates && (
                <CheckCircle2 size={sizes.icon.xs} color={colors.success} />
              )}
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  input: {
    flex: 1,
    height: "100%",
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  scopeChip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 4,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  itemTextCol: {
    flex: 1,
  },
  emptyWrap: {
    paddingVertical: 24,
    alignItems: "center",
  },
});
