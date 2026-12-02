import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Switch,
  StyleSheet,
} from "react-native";
import { X, RotateCcw, Plus, AlertTriangle } from "lucide-react-native";
import AppButton from "../AppButton";
import type {
  ExpenseCategoryDTO,
  TripBudgetDTO,
} from "../../types/aiItinerary";
import {
  formatMinorCurrency,
  formatMinorToInput,
  parseMajorToMinor,
} from "../../utils/financeHelpers";
import { useTheme } from "../../theme";

interface BudgetCustomizeModalProps {
  visible: boolean;
  budget: TripBudgetDTO;
  categories: ExpenseCategoryDTO[];
  isSaving: boolean;
  onClose: () => void;
  onSaveBudget: (payload: {
    expectedVersion?: number;
    totalBudgetMinor?: number;
    emergencyReserveMinor?: number;
    categoryAllocations?: { categoryId: string; allocatedMinor: number }[];
    resetToAiEstimate?: boolean;
    alertsConfig?: { enabled: boolean; thresholds: number[] };
    roadTripAssumptions?: {
      distanceKm?: number | null;
      mileageKmPerUnit?: number | null;
      fuelPriceMinor?: number | null;
      vehicleCount?: number;
      isElectric?: boolean;
      evEfficiencyKmPerKwh?: number | null;
      tollEstimateMinor?: number | null;
      parkingEstimateMinor?: number | null;
    };
  }) => Promise<void>;
  onCreateCategory: (name: string) => Promise<void>;
}

