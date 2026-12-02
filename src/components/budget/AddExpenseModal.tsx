import React, { useMemo, useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { X, ChevronDown, ChevronUp, CheckSquare, Square } from "lucide-react-native";
import AppButton from "../AppButton";
import CategoryIcon from "./CategoryIcon";
import type { ExpenseMutationInput } from "../../services/financeService";
import type {
  CurrencyCode,
  ExpenseCategoryDTO,
  ExpensePaymentMethod,
  ExpenseSplitMethod,
  TripExpenseDTO,
  TripParticipantDTO,
} from "../../types/aiItinerary";
import {
  formatMinorCurrency,
  formatMinorToInput,
  parseMajorToMinor,
} from "../../utils/financeHelpers";
import { useTheme } from "../../theme";

interface AddExpenseModalProps {
  visible: boolean;
  currency: CurrencyCode;
  minorScale: number;
  totalDays: number;
  defaultDayNumber: number | null;
  categories: ExpenseCategoryDTO[];
  participants: TripParticipantDTO[];
  editingExpense: TripExpenseDTO | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: ExpenseMutationInput, editingExpenseId?: string) => Promise<void>;
}

const PAYMENT_METHODS: { key: ExpensePaymentMethod; label: string }[] = [
  { key: "upi", label: "UPI" },
  { key: "cash", label: "Cash" },
  { key: "card", label: "Card" },
  { key: "bank_transfer", label: "Bank" },
  { key: "other", label: "Other" },
];

