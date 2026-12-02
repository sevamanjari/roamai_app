import React, { useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { X } from "lucide-react-native";
import AppButton from "../AppButton";
import type {
  CurrencyCode,
  SettlementSuggestionDTO,
  TripParticipantDTO,
} from "../../types/aiItinerary";
import { formatMinorToInput, parseMajorToMinor } from "../../utils/financeHelpers";
import { useTheme } from "../../theme";

interface RecordSettlementModalProps {
  visible: boolean;
  currency: CurrencyCode;
  minorScale: number;
  participants: TripParticipantDTO[];
  initialSuggestion: SettlementSuggestionDTO | null;
  isSubmitting: boolean;
  onClose: () => void;
  onRecordSettlement: (payload: {
    currency: CurrencyCode;
    fromParticipantId: string;
    toParticipantId: string;
    amountMinor: number;
    settlementDate: string;
    note?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
}

export default function RecordSettlementModal({
  visible,
  currency,
  minorScale,
  participants,
  initialSuggestion,
  isSubmitting,
  onClose,
  onRecordSettlement,
}: RecordSettlementModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const idemRef = useRef("");

  const [fromId, setFromId] = useState(
    initialSuggestion?.fromParticipantId || participants[1]?.participantId || participants[0]?.participantId || ""
  );
  const [toId, setToId] = useState(
    initialSuggestion?.toParticipantId || participants[0]?.participantId || ""
  );
  const [amountInput, setAmountInput] = useState(
    initialSuggestion ? formatMinorToInput(initialSuggestion.amountMinor, minorScale) : ""
  );
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirm = async () => {
    setErrorMsg(null);
    const amountMinor = parseMajorToMinor(amountInput, minorScale);
    if (!amountMinor || amountMinor <= 0) {
      setErrorMsg("Enter a positive settlement amount.");
      return;
    }
    if (!fromId || !toId || fromId === toId) {
      setErrorMsg("Select two different travellers.");
      return;
    }
    if (!idemRef.current) {
      idemRef.current = `set-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    try {
      await onRecordSettlement({
        currency,
        fromParticipantId: fromId,
        toParticipantId: toId,
        amountMinor,
        settlementDate: new Date().toISOString().slice(0, 10),
        note: note.trim() || undefined,
        idempotencyKey: idemRef.current,
      });
      idemRef.current = "";
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to record settlement."
      );
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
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
          <View style={styles.header}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Record Settlement
            </Text>
            <TouchableOpacity
              onPress={onClose}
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

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Records a full or partial repayment log cleanly without transferring
            money or increasing trip expenses.
          </Text>

          {errorMsg && (
            <Text style={[typography.caption, { color: colors.error }]}>
              {errorMsg}
            </Text>
          )}

          <Text style={[typography.caption, { color: colors.textMuted }]}>Paid By</Text>
          <View style={styles.chipsWrap}>
            {participants.map((p) => {
              const active = fromId === p.participantId;
              return (
                <TouchableOpacity
                  key={`from-${p.participantId}`}
                  onPress={() => setFromId(p.participantId)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.background,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: active ? colors.primary : colors.textPrimary },
                    ]}
                  >
                    {p.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[typography.caption, { color: colors.textMuted }]}>Paid To</Text>
          <View style={styles.chipsWrap}>
            {participants.map((p) => {
              const active = toId === p.participantId;
              return (
                <TouchableOpacity
                  key={`to-${p.participantId}`}
                  onPress={() => setToId(p.participantId)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.secondarySoft : colors.background,
                      borderColor: active ? colors.secondary : colors.border,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: active ? colors.secondary : colors.textPrimary },
                    ]}
                  >
                    {p.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[typography.caption, { color: colors.textMuted }]}>
            Amount ({currency})
          </Text>
          <TextInput
            value={amountInput}
            onChangeText={setAmountInput}
            keyboardType="decimal-pad"
            placeholder="0.00"
            style={[
              typography.h3,
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                borderRadius: radius.md,
                color: colors.textPrimary,
                paddingHorizontal: spacing.md,
              },
            ]}
          />

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Optional note (e.g., cash settled)"
            maxLength={300}
            style={[
              typography.body,
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                borderRadius: radius.md,
                color: colors.textPrimary,
                paddingHorizontal: spacing.md,
              },
            ]}
          />

          <View style={[styles.actions, { gap: spacing.xs }]}>
            <AppButton
              title="Cancel"
              variant="secondary"
              disabled={isSubmitting}
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <AppButton
              title={isSubmitting ? "Saving..." : "Record"}
              variant="primary"
              disabled={isSubmitting}
              onPress={handleConfirm}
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
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "center",
    padding: 20,
  },
  dialog: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
  },
  actions: {
    flexDirection: "row",
    marginTop: 6,
  },
});
