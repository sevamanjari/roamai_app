import React, { useState } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import {
  X,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  RotateCcw,
} from "lucide-react-native";
import type {
  PackingUpdateOperation,
  StoredItineraryDTO,
  WeatherPackingSuggestionDTO,
} from "../../types/aiItinerary";
import {
  computePackingProgress,
  getEffectiveUserState,
} from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface PackingChecklistModalProps {
  visible: boolean;
  record: StoredItineraryDTO;
  weatherSuggestions?: WeatherPackingSuggestionDTO[];
  isUpdating?: boolean;
  onClose: () => void;
  onUpdatePacking: (operation: PackingUpdateOperation) => Promise<void>;
}

const CUSTOM_CATEGORIES = ["Personal", "Documents", "Gear", "Health"];

export default function PackingChecklistModal({
  visible,
  record,
  weatherSuggestions = [],
  isUpdating = false,
  onClose,
  onUpdatePacking,
}: PackingChecklistModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [newItemName, setNewItemName] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Personal");
  const [markEssential, setMarkEssential] = useState(false);

  const { itinerary } = record;
  const userState = getEffectiveUserState(record);
  const progress = computePackingProgress(itinerary, userState);

  const existingItemNames = new Set([
    ...itinerary.packingChecklist.map((e) => e.item.trim().toLowerCase()),
    ...userState.customPackingItems.map((e) => e.item.trim().toLowerCase()),
  ]);
  const pendingWeatherSuggestions = weatherSuggestions.filter(
    (s) => !existingItemNames.has(s.item.trim().toLowerCase())
  );

  const handleAddCustom = async () => {
    const trimmed = newItemName.trim();
    if (!trimmed) return;
    await onUpdatePacking({
      action: "addCustom",
      item: trimmed,
      category: selectedCategory,
      essential: markEssential,
    });
    setNewItemName("");
    setMarkEssential(false);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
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
                Packing Checklist
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {progress.packed} of {progress.total} packed ({progress.percent}%)
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => onUpdatePacking({ action: "resetAll" })}
              disabled={isUpdating || progress.packed === 0}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Reset packing checklist"
              style={[
                styles.resetButton,
                {
                  minHeight: sizes.touchTargetMin,
                  paddingHorizontal: spacing.xs,
                  opacity: progress.packed === 0 ? 0.45 : 1,
                },
              ]}
            >
              <RotateCcw size={sizes.icon.xs + 2} color={colors.primary} />
              <Text style={[typography.caption, { color: colors.primary }]}>
                Reset
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close packing checklist"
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
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* Add Custom Item */}
            <View
              style={[
                styles.addBox,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  padding: spacing.sm + 2,
                  gap: spacing.xs,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Add Custom Item
              </Text>
              <View style={[styles.inputRow, { gap: spacing.xs }]}>
                <TextInput
                  value={newItemName}
                  onChangeText={setNewItemName}
                  placeholder="e.g. Power bank, Sun hat..."
                  placeholderTextColor={colors.textMuted}
                  maxLength={140}
                  onSubmitEditing={handleAddCustom}
                  style={[
                    typography.body,
                    styles.textInput,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      color: colors.textPrimary,
                      paddingHorizontal: spacing.sm,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleAddCustom}
                  disabled={isUpdating || !newItemName.trim()}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Add packing item"
                  style={[
                    styles.addBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                      minWidth: sizes.touchTargetMin,
                      minHeight: sizes.touchTargetMin,
                      opacity: !newItemName.trim() ? 0.5 : 1,
                    },
                  ]}
                >
                  <Plus size={sizes.icon.md} color={colors.onPrimary} />
                </TouchableOpacity>
              </View>

              <View style={[styles.categoryRow, { gap: spacing.xs }]}>
                {CUSTOM_CATEGORIES.map((cat) => {
                  const selected = selectedCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setSelectedCategory(cat)}
                      activeOpacity={0.75}
                      style={[
                        styles.catPill,
                        {
                          backgroundColor: selected
                            ? colors.secondarySoft
                            : colors.surface,
                          borderColor: selected
                            ? colors.secondary
                            : colors.border,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: selected
                              ? colors.secondary
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  onPress={() => setMarkEssential((v) => !v)}
                  activeOpacity={0.75}
                  style={[
                    styles.catPill,
                    {
                      backgroundColor: markEssential
                        ? colors.warningSoft
                        : colors.surface,
                      borderColor: markEssential
                        ? colors.warning
                        : colors.border,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      {
                        color: markEssential
                          ? colors.warning
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    Essential
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* AI Suggested Packing Items */}
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Suggested for This Trip
              </Text>
              {itinerary.packingChecklist.length === 0 ? (
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  No packing suggestions were generated for this itinerary. Use
                  custom items above to build your list.
                </Text>
              ) : (
                itinerary.packingChecklist.map((entry, idx) => {
                  const itemId = `ai-${idx}`;
                  const packed = Boolean(userState.packingState[itemId]);
                  return (
                    <TouchableOpacity
                      key={itemId}
                      onPress={() =>
                        onUpdatePacking({
                          action: "toggleBuiltIn",
                          itemId,
                          packed: !packed,
                        })
                      }
                      disabled={isUpdating}
                      activeOpacity={0.75}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: packed }}
                      style={[
                        styles.checkRow,
                        {
                          minHeight: sizes.touchTargetMin,
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      {packed ? (
                        <CheckSquare size={sizes.icon.md} color={colors.success} />
                      ) : (
                        <Square size={sizes.icon.md} color={colors.textMuted} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            typography.body,
                            {
                              color: packed
                                ? colors.textMuted
                                : colors.textPrimary,
                              textDecorationLine: packed ? "line-through" : "none",
                            },
                          ]}
                        >
                          {entry.item}
                        </Text>
                        <Text
                          style={[typography.caption, { color: colors.textMuted }]}
                        >
                          {entry.category}
                          {entry.essential ? " · Essential" : ""}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>

            {/* Weather-Based Gear Suggestions (Optional 1-tap Add) */}
            {pendingWeatherSuggestions.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <Text style={[typography.label, { color: colors.secondaryAccessibleText }]}>
                  Suggested Based on Weather
                </Text>
                {pendingWeatherSuggestions.map((sug) => (
                  <View
                    key={sug.suggestionId}
                    style={[
                      styles.customRow,
                      {
                        borderBottomColor: colors.divider,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={[typography.body, { color: colors.textPrimary }]}>
                        {sug.item}
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {sug.reason}
                      </Text>
                    </View>
                    <TouchableOpacity
                      disabled={isUpdating}
                      onPress={() =>
                        onUpdatePacking({
                          action: "addCustom",
                          item: sug.item,
                          category: sug.category,
                          essential: sug.essential,
                        })
                      }
                      style={[
                        styles.catPill,
                        {
                          backgroundColor: colors.secondarySoft,
                          borderColor: colors.secondary,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: colors.secondaryAccessibleText,
                            fontWeight: "700",
                          },
                        ]}
                      >
                        + Add
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* Custom Packing Items */}
            {userState.customPackingItems.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Your Custom Items
                </Text>
                {userState.customPackingItems.map((custom) => (
                  <View
                    key={custom.id}
                    style={[
                      styles.customRow,
                      { borderBottomColor: colors.divider },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() =>
                        onUpdatePacking({
                          action: "toggleCustom",
                          itemId: custom.id,
                          packed: !custom.packed,
                        })
                      }
                      disabled={isUpdating}
                      activeOpacity={0.75}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: custom.packed }}
                      style={[
                        styles.customCheckTouch,
                        { minHeight: sizes.touchTargetMin },
                      ]}
                    >
                      {custom.packed ? (
                        <CheckSquare size={sizes.icon.md} color={colors.success} />
                      ) : (
                        <Square size={sizes.icon.md} color={colors.textMuted} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            typography.body,
                            {
                              color: custom.packed
                                ? colors.textMuted
                                : colors.textPrimary,
                              textDecorationLine: custom.packed
                                ? "line-through"
                                : "none",
                            },
                          ]}
                        >
                          {custom.item}
                        </Text>
                        <Text
                          style={[typography.caption, { color: colors.textMuted }]}
                        >
                          {custom.category}
                          {custom.essential ? " · Essential" : ""}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() =>
                        onUpdatePacking({
                          action: "removeCustom",
                          itemId: custom.id,
                        })
                      }
                      disabled={isUpdating}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${custom.item}`}
                      style={{
                        width: sizes.touchTargetMin,
                        height: sizes.touchTargetMin,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Trash2 size={sizes.icon.sm} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    gap: 8,
  },
  resetButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  addBox: {
    borderWidth: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  textInput: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
  },
  addBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  categoryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 4,
  },
  catPill: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    paddingVertical: 6,
  },
  customRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  customCheckTouch: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
});
