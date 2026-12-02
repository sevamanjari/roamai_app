import React from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  StyleSheet,
} from "react-native";
import SurfaceCard from "../SurfaceCard";
import BudgetSlider from "./BudgetSlider";
import {
  calculateTotalGroupBudget,
  getTotalTravellers,
} from "../../services/tripPlannerValidation";
import type {
  AccommodationPreference,
  BudgetScope,
  CurrencyCode,
  TripPlanningState,
} from "../../types/tripPlanning";
import { useTheme } from "../../theme";

const CURRENCIES: { code: CurrencyCode; symbol: string; min: number; max: number; step: number }[] = [
  { code: "INR", symbol: "₹", min: 2000, max: 200000, step: 1000 },
  { code: "USD", symbol: "$", min: 100, max: 10000, step: 100 },
  { code: "EUR", symbol: "€", min: 100, max: 10000, step: 100 },
  { code: "GBP", symbol: "£", min: 100, max: 8000, step: 100 },
  { code: "AED", symbol: "AED ", min: 300, max: 30000, step: 250 },
];

const ACCOMMODATION_OPTIONS: { id: AccommodationPreference; label: string }[] = [
  { id: "budget", label: "Budget" },
  { id: "comfort", label: "Comfort" },
  { id: "premium", label: "Premium" },
  { id: "luxury", label: "Luxury" },
  { id: "not-required", label: "Not Required" },
];

