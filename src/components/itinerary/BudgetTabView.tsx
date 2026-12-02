import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  Plus,
  Search,
  SlidersHorizontal,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Pencil,
  UserPlus,
  ArrowRight,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import ConfirmDialog from "../plan/ConfirmDialog";
import CategoryIcon from "../budget/CategoryIcon";
import AddExpenseModal from "../budget/AddExpenseModal";
import BudgetCustomizeModal from "../budget/BudgetCustomizeModal";
import RecordSettlementModal from "../budget/RecordSettlementModal";
import {
  FinanceService,
  type ExpenseMutationInput,
} from "../../services/financeService";
import { OfflineStorageService } from "../../services/offlineStorageService";
import { SyncEngineService } from "../../services/syncEngineService";
import type {
  AssistantModificationContext,
  SettlementSuggestionDTO,
  StoredItineraryDTO,
  TripExpenseDTO,
  TripFinanceSnapshotDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import {
  filterAndGroupExpenses,
  formatMinorCurrency,
  getCategoryDisplay,
} from "../../utils/financeHelpers";
import { useTheme } from "../../theme";

interface BudgetTabViewProps {
  record: StoredItineraryDTO;
  user?: AuthUser | null;
  selectedDayNumber?: number | null;
  offlineFinanceSnapshot?: TripFinanceSnapshotDTO | null;
  isOfflineMode?: boolean;
  hasDownloadedTrip?: boolean;
  onOfflineFinanceUpdated?: (finance: TripFinanceSnapshotDTO) => void;
  onOpenAssistant?: (context: AssistantModificationContext) => void;
}

type BudgetSubTab = "overview" | "expenses" | "split";

export default function BudgetTabView({
  record,
  user = null,
  selectedDayNumber = null,
  offlineFinanceSnapshot = null,
  isOfflineMode = false,
  hasDownloadedTrip = false,
  onOfflineFinanceUpdated,
  onOpenAssistant,
}: BudgetTabViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();

  const [subTab, setSubTab] = useState<BudgetSubTab>("overview");
  const [finance, setFinance] = useState<TripFinanceSnapshotDTO | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Modals
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TripExpenseDTO | null>(
    null
  );
  const [deletingExpense, setDeletingExpense] =
    useState<TripExpenseDTO | null>(null);
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [settlementPrefill, setSettlementPrefill] =
    useState<SettlementSuggestionDTO | null>(null);

  // Expenses filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCatId, setFilterCatId] = useState<string | null>(null);
  const [filterPayerId, setFilterPayerId] = useState<string | null>(null);
  const [filterDayNum, setFilterDayNum] = useState<number | null>(null);
  const [filterDate, setFilterDate] = useState<string | null>(null);

  // Participants & Overview accordions
  const [newParticipantName, setNewParticipantName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [showDailyBreakdown, setShowDailyBreakdown] = useState(false);

  const fetchFinance = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    if (isOfflineMode && offlineFinanceSnapshot) {
      setFinance(offlineFinanceSnapshot);
      setIsLoading(false);
      return;
    }
    try {
      const snap = await FinanceService.getTripFinance(record.id, user);
      setFinance(snap);
    } catch (err) {
      const offlinePkg = await OfflineStorageService.getDownloadedTrip(
        record.id,
        user
      ).catch(() => null);
      if (offlinePkg?.pkg.finance) {
        setFinance(offlinePkg.pkg.finance);
        setLoadError(null);
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load trip budget and expenses."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [isOfflineMode, offlineFinanceSnapshot, record.id, user]);

  useEffect(() => {
    let active = true;
    if (isOfflineMode && offlineFinanceSnapshot) {
      Promise.resolve(offlineFinanceSnapshot).then((snap) => {
        if (!active) return;
        setFinance(snap);
        setLoadError(null);
        setIsLoading(false);
      });
      return () => {
        active = false;
      };
    }

    FinanceService.getTripFinance(record.id, user)
      .then((snap) => {
        if (active) {
          setFinance(snap);
          setLoadError(null);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        const offlinePkg = await OfflineStorageService.getDownloadedTrip(
          record.id,
          user
        ).catch(() => null);
        if (active && offlinePkg?.pkg.finance) {
          setFinance(offlinePkg.pkg.finance);
          setLoadError(null);
        } else if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load trip budget and expenses."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOfflineMode, offlineFinanceSnapshot, record.id, user]);

  const dateGroups = useMemo(() => {
    if (!finance) return [];
    return filterAndGroupExpenses(finance.expenses, {
      searchQuery,
      categoryId: filterCatId,
      payerId: filterPayerId,
      dayNumber: filterDayNum,
      dateFilter: filterDate,
    });
  }, [finance, searchQuery, filterCatId, filterPayerId, filterDayNum, filterDate]);

  const uniqueExpenseDates = useMemo(() => {
    if (!finance) return [];
    return Array.from(new Set(finance.expenses.map((e) => e.expenseDate))).sort(
      (a, b) => b.localeCompare(a)
    );
  }, [finance]);

  const handleSaveExpense = async (
    payload: ExpenseMutationInput,
    editingId?: string
  ) => {
    setIsMutating(true);
    setActionError(null);
    try {
      if (isOfflineMode) {
        const res = editingId
          ? await SyncEngineService.queueOfflineExpenseUpdate(
              record.id,
              editingId,
              payload,
              user
            )
          : await SyncEngineService.queueOfflineExpenseCreate(
              record.id,
              payload,
              user
            );
        setFinance(res.updatedPkg.finance);
        onOfflineFinanceUpdated?.(res.updatedPkg.finance);
        setShowExpenseModal(false);
        setEditingExpense(null);
        return;
      }

      try {
        const res = editingId
          ? await FinanceService.updateExpense(
              record.id,
              editingId,
              payload,
              user
            )
          : await FinanceService.createExpense(record.id, payload, user);
        setFinance(res.finance);
        setShowExpenseModal(false);
        setEditingExpense(null);
      } catch (err) {
        if (hasDownloadedTrip) {
          const res = editingId
            ? await SyncEngineService.queueOfflineExpenseUpdate(
                record.id,
                editingId,
                payload,
                user
              )
            : await SyncEngineService.queueOfflineExpenseCreate(
                record.id,
                payload,
                user
              );
          setFinance(res.updatedPkg.finance);
          onOfflineFinanceUpdated?.(res.updatedPkg.finance);
          setShowExpenseModal(false);
          setEditingExpense(null);
          return;
        }
        throw err;
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!deletingExpense || isMutating) return;
    setIsMutating(true);
    setActionError(null);
    try {
      if (isOfflineMode) {
        const res = await SyncEngineService.queueOfflineExpenseDelete(
          record.id,
          deletingExpense.expenseId,
          deletingExpense.version,
          user
        );
        setFinance(res.updatedPkg.finance);
        onOfflineFinanceUpdated?.(res.updatedPkg.finance);
        setDeletingExpense(null);
        return;
      }

      try {
        const res = await FinanceService.deleteExpense(
          record.id,
          deletingExpense.expenseId,
          user
        );
        setFinance(res.finance);
        setDeletingExpense(null);
      } catch (err) {
        if (hasDownloadedTrip) {
          const res = await SyncEngineService.queueOfflineExpenseDelete(
            record.id,
            deletingExpense.expenseId,
            deletingExpense.version,
            user
          );
          setFinance(res.updatedPkg.finance);
          onOfflineFinanceUpdated?.(res.updatedPkg.finance);
          setDeletingExpense(null);
          return;
        }
        throw err;
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to delete expense."
      );
      setDeletingExpense(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveBudget = async (
    payload: Parameters<typeof FinanceService.updateBudget>[1]
  ) => {
    if (isOfflineMode) {
      throw new Error(
        "Customizing trip budget settings requires an internet connection. You can still log expenses offline."
      );
    }
    setIsMutating(true);
    setActionError(null);
    try {
      const updated = await FinanceService.updateBudget(record.id, payload, user);
      setFinance(updated);
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateCategory = async (name: string) => {
    if (isOfflineMode) {
      throw new Error(
        "Creating custom categories requires an internet connection."
      );
    }
    setIsMutating(true);
    setActionError(null);
    try {
      const updated = await FinanceService.createCustomCategory(
        record.id,
        { name },
        user
      );
      setFinance(updated);
    } finally {
      setIsMutating(false);
    }
  };

  const handleAddParticipant = async () => {
    if (isOfflineMode) {
      setActionError("Adding travellers requires an internet connection.");
      return;
    }
    const trimmed = newParticipantName.trim();
    if (!trimmed || isMutating) return;
    setIsMutating(true);
    setActionError(null);
    try {
      const updated = await FinanceService.manageParticipants(
        record.id,
        { action: "add", name: trimmed },
        user
      );
      setFinance(updated);
      setNewParticipantName("");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to add traveller."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleRenameParticipant = async (participantId: string) => {
    if (isOfflineMode) {
      setActionError("Renaming travellers requires an internet connection.");
      return;
    }
    const trimmed = renameText.trim();
    if (!trimmed || isMutating) return;
    setIsMutating(true);
    setActionError(null);
    try {
      const updated = await FinanceService.manageParticipants(
        record.id,
        { action: "rename", participantId, name: trimmed },
        user
      );
      setFinance(updated);
      setRenamingId(null);
      setRenameText("");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to rename traveller."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleRemoveParticipant = async (participantId: string) => {
    if (isOfflineMode) {
      setActionError("Removing travellers requires an internet connection.");
      return;
    }
    if (isMutating) return;
    setIsMutating(true);
    setActionError(null);
    try {
      const updated = await FinanceService.manageParticipants(
        record.id,
        { action: "remove", participantId },
        user
      );
      setFinance(updated);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to remove traveller."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleRecordSettlement = async (
    payload: Parameters<typeof FinanceService.recordSettlement>[1]
  ) => {
    if (isOfflineMode) {
      throw new Error("Recording settlements requires an internet connection.");
    }
    setIsMutating(true);
    setActionError(null);
    try {
      const res = await FinanceService.recordSettlement(
        record.id,
        payload,
        user
      );
      setFinance(res.finance);
    } finally {
      setIsMutating(false);
    }
  };

  if (isLoading) {
    return (
      <SurfaceCard style={{ alignItems: "center", paddingVertical: spacing.lg }}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: spacing.xs },
          ]}
        >
          Loading trip budget & expense ledger...
        </Text>
      </SurfaceCard>
    );
  }

  if (loadError || !finance) {
    return (
      <SurfaceCard style={{ gap: spacing.xs }}>
        <Text style={[typography.label, { color: colors.error }]}>
          Unable to Load Financial Planner
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          {loadError || "Financial records unavailable."}
        </Text>
        <AppButton
          title="Retry"
          variant="secondary"
          onPress={fetchFinance}
          iconLeft={<RefreshCw size={sizes.icon.xs} color={colors.primary} />}
        />
      </SurfaceCard>
    );
  }

  const { budget, categories, participants, expenses, settlements, balances, settlementSuggestions, dashboard } =
    finance;
  const { currency, minorUnitScale: scale } = dashboard;
  const barColor =
    dashboard.utilizationPercent > 100
      ? colors.error
      : dashboard.utilizationPercent >= 80
        ? colors.warning
        : colors.secondary;
  const progressBarPct = Math.min(100, Math.max(0, dashboard.utilizationPercent));

  const participantNameMap = new Map(
    participants.map((p) => [p.participantId, p.name])
  );

  return (
    <View style={{ gap: spacing.md }}>
      {isOfflineMode && (
        <View
          style={{
            backgroundColor: colors.warningSoft,
            borderRadius: radius.md,
            padding: spacing.sm,
          }}
        >
          <Text style={[typography.caption, { color: colors.warning }]}>
            Offline mode: you can add, edit, and delete expenses locally. Budget
            settings, participants, and settlements sync once back online.
          </Text>
        </View>
      )}

      {/* Top Action & Compact 3-Section Selector */}
      <View style={[styles.topHeaderRow, { gap: spacing.xs }]}>
        <View
          style={[
            styles.subTabBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.button,
              padding: 3,
              flex: 1,
            },
          ]}
        >
          {(["overview", "expenses", "split"] as BudgetSubTab[]).map((t) => {
            const active = subTab === t;
            const label =
              t === "overview" ? "Overview" : t === "expenses" ? "Expenses" : "Split";
            return (
              <TouchableOpacity
                key={t}
                onPress={() => setSubTab(t)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.subTabBtn,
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
                      color: active ? colors.onPrimary : colors.textSecondary,
                      fontWeight: active ? "600" : "500",
                    },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          onPress={() => {
            setEditingExpense(null);
            setShowExpenseModal(true);
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          style={[
            styles.addFab,
            {
              minHeight: sizes.touchTargetMin,
              backgroundColor: colors.primary,
              borderRadius: radius.button,
              paddingHorizontal: spacing.md,
            },
          ]}
        >
          <Plus size={sizes.icon.xs + 2} color={colors.onPrimary} />
          <Text style={[typography.label, { color: colors.onPrimary }]}>
            Add
          </Text>
        </TouchableOpacity>
      </View>

      {actionError && (
        <View
          style={{
            backgroundColor: colors.errorSoft,
            borderRadius: radius.md,
            padding: spacing.sm,
          }}
        >
          <Text style={[typography.caption, { color: colors.error }]}>
            {actionError}
          </Text>
        </View>
      )}

      {/* ==================== OVERVIEW SUB-SECTION ==================== */}
      {subTab === "overview" && (
        <View style={{ gap: spacing.md }}>
          {/* Primary Deep Ocean Blue Budget Card */}
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.card,
                padding: spacing.lg,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.onPrimary, opacity: 0.8 },
                  ]}
                >
                  Allocated Trip Budget
                </Text>
                <Text style={[typography.h1, { color: colors.onPrimary }]}>
                  {formatMinorCurrency(
                    dashboard.totalAllocatedBudgetMinor,
                    currency,
                    scale
                  )}
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {onOpenAssistant && (
                  <TouchableOpacity
                    onPress={() =>
                      onOpenAssistant({
                        entrySource: "budget",
                        selectedDayNumber,
                      })
                    }
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Ask AI to reduce trip expenses"
                    style={[
                      styles.customizePill,
                      {
                        backgroundColor: colors.ai,
                        borderRadius: radius.pill,
                        minHeight: 40,
                        paddingHorizontal: 12,
                      },
                    ]}
                  >
                    <Sparkles size={14} color={colors.onAI} />
                    <Text style={[typography.caption, { color: colors.onAI }]}>
                      Ask AI
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => setShowCustomizeModal(true)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Customize budget"
                  style={[
                    styles.customizePill,
                    {
                      backgroundColor: "rgba(255,255,255,0.16)",
                      borderRadius: radius.pill,
                      minHeight: 40,
                      paddingHorizontal: 12,
                    },
                  ]}
                >
                  <SlidersHorizontal size={14} color={colors.onPrimary} />
                  <Text style={[typography.caption, { color: colors.onPrimary }]}>
                    Customize
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Horizontal Utilization Bar */}
            <View style={{ gap: 6 }}>
              <View style={styles.heroStatsRow}>
                <Text style={[typography.caption, { color: colors.onPrimary }]}>
                  Actual Spent:{" "}
                  {formatMinorCurrency(dashboard.actualTotalMinor, currency, scale)}
                </Text>
                <Text style={[typography.caption, { color: colors.onPrimary }]}>
                  {dashboard.utilizationPercent}% used
                </Text>
              </View>
              <View
                style={[
                  styles.heroTrack,
                  { borderRadius: radius.pill },
                ]}
              >
                <View
                  style={[
                    styles.heroFill,
                    {
                      width: `${progressBarPct}%`,
                      backgroundColor:
                        dashboard.utilizationPercent > 100
                          ? colors.errorSoft
                          : dashboard.utilizationPercent >= 80
                            ? colors.accent
                            : colors.secondary,
                      borderRadius: radius.pill,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  typography.caption,
                  { color: colors.onPrimary, opacity: 0.9 },
                ]}
              >
                Remaining Budget:{" "}
                {formatMinorCurrency(
                  dashboard.remainingBudgetMinor,
                  currency,
                  scale
                )}
              </Text>
            </View>

            <View
              style={[
                styles.heroDividerRow,
                { borderTopColor: "rgba(255,255,255,0.18)" },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.onPrimary, opacity: 0.78 },
                  ]}
                >
                  Actual / Person
                </Text>
                <Text style={[typography.label, { color: colors.onPrimary }]}>
                  {formatMinorCurrency(
                    dashboard.actualPerPersonMinor,
                    currency,
                    scale
                  )}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.onPrimary, opacity: 0.78 },
                  ]}
                >
                  AI Est. Group
                </Text>
                <Text style={[typography.label, { color: colors.onPrimary }]}>
                  {dashboard.originalAiEstimatedGroupMinor !== null
                    ? formatMinorCurrency(
                        dashboard.originalAiEstimatedGroupMinor,
                        currency,
                        scale
                      )
                    : dashboard.originalAiKnownSubtotalMinor > 0
                      ? `${formatMinorCurrency(
                          dashboard.originalAiKnownSubtotalMinor,
                          currency,
                          scale
                        )}+ (partial)`
                      : "Unavailable"}
                </Text>
              </View>
            </View>
          </View>

          {/* Threshold & Overspending Alerts */}
          {dashboard.alerts.map((alert) => {
            const bg =
              alert.severity === "error"
                ? colors.errorSoft
                : alert.severity === "warning"
                  ? colors.warningSoft
                  : colors.infoSoft;
            const fg =
              alert.severity === "error"
                ? colors.error
                : alert.severity === "warning"
                  ? colors.warning
                  : colors.info;
            return (
              <View
                key={alert.id}
                style={[
                  styles.alertCard,
                  { backgroundColor: bg, borderRadius: radius.md, padding: spacing.sm },
                ]}
              >
                <AlertTriangle size={sizes.icon.sm} color={fg} />
                <Text style={[typography.caption, { color: fg, flex: 1 }]}>
                  {alert.message}
                </Text>
              </View>
            );
          })}

          {/* Forecast & Estimated vs Actual Summary */}
          <SurfaceCard style={{ gap: spacing.xs }}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Forecast & Variance
            </Text>
            {dashboard.projectedTotalMinor !== null ? (
              <>
                <Text style={[typography.body, { color: colors.textPrimary }]}>
                  Projected Total (Actual + Remaining Planned):{" "}
                  {formatMinorCurrency(
                    dashboard.projectedTotalMinor,
                    currency,
                    scale
                  )}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    {
                      color:
                        (dashboard.budgetSurplusOrShortfallMinor ?? 0) < 0
                          ? colors.warning
                          : colors.success,
                    },
                  ]}
                >
                  {(dashboard.budgetSurplusOrShortfallMinor ?? 0) < 0
                    ? `Estimated Shortfall: ${formatMinorCurrency(
                        Math.abs(dashboard.budgetSurplusOrShortfallMinor!),
                        currency,
                        scale
                      )}`
                    : `Estimated Surplus: ${formatMinorCurrency(
                        dashboard.budgetSurplusOrShortfallMinor,
                        currency,
                        scale
                      )}`}
                </Text>
              </>
            ) : (
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {dashboard.forecastIncompleteReason}
              </Text>
            )}

            {budget.roadTripAssumptions.distanceKm !== null && (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Road-trip basis: {budget.roadTripAssumptions.distanceKm} km (
                {budget.roadTripAssumptions.distanceSource}) ·{" "}
                {budget.roadTripAssumptions.estimatedFuelCostMinor !== null
                  ? `Fuel est. ${formatMinorCurrency(
                      budget.roadTripAssumptions.estimatedFuelCostMinor,
                      currency,
                      scale
                    )} (${budget.roadTripAssumptions.fuelPriceSource})`
                  : "Fuel cost awaiting mileage/price"}
              </Text>
            )}
          </SurfaceCard>

          {/* Category-wise Est vs Actual */}
          <SurfaceCard style={{ gap: spacing.md }}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Category Spending
            </Text>
            {dashboard.categoryComparisons.map((cat) => {
              const pct =
                cat.allocatedMinor > 0
                  ? Math.min(100, Math.round((cat.actualMinor / cat.allocatedMinor) * 100))
                  : cat.actualMinor > 0
                    ? 100
                    : 0;
              const catBarColor = cat.isOverspent
                ? colors.error
                : cat.utilizationPercent >= 80
                  ? colors.warning
                  : barColor;

              return (
                <View key={cat.categoryId} style={{ gap: 4 }}>
                  <View style={styles.catHeader}>
                    <View style={styles.catNameRow}>
                      <CategoryIcon
                        iconKey={cat.iconKey}
                        size={sizes.icon.xs + 2}
                        color={colors.secondary}
                      />
                      <Text
                        style={[typography.label, { color: colors.textPrimary }]}
                      >
                        {cat.name}
                      </Text>
                    </View>
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: cat.isOverspent
                            ? colors.error
                            : colors.textPrimary,
                        },
                      ]}
                    >
                      {formatMinorCurrency(cat.actualMinor, currency, scale)} /{" "}
                      {formatMinorCurrency(cat.allocatedMinor, currency, scale)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.catTrack,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    {pct > 0 && (
                      <View
                        style={[
                          styles.catFill,
                          {
                            width: `${pct}%`,
                            backgroundColor: catBarColor,
                            borderRadius: radius.pill,
                          },
                        ]}
                      />
                    )}
                  </View>

                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    AI Est:{" "}
                    {cat.aiEstimatedMinor !== null
                      ? formatMinorCurrency(cat.aiEstimatedMinor, currency, scale)
                      : "Unavailable"}
                    {!cat.includedInBudget ? " · Excluded in setup" : ""}
                  </Text>
                </View>
              );
            })}
          </SurfaceCard>

          {/* Day-wise Est vs Actual */}
          <SurfaceCard padded={false}>
            <TouchableOpacity
              onPress={() => setShowDailyBreakdown((v) => !v)}
              activeOpacity={0.75}
              style={[
                styles.accordionHeader,
                {
                  minHeight: sizes.touchTargetMin,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Day-wise Estimated vs Actual
              </Text>
              {showDailyBreakdown ? (
                <ChevronUp size={sizes.icon.sm} color={colors.textMuted} />
              ) : (
                <ChevronDown size={sizes.icon.sm} color={colors.textMuted} />
              )}
            </TouchableOpacity>
            {showDailyBreakdown && (
              <View
                style={{
                  borderTopColor: colors.divider,
                  borderTopWidth: 1,
                  padding: spacing.md,
                  gap: spacing.xs,
                }}
              >
                {dashboard.dayComparisons.map((dc) => (
                  <View key={`dc-${dc.dayNumber}`} style={styles.catHeader}>
                    <Text
                      style={[typography.label, { color: colors.textPrimary }]}
                    >
                      Day {dc.dayNumber}
                    </Text>
                    <Text
                      style={[typography.caption, { color: colors.textSecondary }]}
                    >
                      Actual: {formatMinorCurrency(dc.actualSpentMinor, currency, scale)}{" "}
                      · Est:{" "}
                      {dc.estimatedDailyMinor !== null
                        ? formatMinorCurrency(
                            dc.estimatedDailyMinor,
                            currency,
                            scale
                          )
                        : "Unavailable"}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </SurfaceCard>
        </View>
      )}

      {/* ==================== EXPENSES SUB-SECTION ==================== */}
      {subTab === "expenses" && (
        <View style={{ gap: spacing.md }}>
          {/* Search & Filters */}
          <SurfaceCard style={{ gap: spacing.xs }}>
            <View
              style={[
                styles.searchRow,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.sm,
                },
              ]}
            >
              <Search size={sizes.icon.sm} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search expense descriptions..."
                placeholderTextColor={colors.textMuted}
                style={[
                  typography.body,
                  { flex: 1, height: 44, color: colors.textPrimary },
                ]}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              <TouchableOpacity
                onPress={() => {
                  setFilterCatId(null);
                  setFilterPayerId(null);
                  setFilterDayNum(null);
                  setFilterDate(null);
                }}
                style={[
                  styles.filterChip,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                    borderRadius: radius.pill,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  All
                </Text>
              </TouchableOpacity>

              {categories.map((cat) => {
                const active = filterCatId === cat.categoryId;
                return (
                  <TouchableOpacity
                    key={`fc-${cat.categoryId}`}
                    onPress={() =>
                      setFilterCatId(active ? null : cat.categoryId)
                    }
                    style={[
                      styles.filterChip,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surface,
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
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {participants.map((p) => {
                const active = filterPayerId === p.participantId;
                return (
                  <TouchableOpacity
                    key={`fp-${p.participantId}`}
                    onPress={() =>
                      setFilterPayerId(active ? null : p.participantId)
                    }
                    style={[
                      styles.filterChip,
                      {
                        borderColor: active ? colors.secondary : colors.border,
                        backgroundColor: active
                          ? colors.secondarySoft
                          : colors.surface,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: active ? colors.secondary : colors.textPrimary,
                        },
                      ]}
                    >
                      Paid: {p.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {record.itinerary.days.map((d) => {
                const active = filterDayNum === d.dayNumber;
                return (
                  <TouchableOpacity
                    key={`fd-${d.dayNumber}`}
                    onPress={() =>
                      setFilterDayNum(active ? null : d.dayNumber)
                    }
                    style={[
                      styles.filterChip,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surface,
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
                      Day {d.dayNumber}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {uniqueExpenseDates.map((dateStr) => {
                const active = filterDate === dateStr;
                return (
                  <TouchableOpacity
                    key={`fdt-${dateStr}`}
                    onPress={() => setFilterDate(active ? null : dateStr)}
                    style={[
                      styles.filterChip,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surface,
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
                      {dateStr}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </SurfaceCard>

          {dateGroups.length === 0 ? (
            <SurfaceCard style={{ alignItems: "center", gap: spacing.xs }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {expenses.length === 0
                  ? "No expenses recorded yet"
                  : "No matching expenses"}
              </Text>
              <Text
                style={[
                  typography.body,
                  { color: colors.textSecondary, textAlign: "center" },
                ]}
              >
                {expenses.length === 0
                  ? "Tap Add to log meals, stays, fuel, or group splits."
                  : "Try clearing search or category filters."}
              </Text>
            </SurfaceCard>
          ) : (
            dateGroups.map((grp) => (
              <View key={grp.date} style={{ gap: spacing.xs }}>
                <View style={styles.catHeader}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {grp.date}
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.secondary }]}
                  >
                    Day Total:{" "}
                    {formatMinorCurrency(grp.dailyTotalMinor, currency, scale)}
                  </Text>
                </View>

                {grp.expenses.map((exp) => {
                  const cat = getCategoryDisplay(categories, exp.categoryId);
                  const payerName =
                    participantNameMap.get(exp.paidByParticipantId) || "Unknown";

                  return (
                    <SurfaceCard key={exp.expenseId} style={{ padding: spacing.md, gap: 6 }}>
                      <View style={styles.expenseTopRow}>
                        <View
                          style={[
                            styles.catBadge,
                            {
                              backgroundColor: colors.secondarySoft,
                              borderRadius: radius.md,
                            },
                          ]}
                        >
                          <CategoryIcon
                            iconKey={cat.iconKey}
                            size={sizes.icon.sm}
                            color={colors.secondary}
                          />
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              typography.label,
                              { color: colors.textPrimary },
                            ]}
                          >
                            {exp.description}
                          </Text>
                          <Text
                            style={[
                              typography.caption,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Paid by {payerName} · {exp.splitMethod} split
                            {exp.dayNumber ? ` · Day ${exp.dayNumber}` : ""}
                          </Text>
                        </View>

                        <Text
                          style={[
                            typography.label,
                            { color: colors.textPrimary },
                          ]}
                        >
                          {formatMinorCurrency(exp.amountMinor, currency, scale)}
                        </Text>
                      </View>

                      <View style={styles.expenseActions}>
                        <TouchableOpacity
                          onPress={() => {
                            setEditingExpense(exp);
                            setShowExpenseModal(true);
                          }}
                          style={styles.miniActionBtn}
                        >
                          <Pencil size={14} color={colors.primary} />
                          <Text
                            style={[typography.caption, { color: colors.primary }]}
                          >
                            Edit
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setDeletingExpense(exp)}
                          style={styles.miniActionBtn}
                        >
                          <Trash2 size={14} color={colors.error} />
                          <Text
                            style={[typography.caption, { color: colors.error }]}
                          >
                            Delete
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </SurfaceCard>
                  );
                })}
              </View>
            ))
          )}
        </View>
      )}

      {/* ==================== SPLIT SUB-SECTION ==================== */}
      {subTab === "split" && (
        <View style={{ gap: spacing.md }}>
          {/* Participants & Net Balances */}
          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Travellers & Balances
            </Text>

            <View style={[styles.inlineRow, { gap: spacing.xs }]}>
              <TextInput
                value={newParticipantName}
                onChangeText={setNewParticipantName}
                placeholder="Add named traveller..."
                placeholderTextColor={colors.textMuted}
                style={[
                  typography.body,
                  {
                    flex: 1,
                    minHeight: 44,
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    paddingHorizontal: spacing.sm,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={handleAddParticipant}
                disabled={isMutating || !newParticipantName.trim()}
                style={[
                  styles.addFab,
                  {
                    minHeight: 44,
                    backgroundColor: colors.primary,
                    borderRadius: radius.md,
                    paddingHorizontal: spacing.sm,
                    opacity: !newParticipantName.trim() ? 0.5 : 1,
                  },
                ]}
              >
                <UserPlus size={sizes.icon.sm} color={colors.onPrimary} />
              </TouchableOpacity>
            </View>

            {balances.map((b) => {
              const isCreditor = b.netBalanceMinor > 0;
              const isDebtor = b.netBalanceMinor < 0;
              return (
                <View
                  key={b.participantId}
                  style={[
                    styles.balanceRow,
                    { borderTopColor: colors.divider, paddingTop: spacing.xs },
                  ]}
                >
                  {renamingId === b.participantId ? (
                    <View style={[styles.inlineRow, { gap: 6, flex: 1 }]}>
                      <TextInput
                        value={renameText}
                        onChangeText={setRenameText}
                        style={[
                          typography.body,
                          {
                            flex: 1,
                            height: 40,
                            borderWidth: 1,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            paddingHorizontal: 8,
                            color: colors.textPrimary,
                          },
                        ]}
                      />
                      <TouchableOpacity
                        onPress={() => handleRenameParticipant(b.participantId)}
                      >
                        <Text style={[typography.caption, { color: colors.primary }]}>
                          Save
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setRenamingId(null)}>
                        <Text style={[typography.caption, { color: colors.textMuted }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[typography.label, { color: colors.textPrimary }]}
                        >
                          {b.name}
                        </Text>
                        <Text
                          style={[
                            typography.caption,
                            { color: colors.textSecondary },
                          ]}
                        >
                          Paid{" "}
                          {formatMinorCurrency(
                            b.totalPaidMinor,
                            currency,
                            scale
                          )}{" "}
                          · Share{" "}
                          {formatMinorCurrency(
                            b.totalAllocatedMinor,
                            currency,
                            scale
                          )}
                        </Text>
                      </View>

                      <View style={{ alignItems: "flex-end", gap: 4 }}>
                        <Text
                          style={[
                            typography.label,
                            {
                              color: isCreditor
                                ? colors.success
                                : isDebtor
                                  ? colors.warning
                                  : colors.textMuted,
                            },
                          ]}
                        >
                          {isCreditor
                            ? `+${formatMinorCurrency(
                                b.netBalanceMinor,
                                currency,
                                scale
                              )}`
                            : isDebtor
                              ? formatMinorCurrency(
                                  b.netBalanceMinor,
                                  currency,
                                  scale
                                )
                              : "Settled"}
                        </Text>

                        <View style={[styles.inlineRow, { gap: 10 }]}>
                          <TouchableOpacity
                            onPress={() => {
                              setRenamingId(b.participantId);
                              setRenameText(b.name);
                            }}
                          >
                            <Text
                              style={[
                                typography.caption,
                                { color: colors.primary },
                              ]}
                            >
                              Rename
                            </Text>
                          </TouchableOpacity>
                          {!b.isOwner && (
                            <TouchableOpacity
                              onPress={() =>
                                handleRemoveParticipant(b.participantId)
                              }
                            >
                              <Text
                                style={[
                                  typography.caption,
                                  { color: colors.error },
                                ]}
                              >
                                Remove
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    </>
                  )}
                </View>
              );
            })}
          </SurfaceCard>

          {/* Suggested Settlements */}
          <SurfaceCard style={{ gap: spacing.sm }}>
            <View style={styles.catHeader}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Suggested Settlements
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setSettlementPrefill(null);
                  setShowSettlementModal(true);
                }}
              >
                <Text style={[typography.caption, { color: colors.primary }]}>
                  Custom Settle
                </Text>
              </TouchableOpacity>
            </View>

            {settlementSuggestions.length === 0 ? (
              <View style={[styles.inlineRow, { gap: 6 }]}>
                <CheckCircle2 size={sizes.icon.sm} color={colors.success} />
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  All group balances are currently settled.
                </Text>
              </View>
            ) : (
              settlementSuggestions.map((s, idx) => (
                <View
                  key={`sug-${idx}`}
                  style={[
                    styles.suggestionRow,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <View style={[styles.inlineRow, { gap: 4 }]}>
                      <Text
                        style={[typography.label, { color: colors.textPrimary }]}
                      >
                        {s.fromName}
                      </Text>
                      <ArrowRight size={14} color={colors.textMuted} />
                      <Text
                        style={[typography.label, { color: colors.textPrimary }]}
                      >
                        {s.toName}
                      </Text>
                    </View>
                    <Text
                      style={[typography.caption, { color: colors.secondary }]}
                    >
                      {formatMinorCurrency(s.amountMinor, currency, scale)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => {
                      setSettlementPrefill(s);
                      setShowSettlementModal(true);
                    }}
                    style={[
                      styles.settleBtn,
                      {
                        backgroundColor: colors.primary,
                        borderRadius: radius.button,
                      },
                    ]}
                  >
                    <Text
                      style={[typography.caption, { color: colors.onPrimary }]}
                    >
                      Record
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </SurfaceCard>

          {/* Settlement History */}
          {settlements.length > 0 && (
            <SurfaceCard style={{ gap: spacing.xs }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Settlement History
              </Text>
              {settlements.map((st) => (
                <View key={st.settlementId} style={styles.catHeader}>
                  <Text
                    style={[typography.body, { color: colors.textSecondary }]}
                  >
                    {participantNameMap.get(st.fromParticipantId) || "Someone"} →{" "}
                    {participantNameMap.get(st.toParticipantId) || "Someone"}
                  </Text>
                  <Text style={[typography.label, { color: colors.success }]}>
                    {formatMinorCurrency(st.amountMinor, currency, scale)}
                  </Text>
                </View>
              ))}
            </SurfaceCard>
          )}
        </View>
      )}

      {/* Modals */}
      {showExpenseModal && (
        <AddExpenseModal
          visible={showExpenseModal}
          currency={currency}
          minorScale={scale}
          totalDays={record.itinerary.totalDurationDays}
          defaultDayNumber={selectedDayNumber}
          categories={categories}
          participants={participants}
          editingExpense={editingExpense}
          isSubmitting={isMutating}
          onClose={() => {
            setShowExpenseModal(false);
            setEditingExpense(null);
          }}
          onSubmit={handleSaveExpense}
        />
      )}

      {showCustomizeModal && (
        <BudgetCustomizeModal
          visible={showCustomizeModal}
          budget={budget}
          categories={categories}
          isSaving={isMutating}
          onClose={() => setShowCustomizeModal(false)}
          onSaveBudget={handleSaveBudget}
          onCreateCategory={handleCreateCategory}
        />
      )}

      {showSettlementModal && (
        <RecordSettlementModal
          visible={showSettlementModal}
          currency={currency}
          minorScale={scale}
          participants={participants}
          initialSuggestion={settlementPrefill}
          isSubmitting={isMutating}
          onClose={() => {
            setShowSettlementModal(false);
            setSettlementPrefill(null);
          }}
          onRecordSettlement={handleRecordSettlement}
        />
      )}

      <ConfirmDialog
        visible={Boolean(deletingExpense)}
        title="Delete Expense?"
        message="This will remove the expense and recalculate participant balances and settlements."
        confirmLabel={isMutating ? "Deleting..." : "Delete"}
        confirmVariant="danger"
        onCancel={() => setDeletingExpense(null)}
        onConfirm={handleDeleteExpense}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  subTabBar: {
    flexDirection: "row",
    borderWidth: 1,
  },
  subTabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  addFab: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  heroCard: {},
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  customizePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heroStatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  heroTrack: {
    height: 8,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },
  heroFill: {
    height: "100%",
  },
  heroDividerRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 4,
  },
  alertCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  catNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  catTrack: {
    height: 7,
    overflow: "hidden",
  },
  catFill: {
    height: "100%",
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  filterChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  expenseTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  catBadge: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  expenseActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 16,
  },
  miniActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  balanceRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  settleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
});
