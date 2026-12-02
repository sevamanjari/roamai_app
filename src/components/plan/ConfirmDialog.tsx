import React from "react";
import { Modal, View, Text, StyleSheet, Pressable } from "react-native";
import AppButton from "../AppButton";
import { useTheme } from "../../theme";

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  confirmVariant?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Cross-platform confirmation modal compatible with Android, iOS, and Web.
 */
export default function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  confirmVariant = "danger",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { colors, typography, spacing, radius, shadows } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
            shadows.md,
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            {title}
          </Text>
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
          >
            {message}
          </Text>

          <View style={[styles.actions, { marginTop: spacing.lg, gap: spacing.sm }]}>
            <AppButton
              title="Cancel"
              variant="outline"
              onPress={onCancel}
              style={styles.btn}
            />
            <AppButton
              title={confirmLabel}
              variant={confirmVariant}
              onPress={onConfirm}
              style={styles.btn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: "rgba(23, 33, 42, 0.48)",
  },
  dialog: {
    width: "100%",
    maxWidth: 380,
    borderWidth: 1,
  },
  actions: {
    flexDirection: "row",
  },
  btn: {
    flex: 1,
  },
});
