import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Switch,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import {
  X,
  Eye,
  Play,
  CheckCircle2,
  Calendar,
  Pencil,
  Bookmark,
  Copy,
  Archive,
  RotateCcw,
  Trash2,
  XCircle,
  Compass,
  CheckSquare,
  Square,
  Share2,
  FileDown,
  WifiOff,
} from "lucide-react-native";
import AppButton from "../AppButton";
import type { ManagedTripSummaryDTO } from "../../types/aiItinerary";
import type { TripDraftRecord } from "../../types/tripPlanning";
import { deriveDraftDefaultTitle } from "../../services/tripDraftService";
import { useTheme } from "../../theme";

export type TripActionId =
  | "view"
  | "continue"
  | "start"
  | "select_day"
  | "complete"
  | "reopen_planned"
  | "cancel"
  | "edit_dates"
  | "rename"
  | "toggle_save"
  | "duplicate"
  | "archive"
  | "restore_archive"
  | "share_trip"
  | "export_pdf"
  | "offline_download"
  | "delete";

interface TripActionMenuModalProps {
  visible: boolean;
  trip: ManagedTripSummaryDTO | null;
  draft: TripDraftRecord | null;
  isOfflineDownloaded?: boolean;
  onClose: () => void;
  onSelectTripAction: (trip: ManagedTripSummaryDTO, action: TripActionId) => void;
  onSelectDraftAction: (draft: TripDraftRecord, action: "resume" | "rename" | "delete") => void;
}

