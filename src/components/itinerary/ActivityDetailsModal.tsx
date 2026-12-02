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
  MapPin,
  Clock,
  Wallet,
  CheckCircle2,
  MinusCircle,
  RotateCcw,
  Sparkles,
  Navigation,
  RefreshCw,
} from "lucide-react-native";
import AppButton from "../AppButton";
import type {
  ActivityCompletionStatus,
  FutureActivityActionId,
  ItineraryActivity,
} from "../../types/aiItinerary";
import {
  formatActivityScheduleLabel,
  formatCurrencyAmount,
  formatDurationMinutes,
} from "../../utils/itineraryHelpers";
import {
  getActivityCategoryMeta,
  getVerificationBadgeText,
} from "./ActivityTimeline";
import { useTheme } from "../../theme";

interface ActivityDetailsModalProps {
  visible: boolean;
  activity: ItineraryActivity | null;
  status: ActivityCompletionStatus;
  note: string;
  isSaving?: boolean;
  onClose: () => void;
  onChangeStatus: (
    activityId: string,
    nextStatus: ActivityCompletionStatus
  ) => Promise<void>;
  onSaveNote: (activityId: string, nextNote: string) => Promise<void>;
  onFutureAction?: (action: FutureActivityActionId, activity: ItineraryActivity) => void;
  onAskAssistant?: (activity: ItineraryActivity) => void;
}