const SPLIT_METHODS: { key: ExpenseSplitMethod; label: string }[] = [
  { key: "equal", label: "Equal" },
  { key: "exact", label: "Exact" },
  { key: "percentage", label: "Percent" },
  { key: "personal", label: "Personal" },
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function AddExpenseModal({
  visible,
  currency,
  minorScale,
  totalDays,
  defaultDayNumber,
  categories,
  participants,
  editingExpense,
  isSubmitting,
  onClose,
  onSubmit,
}: AddExpenseModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const submitLockRef = useRef(false);
  const idemKeyRef = useRef<string>("");

  const [amountInput, setAmountInput] = useState(
    editingExpense ? formatMinorToInput(editingExpense.amountMinor, minorScale) : ""
  );
  const [categoryId, setCategoryId] = useState(
    editingExpense?.categoryId || categories[0]?.categoryId || "food"
  );
  const [description, setDescription] = useState(editingExpense?.description || "");
  const [expenseDate, setExpenseDate] = useState(
    editingExpense?.expenseDate || todayIso()
  );
  const [dayNumber, setDayNumber] = useState<number | null>(
    editingExpense ? editingExpense.dayNumber : defaultDayNumber
  );
  const [paidById, setPaidById] = useState(
    editingExpense?.paidByParticipantId || participants[0]?.participantId || ""
  );
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>(
    editingExpense?.paymentMethod || "upi"
  );
  const [splitMethod, setSplitMethod] = useState<ExpenseSplitMethod>(
    editingExpense?.splitMethod || "equal"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    editingExpense
      ? editingExpense.shares.map((s) => s.participantId)
      : participants.map((p) => p.participantId)
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (editingExpense?.splitMethod === "exact") {
      for (const s of editingExpense.shares) {
        map[s.participantId] = formatMinorToInput(s.amountMinor, minorScale);
      }
    }
    return map;
  });
  const [pctInputs, setPctInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (editingExpense?.splitMethod === "percentage") {
      for (const s of editingExpense.shares) {
        map[s.participantId] =
          s.percentage !== undefined ? String(s.percentage) : "";
      }
    }
    return map;
  });
  const [notes, setNotes] = useState(editingExpense?.notes || "");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const amountMinor = useMemo(
    () => parseMajorToMinor(amountInput, minorScale),
    [amountInput, minorScale]
  );

  const toggleBeneficiary = (id: string) => {
    setLocalError(null);
    if (splitMethod === "personal") {
      setSelectedIds([id]);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    if (submitLockRef.current || isSubmitting) return;
    setLocalError(null);

    if (!amountMinor || amountMinor <= 0) {
      setLocalError("Enter a valid positive amount.");
      return;
    }
    if (!description.trim()) {
      setLocalError("Enter an expense description.");
      return;
    }
    if (!paidById) {
      setLocalError("Select who paid for this expense.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate.trim())) {
      setLocalError("Date must use YYYY-MM-DD format.");
      return;
    }

    const payload: ExpenseMutationInput = {
      currency,
      amountMinor,
      categoryId,
      description: description.trim(),
      expenseDate: expenseDate.trim(),
      dayNumber,
      paidByParticipantId: paidById,
      paymentMethod,
      splitMethod,
      notes: notes.trim() || undefined,
      expectedVersion: editingExpense?.version,
    };

    if (splitMethod === "equal" || splitMethod === "personal") {
      if (selectedIds.length === 0) {
        setLocalError("Select at least one participant to share this expense.");
        return;
      }
      if (splitMethod === "personal" && selectedIds.length !== 1) {
        setLocalError("Personal expense must target exactly one participant.");
        return;
      }
      payload.participantIds = selectedIds;
    } else if (splitMethod === "exact") {
      const exactShares = selectedIds.map((pid) => ({
        participantId: pid,
        amountMinor: parseMajorToMinor(exactInputs[pid] || "0", minorScale) ?? -1,
      }));
      if (exactShares.some((s) => s.amountMinor < 0)) {
        setLocalError("All exact split values must be valid amounts.");
        return;
      }
      const sum = exactShares.reduce((acc, s) => acc + s.amountMinor, 0);
      if (sum !== amountMinor) {
        setLocalError(
          `Exact split sum (${formatMinorCurrency(
            sum,
            currency,
            minorScale
          )}) must equal ${formatMinorCurrency(amountMinor, currency, minorScale)}.`
        );
        return;
      }
      payload.exactShares = exactShares;
    } else if (splitMethod === "percentage") {
      const percentageShares = selectedIds.map((pid) => ({
        participantId: pid,
        percentage: Number(pctInputs[pid] || "0"),
      }));
      if (
        percentageShares.some(
          (s) => !Number.isFinite(s.percentage) || s.percentage < 0 || s.percentage > 100
        )
      ) {
        setLocalError("Enter percentages between 0 and 100.");
        return;
      }
      const totalBps = percentageShares.reduce(
        (acc, s) => acc + Math.round(s.percentage * 100),
        0
      );
      if (totalBps !== 10000) {
        setLocalError(
          `Percentage shares total ${(totalBps / 100).toFixed(2)}% (must be 100%).`
        );
        return;
      }
      payload.percentageShares = percentageShares;
    }

    if (!editingExpense && !idemKeyRef.current) {
      idemKeyRef.current = `exp-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
    }
    if (!editingExpense) {
      payload.idempotencyKey = idemKeyRef.current;
    }

    submitLockRef.current = true;
    try {
      await onSubmit(payload, editingExpense?.expenseId);
      idemKeyRef.current = "";
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Unable to save expense."
      );
    } finally {
      submitLockRef.current = false;
    }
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
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {editingExpense ? "Edit Expense" : "Add Expense"}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close expense sheet"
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
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: spacing.screenPadding,
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {localError && (
              <View
                style={{
                  backgroundColor: colors.errorSoft,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                }}
              >
                <Text style={[typography.caption, { color: colors.error }]}>
                  {localError}
                </Text>
              </View>
            )}

            {/* Amount */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Amount ({currency})
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                style={[
                  typography.h2,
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
            </View>

            {/* Description */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Description
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="e.g., Dinner at Mall Road, Fuel refill"
                placeholderTextColor={colors.textMuted}
                maxLength={160}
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
            </View>

            {/* Category */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Category
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: spacing.xs }}
              >
                {categories.map((cat) => {
                  const selected = categoryId === cat.categoryId;
                  return (
                    <TouchableOpacity
                      key={cat.categoryId}
                      onPress={() => setCategoryId(cat.categoryId)}
                      activeOpacity={0.75}
                      style={[
                        styles.chip,
                        {
                          minHeight: sizes.touchTargetMin - 6,
                          backgroundColor: selected
                            ? colors.primary
                            : colors.background,
                          borderColor: selected ? colors.primary : colors.border,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <CategoryIcon
                        iconKey={cat.iconKey}
                        size={sizes.icon.xs}
                        color={selected ? colors.onPrimary : colors.secondary}
                      />
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: selected
                              ? colors.onPrimary
                              : colors.textPrimary,
                          },
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Paid By */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Paid By
              </Text>
              <View style={[styles.wrapRow, { gap: spacing.xs }]}>
                {participants.map((p) => {
                  const selected = paidById === p.participantId;
                  return (
                    <TouchableOpacity
                      key={`payer-${p.participantId}`}
                      onPress={() => setPaidById(p.participantId)}
                      activeOpacity={0.75}
                      style={[
                        styles.chip,
                        {
                          minHeight: sizes.touchTargetMin - 6,
                          backgroundColor: selected
                            ? colors.primarySoft
                            : colors.background,
                          borderColor: selected ? colors.primary : colors.border,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: selected ? colors.primary : colors.textPrimary,
                          },
                        ]}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Split Method */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Split Method
              </Text>
              <View
                style={[
                  styles.splitBar,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderRadius: radius.button,
                    padding: 3,
                  },
                ]}
              >
                {SPLIT_METHODS.map((m) => {
                  const active = splitMethod === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      onPress={() => {
                        setSplitMethod(m.key);
                        setLocalError(null);
                        if (m.key === "personal") {
                          setSelectedIds([selectedIds[0] || paidById]);
                        }
                      }}
                      activeOpacity={0.75}
                      style={[
                        styles.splitTab,
                        {
                          minHeight: 40,
                          borderRadius: radius.sm,
                          backgroundColor: active ? colors.primary : "transparent",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: active
                              ? colors.onPrimary
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Participants & Share Inputs */}
              <View style={{ gap: 6, marginTop: 4 }}>
                {participants.map((p) => {
                  const checked = selectedIds.includes(p.participantId);
                  return (
                    <View
                      key={`share-${p.participantId}`}
                      style={[
                        styles.shareRow,
                        {
                          borderColor: colors.divider,
                          minHeight: sizes.touchTargetMin,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        onPress={() => toggleBeneficiary(p.participantId)}
                        style={styles.shareToggle}
                      >
                        {checked ? (
                          <CheckSquare
                            size={sizes.icon.sm}
                            color={colors.secondary}
                          />
                        ) : (
                          <Square size={sizes.icon.sm} color={colors.textMuted} />
                        )}
                        <Text
                          style={[
                            typography.body,
                            { color: colors.textPrimary, flex: 1 },
                          ]}
                        >
                          {p.name}
                        </Text>
                      </TouchableOpacity>

                      {checked && splitMethod === "exact" && (
                        <TextInput
                          value={exactInputs[p.participantId] ?? ""}
                          onChangeText={(txt) =>
                            setExactInputs((prev) => ({
                              ...prev,
                              [p.participantId]: txt,
                            }))
                          }
                          placeholder="0"
                          keyboardType="decimal-pad"
                          style={[
                            typography.body,
                            styles.miniInput,
                            {
                              borderColor: colors.border,
                              borderRadius: radius.sm,
                              color: colors.textPrimary,
                              backgroundColor: colors.background,
                            },
                          ]}
                        />
                      )}

                      {checked && splitMethod === "percentage" && (
                        <TextInput
                          value={pctInputs[p.participantId] ?? ""}
                          onChangeText={(txt) =>
                            setPctInputs((prev) => ({
                              ...prev,
                              [p.participantId]: txt,
                            }))
                          }
                          placeholder="%"
                          keyboardType="decimal-pad"
                          style={[
                            typography.body,
                            styles.miniInput,
                            {
                              borderColor: colors.border,
                              borderRadius: radius.sm,
                              color: colors.textPrimary,
                              backgroundColor: colors.background,
                            },
                          ]}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Collapsed Advanced Fields */}
            <TouchableOpacity
              onPress={() => setShowAdvanced((v) => !v)}
              activeOpacity={0.75}
              style={[
                styles.advToggle,
                {
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  minHeight: sizes.touchTargetMin,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.textSecondary }]}>
                Date, Day, Payment & Notes
              </Text>
              {showAdvanced ? (
                <ChevronUp size={sizes.icon.sm} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={sizes.icon.sm} color={colors.textSecondary} />
              )}
            </TouchableOpacity>

            {showAdvanced && (
              <View style={{ gap: spacing.sm }}>
                <View style={{ gap: 4 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Expense Date (YYYY-MM-DD)
                  </Text>
                  <TextInput
                    value={expenseDate}
                    onChangeText={setExpenseDate}
                    placeholder="YYYY-MM-DD"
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
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Travel Day
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: spacing.xs }}
                  >
                    <TouchableOpacity
                      onPress={() => setDayNumber(null)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            dayNumber === null ? colors.primary : colors.background,
                          borderColor:
                            dayNumber === null ? colors.primary : colors.border,
                          borderRadius: radius.pill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color:
                              dayNumber === null
                                ? colors.onPrimary
                                : colors.textPrimary,
                          },
                        ]}
                      >
                        General / Pre-trip
                      </Text>
                    </TouchableOpacity>
                    {Array.from({ length: totalDays }, (_, i) => i + 1).map(
                      (d) => (
                        <TouchableOpacity
                          key={`day-opt-${d}`}
                          onPress={() => setDayNumber(d)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor:
                                dayNumber === d
                                  ? colors.primary
                                  : colors.background,
                              borderColor:
                                dayNumber === d ? colors.primary : colors.border,
                              borderRadius: radius.pill,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              {
                                color:
                                  dayNumber === d
                                    ? colors.onPrimary
                                    : colors.textPrimary,
                              },
                            ]}
                          >
                            Day {d}
                          </Text>
                        </TouchableOpacity>
                      )
                    )}
                  </ScrollView>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Payment Method
                  </Text>
                  <View style={[styles.wrapRow, { gap: spacing.xs }]}>
                    {PAYMENT_METHODS.map((pm) => {
                      const active = paymentMethod === pm.key;
                      return (
                        <TouchableOpacity
                          key={pm.key}
                          onPress={() => setPaymentMethod(pm.key)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? colors.secondarySoft
                                : colors.background,
                              borderColor: active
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
                                color: active
                                  ? colors.secondary
                                  : colors.textPrimary,
                              },
                            ]}
                          >
                            {pm.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Notes (Optional)
                  </Text>
                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Add receipt note or reference..."
                    maxLength={500}
                    multiline
                    style={[
                      typography.body,
                      {
                        minHeight: 72,
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                        color: colors.textPrimary,
                        padding: spacing.sm,
                        borderWidth: 1,
                        textAlignVertical: "top",
                      },
                    ]}
                  />
                </View>
              </View>
            )}

            <AppButton
              title={
                isSubmitting
                  ? "Saving..."
                  : editingExpense
                    ? "Save Changes"
                    : "Save Expense"
              }
              variant="primary"
              disabled={isSubmitting}
              onPress={handleSave}
            />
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
    maxHeight: "90%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  splitBar: {
    flexDirection: "row",
    borderWidth: 1,
  },
  splitTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  shareRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    gap: 8,
  },
  shareToggle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  miniInput: {
    width: 92,
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 10,
    textAlign: "right",
  },
  advToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
  },
});