interface Step5BudgetProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step5Budget({
  state,
  onChangeState,
}: Step5BudgetProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { budget } = state;

  const currencyMeta =
    CURRENCIES.find((c) => c.code === budget.currency) || CURRENCIES[0];
  const totalTravellers = getTotalTravellers(state);
  const totalGroupBudget = calculateTotalGroupBudget(
    budget.amount,
    budget.scope,
    totalTravellers
  );

  const formatAmount = (val: number) =>
    `${currencyMeta.symbol}${val.toLocaleString("en-IN")}`;

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    const meta = CURRENCIES.find((c) => c.code === nextCurrency) || CURRENCIES[0];
    onChangeState((prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        currency: nextCurrency,
        amount: Math.min(Math.max(meta.min * 3, meta.min), meta.max),
      },
    }));
  };

  const handleManualAmount = (text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, "");
    const parsed = digitsOnly ? Number(digitsOnly) : 0;
    onChangeState((prev) => ({
      ...prev,
      budget: { ...prev.budget, amount: parsed },
    }));
  };

  return (
    <View style={{ gap: spacing.md }}>
      <SurfaceCard style={{ gap: spacing.md }}>
        {/* Currency */}
        <View>
          <Text
            style={[
              typography.label,
              { color: colors.textPrimary, marginBottom: spacing.xs },
            ]}
          >
            Currency
          </Text>
          <View style={[styles.wrapRow, { gap: spacing.xs }]}>
            {CURRENCIES.map((cur) => {
              const isSelected = budget.currency === cur.code;
              return (
                <TouchableOpacity
                  key={cur.code}
                  onPress={() => handleCurrencyChange(cur.code)}
                  activeOpacity={0.75}
                  style={[
                    styles.chip,
                    {
                      minHeight: sizes.touchTargetMin,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.pill,
                      backgroundColor: isSelected
                        ? colors.primarySoft
                        : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected ? colors.primary : colors.textSecondary,
                      },
                    ]}
                  >
                    {cur.code}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Scope */}
        <View>
          <Text
            style={[
              typography.label,
              { color: colors.textPrimary, marginBottom: spacing.xs },
            ]}
          >
            Budget applies to
          </Text>
          <View style={[styles.row, { gap: spacing.xs }]}>
            {[
              { id: "per-person" as BudgetScope, label: "Per Person" },
              { id: "total-trip" as BudgetScope, label: "Total Trip" },
            ].map((opt) => {
              const isSelected = budget.scope === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() =>
                    onChangeState((prev) => ({
                      ...prev,
                      budget: { ...prev.budget, scope: opt.id },
                    }))
                  }
                  activeOpacity={0.75}
                  style={[
                    styles.scopeBtn,
                    {
                      minHeight: sizes.touchTargetMin,
                      borderRadius: radius.md,
                      backgroundColor: isSelected
                        ? colors.primarySoft
                        : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected ? colors.primary : colors.textPrimary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Slider & Manual Entry */}
        <View style={{ gap: spacing.xs }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Target amount ({budget.currency})
          </Text>
          <BudgetSlider
            value={budget.amount}
            min={currencyMeta.min}
            max={currencyMeta.max}
            step={currencyMeta.step}
            onChange={(amount) =>
              onChangeState((prev) => ({
                ...prev,
                budget: { ...prev.budget, amount },
              }))
            }
            formatLabel={formatAmount}
          />

          <TextInput
            style={[
              styles.input,
              typography.h3,
              {
                height: sizes.inputHeight,
                borderRadius: radius.md,
                borderColor: colors.border,
                backgroundColor: colors.background,
                color: colors.textPrimary,
                paddingHorizontal: spacing.md - 2,
                marginTop: spacing.xs,
              },
            ]}
            keyboardType="numeric"
            value={budget.amount > 0 ? String(budget.amount) : ""}
            onChangeText={handleManualAmount}
            placeholder="Enter exact budget amount"
            placeholderTextColor={colors.textMuted}
          />
        </View>

        {/* Total Group Budget Readout */}
        <View
          style={[
            styles.totalBox,
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radius.md,
              padding: spacing.md,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.primary }]}>
            Calculated total group budget ({totalTravellers}{" "}
            {totalTravellers === 1 ? "traveller" : "travellers"})
          </Text>
          <Text
            style={[
              typography.h1,
              { color: colors.primary, marginTop: 2 },
            ]}
          >
            {formatAmount(totalGroupBudget)}
          </Text>
        </View>
      </SurfaceCard>

      {/* Inclusions & Flexibility */}
      <SurfaceCard style={{ gap: spacing.xs }}>
        <View style={[styles.switchRow, { minHeight: sizes.touchTargetMin }]}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Includes transportation
          </Text>
          <Switch
            value={budget.includesTransport}
            onValueChange={(includesTransport) =>
              onChangeState((prev) => ({
                ...prev,
                budget: { ...prev.budget, includesTransport },
              }))
            }
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>

        <View style={[styles.switchRow, { minHeight: sizes.touchTargetMin }]}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Includes accommodation
          </Text>
          <Switch
            value={budget.includesAccommodation}
            onValueChange={(includesAccommodation) =>
              onChangeState((prev) => ({
                ...prev,
                budget: { ...prev.budget, includesAccommodation },
              }))
            }
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>

        <View style={[styles.switchRow, { minHeight: sizes.touchTargetMin }]}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Budget is flexible
          </Text>
          <Switch
            value={budget.isFlexible}
            onValueChange={(isFlexible) =>
              onChangeState((prev) => ({
                ...prev,
                budget: { ...prev.budget, isFlexible },
              }))
            }
            trackColor={{ false: colors.border, true: colors.secondary }}
          />
        </View>
      </SurfaceCard>

      {/* Accommodation Preference */}
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Accommodation preference
        </Text>
        <View style={[styles.wrapRow, { gap: spacing.xs }]}>
          {ACCOMMODATION_OPTIONS.map((opt) => {
            const isSelected = budget.accommodationPreference === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() =>
                  onChangeState((prev) => ({
                    ...prev,
                    budget: {
                      ...prev.budget,
                      accommodationPreference: opt.id,
                    },
                  }))
                }
                activeOpacity={0.75}
                style={[
                  styles.chip,
                  {
                    minHeight: sizes.touchTargetMin,
                    paddingHorizontal: spacing.md,
                    borderRadius: radius.pill,
                    backgroundColor: isSelected
                      ? colors.secondarySoft
                      : colors.background,
                    borderColor: isSelected ? colors.secondary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color: isSelected
                        ? colors.secondaryAccessibleText
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scopeBtn: {
    flex: 1,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
  },
  totalBox: {},
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