export function TripActionMenuModal({
  visible,
  trip,
  draft,
  isOfflineDownloaded = false,
  onClose,
  onSelectTripAction,
  onSelectDraftAction,
}: TripActionMenuModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  if (!trip && !draft) return null;

  const tripActions: {
    id: TripActionId;
    label: string;
    Icon: typeof Eye;
    danger?: boolean;
  }[] = [];

  if (trip) {
    if (trip.lifecycleStatus === "ongoing") {
      tripActions.push({ id: "continue", label: "Continue Journey", Icon: Play });
      tripActions.push({ id: "select_day", label: "Change Current Day", Icon: Compass });
      tripActions.push({ id: "complete", label: "Complete Journey", Icon: CheckCircle2 });
    } else if (trip.lifecycleStatus === "planned") {
      tripActions.push({ id: "view", label: "View Itinerary", Icon: Eye });
      tripActions.push({ id: "start", label: "Start Journey", Icon: Play });
      tripActions.push({ id: "complete", label: "Mark as Completed", Icon: CheckCircle2 });
    } else if (trip.lifecycleStatus === "completed") {
      tripActions.push({ id: "view", label: "Open Itinerary & Expenses", Icon: Eye });
      tripActions.push({ id: "reopen_planned", label: "Reopen as Planned", Icon: RotateCcw });
    } else if (trip.lifecycleStatus === "cancelled") {
      tripActions.push({ id: "view", label: "View Itinerary", Icon: Eye });
      tripActions.push({ id: "reopen_planned", label: "Restore to Planned", Icon: RotateCcw });
    }

    tripActions.push({ id: "edit_dates", label: "Edit Travel Dates", Icon: Calendar });
    tripActions.push({ id: "rename", label: "Rename Trip", Icon: Pencil });
    tripActions.push({
      id: "toggle_save",
      label: trip.isSaved ? "Unsave Trip" : "Save Trip",
      Icon: Bookmark,
    });
    tripActions.push({ id: "duplicate", label: "Duplicate Trip", Icon: Copy });
    tripActions.push({ id: "share_trip", label: "Share Trip", Icon: Share2 });
    tripActions.push({ id: "export_pdf", label: "Export PDF", Icon: FileDown });
    tripActions.push({
      id: "offline_download",
      label: isOfflineDownloaded
        ? "Manage / Remove Offline Copy"
        : "Download for Offline Access",
      Icon: WifiOff,
    });

    if (trip.lifecycleStatus === "planned" || trip.lifecycleStatus === "ongoing") {
      tripActions.push({ id: "cancel", label: "Cancel Trip", Icon: XCircle });
    }

    if (trip.isArchived) {
      tripActions.push({ id: "restore_archive", label: "Restore from Archive", Icon: RotateCcw });
    } else {
      tripActions.push({ id: "archive", label: "Archive Trip", Icon: Archive });
    }

    tripActions.push({
      id: "delete",
      label: "Delete Trip",
      Icon: Trash2,
      danger: true,
    });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
              {trip ? trip.title : draft ? deriveDraftDefaultTitle(draft) : "Actions"}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              style={styles.iconBtn}
            >
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {trip &&
              tripActions.map(({ id, label, Icon, danger }) => (
                <TouchableOpacity
                  key={id}
                  onPress={() => {
                    onClose();
                    onSelectTripAction(trip, id);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
                >
                  <Icon
                    size={sizes.icon.sm}
                    color={danger ? colors.error : colors.primary}
                  />
                  <Text
                    style={[
                      typography.label,
                      { color: danger ? colors.error : colors.textPrimary },
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}

            {draft && (
              <>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onSelectDraftAction(draft, "resume");
                  }}
                  style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
                >
                  <Play size={sizes.icon.sm} color={colors.primary} />
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Resume Planning (Step {draft.currentStep} of 7)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onSelectDraftAction(draft, "rename");
                  }}
                  style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
                >
                  <Pencil size={sizes.icon.sm} color={colors.primary} />
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Rename Draft
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onSelectDraftAction(draft, "delete");
                  }}
                  style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
                >
                  <Trash2 size={sizes.icon.sm} color={colors.error} />
                  <Text style={[typography.label, { color: colors.error }]}>
                    Delete Draft
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

interface EditTripDatesModalProps {
  visible: boolean;
  trip: ManagedTripSummaryDTO;
  isSaving?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    dateMode: "fixed" | "flexible";
    startDate?: string | null;
    endDate?: string | null;
    preferredMonth?: string | null;
    flexibleDays?: number;
  }) => Promise<void>;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function EditTripDatesModal({
  visible,
  trip,
  isSaving = false,
  onClose,
  onSubmit,
}: EditTripDatesModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [dateMode, setDateMode] = useState<"fixed" | "flexible">(trip.dateMode);
  const [startDate, setStartDate] = useState(trip.startDate || "");
  const [endDate, setEndDate] = useState(trip.endDate || "");
  const [preferredMonth, setPreferredMonth] = useState(trip.preferredMonth || "");
  const [flexibleDays, setFlexibleDays] = useState(String(trip.totalDurationDays));
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setError(null);
    if (dateMode === "fixed") {
      if (!DATE_PATTERN.test(startDate.trim()) || !DATE_PATTERN.test(endDate.trim())) {
        setError("Enter valid YYYY-MM-DD start and end dates.");
        return;
      }
      if (endDate.trim() < startDate.trim()) {
        setError("End date cannot be earlier than start date.");
        return;
      }
      await onSubmit({
        dateMode: "fixed",
        startDate: startDate.trim(),
        endDate: endDate.trim(),
      });
      return;
    }

    const parsedDays = Math.max(1, Math.min(30, Number(flexibleDays) || trip.totalDurationDays));
    await onSubmit({
      dateMode: "flexible",
      preferredMonth: preferredMonth.trim() || null,
      flexibleDays: parsedDays,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Edit Travel Dates
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Updating dates updates your trip schedule without automatically regenerating your AI itinerary. Seasonal notes and cost estimates may need review.
          </Text>

          <View style={{ flexDirection: "row", gap: spacing.xs }}>
            {(["fixed", "flexible"] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setDateMode(m)}
                style={{
                  flex: 1,
                  minHeight: 42,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  borderColor: dateMode === m ? colors.primary : colors.border,
                  backgroundColor: dateMode === m ? colors.primarySoft : colors.background,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={[
                    typography.label,
                    { color: dateMode === m ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {m === "fixed" ? "Fixed Dates" : "Flexible"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {dateMode === "fixed" ? (
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Start Date (YYYY-MM-DD)
              </Text>
              <TextInput
                value={startDate}
                onChangeText={setStartDate}
                placeholder="2026-12-20"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  typography.body,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                End Date (YYYY-MM-DD)
              </Text>
              <TextInput
                value={endDate}
                onChangeText={setEndDate}
                placeholder="2026-12-24"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  typography.body,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>
          ) : (
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Preferred Month (optional)
              </Text>
              <TextInput
                value={preferredMonth}
                onChangeText={setPreferredMonth}
                placeholder="e.g. Jan or Winter"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  typography.body,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Flexible Duration (days)
              </Text>
              <TextInput
                value={flexibleDays}
                onChangeText={setFlexibleDays}
                keyboardType="number-pad"
                style={[
                  styles.input,
                  typography.body,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>
          )}

          {error ? (
            <Text style={[typography.caption, { color: colors.error }]}>{error}</Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs }}>
            <AppButton title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <AppButton
              title={isSaving ? "Saving..." : "Save Dates"}
              variant="primary"
              disabled={isSaving}
              onPress={handleSave}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface DuplicateTripModalProps {
  visible: boolean;
  trip: ManagedTripSummaryDTO;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: { title: string; copyPersonalNotes: boolean }) => Promise<void>;
}

export function DuplicateTripModal({
  visible,
  trip,
  isSubmitting = false,
  onClose,
  onConfirm,
}: DuplicateTripModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [title, setTitle] = useState(`Copy of ${trip.title}`);
  const [copyNotes, setCopyNotes] = useState(false);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Duplicate Trip
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Copies destinations, day-wise itinerary, transport, and estimated budget into a fresh Planned trip. Dates, expenses, settlements, activity completion, packing, chat, and version history are reset.
          </Text>

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="New trip title"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              typography.body,
              {
                borderColor: colors.border,
                borderRadius: radius.sm,
                color: colors.textPrimary,
              },
            ]}
          />

          <View style={styles.switchRow}>
            <Text style={[typography.bodySm, { color: colors.textPrimary, flex: 1 }]}>
              Copy personal activity notes
            </Text>
            <Switch value={copyNotes} onValueChange={setCopyNotes} />
          </View>

          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <AppButton
              title={isSubmitting ? "Duplicating..." : "Create Copy"}
              variant="primary"
              disabled={!title.trim() || isSubmitting}
              onPress={() => onConfirm({ title: title.trim(), copyPersonalNotes: copyNotes })}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface CompleteTripModalProps {
  visible: boolean;
  trip: ManagedTripSummaryDTO;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (visitedDestinations: string[]) => Promise<void>;
}

export function CompleteTripModal({
  visible,
  trip,
  isSubmitting = false,
  onClose,
  onConfirm,
}: CompleteTripModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [selected, setSelected] = useState<string[]>([]);

  const toggleDest = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Complete Journey
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Confirm which planned destinations you actually visited for your travel summary. Planned places are not automatically marked visited.
          </Text>

          <View style={{ gap: spacing.xs }}>
            {trip.destinations.map((dest) => {
              const checked = selected.includes(dest);
              return (
                <TouchableOpacity
                  key={dest}
                  onPress={() => toggleDest(dest)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderWidth: 1,
                    borderColor: checked ? colors.primary : colors.border,
                    borderRadius: radius.sm,
                    backgroundColor: checked ? colors.primarySoft : colors.background,
                  }}
                >
                  {checked ? (
                    <CheckSquare size={18} color={colors.primary} />
                  ) : (
                    <Square size={18} color={colors.textMuted} />
                  )}
                  <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
                    {dest}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <AppButton
              title={isSubmitting ? "Completing..." : "Complete Trip"}
              variant="primary"
              disabled={isSubmitting}
              onPress={() => onConfirm(selected)}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

interface SelectDayModalProps {
  visible: boolean;
  trip: ManagedTripSummaryDTO;
  isSubmitting?: boolean;
  onClose: () => void;
  onSelectDay: (dayNumber: number) => Promise<void>;
}

export function SelectCurrentDayModal({
  visible,
  trip,
  isSubmitting = false,
  onClose,
  onSelectDay,
}: SelectDayModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const current = trip.ongoingSummary?.currentDayNumber ?? 1;
  const days = Array.from({ length: trip.totalDurationDays }, (_, i) => i + 1);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Select Current Travel Day
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Choose your active journey day if your trip pace differs from the calendar schedule.
          </Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
            {days.map((d) => {
              const active = d === current;
              return (
                <TouchableOpacity
                  key={d}
                  disabled={isSubmitting}
                  onPress={() => onSelectDay(d)}
                  style={{
                    minWidth: 68,
                    minHeight: 42,
                    borderRadius: radius.sm,
                    borderWidth: 1,
                    borderColor: active ? colors.secondary : colors.border,
                    backgroundColor: active ? colors.secondarySoft : colors.background,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 12,
                  }}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: active
                          ? colors.secondaryAccessibleText
                          : colors.textPrimary,
                      },
                    ]}
                  >
                    Day {d}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

interface SimpleRenameModalProps {
  visible: boolean;
  titleLabel: string;
  initialValue: string;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (nextName: string) => Promise<void>;
}

export function SimpleRenameModal({
  visible,
  titleLabel,
  initialValue,
  isSaving = false,
  onClose,
  onSave,
}: SimpleRenameModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [name, setName] = useState(initialValue);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {titleLabel}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={140}
            autoFocus
            style={[
              styles.input,
              typography.body,
              {
                borderColor: colors.border,
                borderRadius: radius.sm,
                color: colors.textPrimary,
              },
            ]}
          />
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <AppButton
              title={isSaving ? "Saving..." : "Save"}
              variant="primary"
              disabled={!name.trim() || isSaving}
              onPress={() => onSave(name.trim())}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 4,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
});