export default function ActivityDetailsModal({
  visible,
  activity,
  status,
  note,
  isSaving = false,
  onClose,
  onChangeStatus,
  onSaveNote,
  onAskAssistant,
}: ActivityDetailsModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [draftNoteState, setDraftNoteState] = useState<{
    activityId: string;
    text: string;
  } | null>(null);

  if (!activity) return null;

  const noteDirty =
    draftNoteState !== null && draftNoteState.activityId === activity.id;
  const draftNote = noteDirty ? draftNoteState.text : note;

  const handleClose = () => {
    setDraftNoteState(null);
    onClose();
  };

  const { Icon, label: categoryLabel } = getActivityCategoryMeta(
    activity.category
  );
  const scheduleLabel = formatActivityScheduleLabel(activity);
  const durationLabel = formatDurationMinutes(
    activity.estimatedDurationMinutes
  );
  const costAmount = activity.estimatedCost?.amount;
  const costLabel =
    costAmount !== null && costAmount !== undefined
      ? `${formatCurrencyAmount(costAmount, activity.estimatedCost!.currency)} (${
          activity.estimatedCost!.scope
        })`
      : "Cost unavailable";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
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
          {/* Sheet Header */}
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
            <View style={[styles.headerTitleWrap, { gap: spacing.xs }]}>
              <View
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: colors.primarySoft,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Icon size={sizes.icon.sm} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.caption, { color: colors.secondary }]}>
                  {categoryLabel.toUpperCase()} ·{" "}
                  {activity.isMandatory ? "MANDATORY" : "OPTIONAL"}
                </Text>
                <Text
                  style={[typography.h3, { color: colors.textPrimary }]}
                  numberOfLines={2}
                >
                  {activity.name}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={handleClose}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close activity details"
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
            {/* Description & Facts */}
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {activity.description}
            </Text>

            <View
              style={[
                styles.factsCard,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.divider,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  gap: spacing.xs + 2,
                },
              ]}
            >
              <View style={[styles.factRow, { gap: spacing.xs }]}>
                <MapPin size={sizes.icon.xs + 2} color={colors.primary} />
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                  {activity.location}
                </Text>
              </View>

              {scheduleLabel && (
                <View style={[styles.factRow, { gap: spacing.xs }]}>
                  <Clock size={sizes.icon.xs + 2} color={colors.secondary} />
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                    Suggested timing: {scheduleLabel}
                    {durationLabel ? ` (${durationLabel})` : ""}
                  </Text>
                </View>
              )}

              {!scheduleLabel && durationLabel && (
                <View style={[styles.factRow, { gap: spacing.xs }]}>
                  <Clock size={sizes.icon.xs + 2} color={colors.secondary} />
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                    Estimated duration: {durationLabel}
                  </Text>
                </View>
              )}

              <View style={[styles.factRow, { gap: spacing.xs }]}>
                <Wallet size={sizes.icon.xs + 2} color={colors.warning} />
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                  {costLabel}
                  {activity.estimatedCost?.note
                    ? ` · ${activity.estimatedCost.note}`
                    : ""}
                </Text>
              </View>

              <View style={[styles.factRow, { gap: spacing.xs }]}>
                <Sparkles size={sizes.icon.xs + 2} color={colors.ai} />
                <Text style={[typography.caption, { color: colors.ai, flex: 1 }]}>
                  Verification: {getVerificationBadgeText(activity.verificationStatus)} — verify hours & entry fees locally.
                </Text>
              </View>
            </View>

            {/* Activity Progress Controls */}
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Activity Progress
              </Text>
              <View style={[styles.statusRow, { gap: spacing.xs }]}>
                <TouchableOpacity
                  onPress={() => onChangeStatus(activity.id, "completed")}
                  disabled={isSaving}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Mark activity as completed"
                  accessibilityState={{ selected: status === "completed" }}
                  style={[
                    styles.statusButton,
                    {
                      minHeight: sizes.touchTargetMin,
                      borderRadius: radius.button,
                      borderColor:
                        status === "completed" ? colors.success : colors.border,
                      backgroundColor:
                        status === "completed"
                          ? colors.successSoft
                          : colors.surface,
                    },
                  ]}
                >
                  <CheckCircle2
                    size={sizes.icon.sm}
                    color={
                      status === "completed" ? colors.success : colors.textSecondary
                    }
                  />
                  <Text
                    style={[
                      typography.caption,
                      {
                        color:
                          status === "completed"
                            ? colors.success
                            : colors.textPrimary,
                      },
                    ]}
                  >
                    Completed
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => onChangeStatus(activity.id, "skipped")}
                  disabled={isSaving}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Mark activity as skipped"
                  accessibilityState={{ selected: status === "skipped" }}
                  style={[
                    styles.statusButton,
                    {
                      minHeight: sizes.touchTargetMin,
                      borderRadius: radius.button,
                      borderColor:
                        status === "skipped" ? colors.warning : colors.border,
                      backgroundColor:
                        status === "skipped" ? colors.warningSoft : colors.surface,
                    },
                  ]}
                >
                  <MinusCircle
                    size={sizes.icon.sm}
                    color={
                      status === "skipped" ? colors.warning : colors.textSecondary
                    }
                  />
                  <Text
                    style={[
                      typography.caption,
                      {
                        color:
                          status === "skipped"
                            ? colors.warning
                            : colors.textPrimary,
                      },
                    ]}
                  >
                    Skipped
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => onChangeStatus(activity.id, "pending")}
                  disabled={isSaving || status === "pending"}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Reset activity status to pending"
                  style={[
                    styles.statusButton,
                    {
                      minHeight: sizes.touchTargetMin,
                      borderRadius: radius.button,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      opacity: status === "pending" ? 0.45 : 1,
                    },
                  ]}
                >
                  <RotateCcw size={sizes.icon.sm} color={colors.textSecondary} />
                  <Text
                    style={[typography.caption, { color: colors.textPrimary }]}
                  >
                    Reset
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Personal Notes */}
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Personal Notes
              </Text>
              <TextInput
                value={draftNote}
                onChangeText={(txt) => {
                  setDraftNoteState({ activityId: activity.id, text: txt });
                }}
                placeholder="Add booking references, meetup notes, or reminders..."
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={1000}
                style={[
                  typography.body,
                  styles.noteInput,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    color: colors.textPrimary,
                    padding: spacing.sm + 2,
                  },
                ]}
              />
              <View style={[styles.noteActions, { gap: spacing.xs }]}>
                <AppButton
                  title={isSaving ? "Saving..." : "Save Note"}
                  variant="primary"
                  disabled={isSaving || !noteDirty}
                  onPress={async () => {
                    await onSaveNote(activity.id, draftNote);
                    setDraftNoteState(null);
                  }}
                  style={{ flex: 1 }}
                />
                {note.length > 0 && (
                  <AppButton
                    title="Clear"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={async () => {
                      await onSaveNote(activity.id, "");
                      setDraftNoteState(null);
                    }}
                  />
                )}
              </View>
            </View>

            {/* Prepared Future Interfaces (Explicitly Disabled) */}
            <View
              style={[
                styles.futureBox,
                {
                  borderTopColor: colors.divider,
                  paddingTop: spacing.sm,
                  gap: spacing.xs,
                },
              ]}
            >
              {onAskAssistant ? (
                <TouchableOpacity
                  onPress={() => {
                    const target = activity;
                    handleClose();
                    onAskAssistant(target);
                  }}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={`Modify or ask AI about ${activity.name}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    backgroundColor: colors.aiSoft,
                    borderRadius: radius.button,
                    minHeight: sizes.touchTargetMin,
                    paddingHorizontal: spacing.md,
                  }}
                >
                  <Sparkles size={sizes.icon.sm} color={colors.ai} />
                  <Text style={[typography.label, { color: colors.ai }]}>
                    Modify or Replace with RoamAI
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Upcoming actions (not yet active):
                  </Text>
                  <View style={[styles.futureRow, { gap: spacing.xs }]}>
                    <View
                      style={[
                        styles.disabledChip,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <RefreshCw size={sizes.icon.xs} color={colors.textMuted} />
                      <Text style={[typography.caption, { color: colors.textMuted }]}>
                        Replace Activity (Soon)
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.disabledChip,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Navigation size={sizes.icon.xs} color={colors.textMuted} />
                      <Text style={[typography.caption, { color: colors.textMuted }]}>
                        Open Map (Soon)
                      </Text>
                    </View>
                  </View>
                </>
              )}
            </View>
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
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  iconCircle: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  factsCard: {
    borderWidth: 1,
  },
  factRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  statusRow: {
    flexDirection: "row",
  },
  statusButton: {
    flex: 1,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  noteInput: {
    minHeight: 88,
    borderWidth: 1,
    textAlignVertical: "top",
  },
  noteActions: {
    flexDirection: "row",
  },
  futureBox: {
    borderTopWidth: 1,
  },
  futureRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  disabledChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
