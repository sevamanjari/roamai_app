import React, { useState } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import {
  X,
  Pencil,
  Bookmark,
  Trash2,
  Sparkles,
  History,
  Share2,
  FileDown,
  WifiOff,
} from "lucide-react-native";
import AppButton from "../AppButton";
import { useTheme } from "../../theme";

interface TripMenuModalProps {
  visible: boolean;
  isSaved: boolean;
  isOfflineDownloaded?: boolean;
  onClose: () => void;
  onToggleSave: () => void;
  onPressRename: () => void;
  onPressDelete: () => void;
  onPressModifyWithAI?: () => void;
  onPressVersionHistory?: () => void;
  onPressShareTrip?: () => void;
  onPressExportPdf?: () => void;
  onPressOfflineAccess?: () => void;
}

export function TripMenuModal({
  visible,
  isSaved,
  isOfflineDownloaded = false,
  onClose,
  onToggleSave,
  onPressRename,
  onPressDelete,
  onPressModifyWithAI,
  onPressVersionHistory,
  onPressShareTrip,
  onPressExportPdf,
  onPressOfflineAccess,
}: TripMenuModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={onClose}
      >
        <View
          style={[
            styles.menuSheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: spacing.screenPadding,
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
              gap: spacing.xs,
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.menuHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Trip Actions
            </Text>
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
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

          {onPressModifyWithAI && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onPressModifyWithAI();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
            >
              <Sparkles size={sizes.icon.sm} color={colors.ai} />
              <Text style={[typography.label, { color: colors.ai }]}>
                Ask RoamAI Assistant
              </Text>
            </TouchableOpacity>
          )}

          {onPressVersionHistory && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onPressVersionHistory();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
            >
              <History size={sizes.icon.sm} color={colors.primary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Version History
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => {
              onClose();
              onToggleSave();
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
          >
            <Bookmark size={sizes.icon.sm} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {isSaved ? "Unsave Trip" : "Save Trip"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              onClose();
              onPressRename();
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
          >
            <Pencil size={sizes.icon.sm} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Rename Trip
            </Text>
          </TouchableOpacity>

          {onPressShareTrip && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onPressShareTrip();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
            >
              <Share2 size={sizes.icon.sm} color={colors.primary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Share Trip (Link &amp; Text)
              </Text>
            </TouchableOpacity>
          )}

          {onPressExportPdf && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onPressExportPdf();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
            >
              <FileDown size={sizes.icon.sm} color={colors.secondary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Export PDF Document
              </Text>
            </TouchableOpacity>
          )}

          {onPressOfflineAccess && (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onPressOfflineAccess();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
            >
              <WifiOff size={sizes.icon.sm} color={colors.primary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {isOfflineDownloaded
                  ? "Refresh / Manage Offline Copy"
                  : "Download for Offline Access"}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => {
              onClose();
              onPressDelete();
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.menuRow, { minHeight: sizes.touchTargetMin }]}
          >
            <Trash2 size={sizes.icon.sm} color={colors.error} />
            <Text style={[typography.label, { color: colors.error }]}>
              Delete Trip
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

interface RenameTripModalProps {
  visible: boolean;
  currentTitle: string;
  originalTitle: string;
  isSaving?: boolean;
  onCancel: () => void;
  onSaveTitle: (nextTitle: string | null) => Promise<void>;
}

export function RenameTripModal({
  visible,
  currentTitle,
  originalTitle,
  isSaving = false,
  onCancel,
  onSaveTitle,
}: RenameTripModalProps) {
  const { colors, typography, spacing, radius } = useTheme();
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const titleInput = draftTitle ?? currentTitle;

  const handleCancel = () => {
    setDraftTitle(null);
    onCancel();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.centerBackdrop}
      >
        <View
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.xl,
              borderColor: colors.border,
              padding: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Rename Trip
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Your custom title is stored separately without altering the
            original generated itinerary.
          </Text>

          <TextInput
            value={titleInput}
            onChangeText={setDraftTitle}
            placeholder={originalTitle}
            placeholderTextColor={colors.textMuted}
            maxLength={160}
            autoFocus
            style={[
              typography.body,
              styles.renameInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                borderRadius: radius.md,
                color: colors.textPrimary,
                paddingHorizontal: spacing.sm + 2,
              },
            ]}
          />

          <View style={[styles.dialogActions, { gap: spacing.xs }]}>
            <AppButton
              title="Cancel"
              variant="secondary"
              disabled={isSaving}
              onPress={handleCancel}
              style={{ flex: 1 }}
            />
            <AppButton
              title={isSaving ? "Saving..." : "Save"}
              variant="primary"
              disabled={isSaving || !titleInput.trim()}
              onPress={async () => {
                await onSaveTitle(titleInput.trim());
                setDraftTitle(null);
              }}
              style={{ flex: 1 }}
            />
          </View>

          {currentTitle !== originalTitle && (
            <TouchableOpacity
              onPress={async () => {
                await onSaveTitle(null);
                setDraftTitle(null);
              }}
              disabled={isSaving}
              activeOpacity={0.75}
              style={styles.resetTitleLink}
            >
              <Text style={[typography.caption, { color: colors.primary }]}>
                Restore original generated title
              </Text>
            </TouchableOpacity>
          )}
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
  menuSheet: {},
  menuHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  futureSection: {
    borderTopWidth: 1,
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "center",
    padding: 20,
  },
  dialog: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    borderWidth: 1,
  },
  renameInput: {
    minHeight: 48,
    borderWidth: 1,
  },
  dialogActions: {
    flexDirection: "row",
    marginTop: 4,
  },
  resetTitleLink: {
    alignSelf: "center",
    paddingVertical: 6,
  },
});