export default function BudgetCustomizeModal({
  visible,
  budget,
  categories,
  isSaving,
  onClose,
  onSaveBudget,
  onCreateCategory,
}: BudgetCustomizeModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const scale = budget.minorUnitScale || 100;

  const [totalInput, setTotalInput] = useState(
    formatMinorToInput(budget.totalBudgetMinor, scale)
  );
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of budget.categoryAllocations) {
      map[a.categoryId] = formatMinorToInput(a.allocatedMinor, scale);
    }
    return map;
  });
  const [alertsEnabled, setAlertsEnabled] = useState(budget.alertsConfig.enabled);

  // Road trip overrides
  const rt = budget.roadTripAssumptions;
  const [distInput, setDistInput] = useState(
    rt.distanceKm !== null ? String(rt.distanceKm) : ""
  );
  const [mileageInput, setMileageInput] = useState(
    rt.mileageKmPerUnit !== null ? String(rt.mileageKmPerUnit) : ""
  );
  const [fuelPriceInput, setFuelPriceInput] = useState(
    rt.fuelPriceMinor !== null ? formatMinorToInput(rt.fuelPriceMinor, scale) : ""
  );
  const [vehicleCountInput, setVehicleCountInput] = useState(
    String(rt.vehicleCount || 1)
  );
  const [tollInput, setTollInput] = useState(
    rt.tollEstimateMinor !== null
      ? formatMinorToInput(rt.tollEstimateMinor, scale)
      : ""
  );
  const [parkingInput, setParkingInput] = useState(
    rt.parkingEstimateMinor !== null
      ? formatMinorToInput(rt.parkingEstimateMinor, scale)
      : ""
  );

  const [newCatName, setNewCatName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedTotal = parseMajorToMinor(totalInput, scale) ?? 0;
  const parsedAllocSum = categories.reduce((sum, c) => {
    const v = parseMajorToMinor(allocInputs[c.categoryId] || "0", scale) ?? 0;
    return sum + v;
  }, 0);
  const overAllocated = parsedAllocSum > parsedTotal;

  const handleSave = async () => {
    setErrorMsg(null);
    const totalMinor = parseMajorToMinor(totalInput, scale);
    if (totalMinor === null || totalMinor < 0) {
      setErrorMsg("Enter a valid total budget.");
      return;
    }

    const allocations = categories.map((c) => ({
      categoryId: c.categoryId,
      allocatedMinor:
        parseMajorToMinor(allocInputs[c.categoryId] || "0", scale) ?? 0,
    }));

    const emergencyAlloc = allocations.find((a) => a.categoryId === "emergency");
    const distNum = distInput.trim() ? Number(distInput.trim()) : null;
    const mileageNum = mileageInput.trim() ? Number(mileageInput.trim()) : null;
    const vehCount = Math.max(1, Number(vehicleCountInput.trim()) || 1);

    try {
      await onSaveBudget({
        expectedVersion: budget.version,
        totalBudgetMinor: totalMinor,
        emergencyReserveMinor: emergencyAlloc?.allocatedMinor ?? budget.emergencyReserveMinor,
        categoryAllocations: allocations,
        alertsConfig: {
          enabled: alertsEnabled,
          thresholds: budget.alertsConfig.thresholds,
        },
        roadTripAssumptions: {
          distanceKm:
            distNum !== null && Number.isFinite(distNum) && distNum >= 0
              ? distNum
              : null,
          mileageKmPerUnit:
            mileageNum !== null && Number.isFinite(mileageNum) && mileageNum > 0
              ? mileageNum
              : null,
          fuelPriceMinor: fuelPriceInput.trim()
            ? parseMajorToMinor(fuelPriceInput, scale)
            : null,
          vehicleCount: vehCount,
          tollEstimateMinor: tollInput.trim()
            ? parseMajorToMinor(tollInput, scale)
            : null,
          parkingEstimateMinor: parkingInput.trim()
            ? parseMajorToMinor(parkingInput, scale)
            : null,
        },
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to update budget."
      );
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
              Customize Budget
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

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: spacing.screenPadding,
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {errorMsg && (
              <Text style={[typography.caption, { color: colors.error }]}>
                {errorMsg}
              </Text>
            )}

            {/* Total Trip Budget */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Total Spending Budget ({budget.currency})
              </Text>
              <TextInput
                value={totalInput}
                onChangeText={setTotalInput}
                keyboardType="decimal-pad"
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
            </View>

            {/* Category Allocations */}
            <View style={{ gap: spacing.xs }}>
              <View style={styles.sectionTop}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Category Limits
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await onSaveBudget({ resetToAiEstimate: true });
                    onClose();
                  }}
                  disabled={isSaving}
                  style={styles.resetBtn}
                >
                  <RotateCcw size={sizes.icon.xs} color={colors.primary} />
                  <Text style={[typography.caption, { color: colors.primary }]}>
                    Reset to AI
                  </Text>
                </TouchableOpacity>
              </View>

              {overAllocated && (
                <View
                  style={[
                    styles.warnBanner,
                    {
                      backgroundColor: colors.warningSoft,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <AlertTriangle size={sizes.icon.xs + 2} color={colors.warning} />
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.warning, flex: 1 },
                    ]}
                  >
                    Category limits total{" "}
                    {formatMinorCurrency(parsedAllocSum, budget.currency, scale)},
                    which exceeds your total budget.
                  </Text>
                </View>
              )}

              {categories.map((cat) => (
                <View key={cat.categoryId} style={styles.catRow}>
                  <Text
                    style={[
                      typography.body,
                      { color: colors.textPrimary, flex: 1 },
                    ]}
                  >
                    {cat.name}
                    {!cat.includedInBudget ? " (Excluded)" : ""}
                  </Text>
                  <TextInput
                    value={allocInputs[cat.categoryId] ?? "0"}
                    onChangeText={(txt) =>
                      setAllocInputs((prev) => ({
                        ...prev,
                        [cat.categoryId]: txt,
                      }))
                    }
                    keyboardType="decimal-pad"
                    style={[
                      typography.body,
                      styles.allocInput,
                      {
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                        backgroundColor: colors.background,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
              ))}
            </View>

            {/* Custom Category Creation */}
            <View style={{ gap: 6 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Add Custom Category
              </Text>
              <View style={[styles.inlineRow, { gap: spacing.xs }]}>
                <TextInput
                  value={newCatName}
                  onChangeText={setNewCatName}
                  placeholder="e.g., Adventure Gear"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    typography.body,
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      color: colors.textPrimary,
                      paddingHorizontal: spacing.md,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={async () => {
                    if (!newCatName.trim()) return;
                    await onCreateCategory(newCatName.trim());
                    setNewCatName("");
                  }}
                  disabled={isSaving || !newCatName.trim()}
                  style={[
                    styles.addBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                      minWidth: sizes.touchTargetMin,
                      minHeight: sizes.touchTargetMin,
                      opacity: !newCatName.trim() ? 0.5 : 1,
                    },
                  ]}
                >
                  <Plus size={sizes.icon.md} color={colors.onPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Road Trip Overrides */}
            <View
              style={[
                styles.roadBox,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  gap: spacing.xs,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Road-Trip & Fuel Assumptions
              </Text>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Distance (km) [{rt.distanceSource}]
                </Text>
                <TextInput
                  value={distInput}
                  onChangeText={setDistInput}
                  placeholder="Optional"
                  keyboardType="decimal-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Mileage (km/unit)
                </Text>
                <TextInput
                  value={mileageInput}
                  onChangeText={setMileageInput}
                  placeholder="e.g. 15"
                  keyboardType="decimal-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Fuel Price / unit [{rt.fuelPriceSource}]
                </Text>
                <TextInput
                  value={fuelPriceInput}
                  onChangeText={setFuelPriceInput}
                  placeholder="e.g. 102"
                  keyboardType="decimal-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Number of Vehicles
                </Text>
                <TextInput
                  value={vehicleCountInput}
                  onChangeText={setVehicleCountInput}
                  keyboardType="number-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Toll Estimate [{rt.tollSource}]
                </Text>
                <TextInput
                  value={tollInput}
                  onChangeText={setTollInput}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.catRow}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Parking Estimate [{rt.parkingSource}]
                </Text>
                <TextInput
                  value={parkingInput}
                  onChangeText={setParkingInput}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  style={[
                    typography.body,
                    styles.allocInput,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Alerts Config */}
            <View style={styles.catRow}>
              <Text style={[typography.label, { color: colors.textPrimary, flex: 1 }]}>
                Budget Threshold Alerts (50%, 80%, 100%)
              </Text>
              <Switch
                value={alertsEnabled}
                onValueChange={setAlertsEnabled}
                trackColor={{ false: colors.border, true: colors.secondary }}
              />
            </View>

            <AppButton
              title={isSaving ? "Saving..." : "Save Budget Settings"}
              variant="primary"
              disabled={isSaving}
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
  sectionTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
  },
  warnBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
  },
  allocInput: {
    width: 108,
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 10,
    textAlign: "right",
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  addBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  roadBox: {
    borderWidth: 1,
  },
});
