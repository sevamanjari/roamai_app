import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Calendar, Clock } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import CounterRow from "./CounterRow";
import DateCalendarModal from "./DateCalendarModal";
import { VISIT_MONTHS } from "../../data/destinations";
import { calculateInclusiveDays } from "../../services/tripPlannerValidation";
import type { VisitMonth } from "../../types/destination";
import type { DateMode, TripPlanningState } from "../../types/tripPlanning";
import { useTheme } from "../../theme";

interface Step2TravelDatesProps {
  state: TripPlanningState;
  onChangeState: (updater: (prev: TripPlanningState) => TripPlanningState) => void;
}

export default function Step2TravelDates({
  state,
  onChangeState,
}: Step2TravelDatesProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [calendarField, setCalendarField] = useState<"start" | "end" | null>(
    null
  );

  const setDateMode = (dateMode: DateMode) => {
    onChangeState((prev) => ({
      ...prev,
      dates: { ...prev.dates, dateMode },
    }));
  };

  const inclusiveDays = calculateInclusiveDays(
    state.dates.startDate,
    state.dates.endDate
  );

  const handleSelectDate = (isoDate: string) => {
    if (calendarField === "start") {
      onChangeState((prev) => {
        const shouldResetEnd =
          prev.dates.endDate && prev.dates.endDate < isoDate;
        return {
          ...prev,
          dates: {
            ...prev.dates,
            startDate: isoDate,
            endDate: shouldResetEnd ? isoDate : prev.dates.endDate,
          },
        };
      });
    } else if (calendarField === "end") {
      onChangeState((prev) => ({
        ...prev,
        dates: { ...prev.dates, endDate: isoDate },
      }));
    }
  };

  const togglePreferredMonth = (month: VisitMonth) => {
    onChangeState((prev) => ({
      ...prev,
      dates: {
        ...prev.dates,
        preferredMonth: prev.dates.preferredMonth === month ? null : month,
      },
    }));
  };

  return (
    <View style={{ gap: spacing.md }}>
      <SurfaceCard>
        <Text
          style={[
            typography.label,
            { color: colors.textPrimary, marginBottom: spacing.xs },
          ]}
        >
          Are your travel dates fixed or flexible?
        </Text>
        <View style={[styles.row, { gap: spacing.xs }]}>
          {[
            { id: "fixed" as DateMode, label: "Fixed Dates", icon: Calendar },
            { id: "flexible" as DateMode, label: "Flexible Duration", icon: Clock },
          ].map((opt) => {
            const Icon = opt.icon;
            const isSelected = state.dates.dateMode === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() => setDateMode(opt.id)}
                activeOpacity={0.75}
                style={[
                  styles.modeBtn,
                  {
                    minHeight: sizes.touchTargetMin,
                    borderRadius: radius.md,
                    backgroundColor: isSelected
                      ? colors.primarySoft
                      : colors.background,
                    borderColor: isSelected ? colors.primary : colors.border,
                    gap: spacing.xs,
                  },
                ]}
              >
                <Icon
                  size={sizes.icon.sm}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    typography.label,
                    { color: isSelected ? colors.primary : colors.textPrimary },
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SurfaceCard>

      {state.dates.dateMode === "fixed" ? (
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={[styles.row, { gap: spacing.sm }]}>
            <View style={styles.dateCol}>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginBottom: 4 },
                ]}
              >
                Departure date
              </Text>
              <TouchableOpacity
                onPress={() => setCalendarField("start")}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Select departure date"
                style={[
                  styles.dateField,
                  {
                    minHeight: sizes.inputHeight,
                    paddingHorizontal: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: colors.background,
                    borderColor: state.dates.startDate
                      ? colors.primary
                      : colors.border,
                    gap: spacing.xs,
                  },
                ]}
              >
                <Calendar size={sizes.icon.sm} color={colors.primary} />
                <Text
                  style={[
                    typography.label,
                    {
                      color: state.dates.startDate
                        ? colors.textPrimary
                        : colors.textMuted,
                    },
                  ]}
                >
                  {state.dates.startDate || "Select date"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.dateCol}>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginBottom: 4 },
                ]}
              >
                Return date
              </Text>
              <TouchableOpacity
                onPress={() => setCalendarField("end")}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Select return date"
                style={[
                  styles.dateField,
                  {
                    minHeight: sizes.inputHeight,
                    paddingHorizontal: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: colors.background,
                    borderColor: state.dates.endDate
                      ? colors.primary
                      : colors.border,
                    gap: spacing.xs,
                  },
                ]}
              >
                <Calendar size={sizes.icon.sm} color={colors.primary} />
                <Text
                  style={[
                    typography.label,
                    {
                      color: state.dates.endDate
                        ? colors.textPrimary
                        : colors.textMuted,
                    },
                  ]}
                >
                  {state.dates.endDate || "Select date"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {inclusiveDays !== null && (
            <View
              style={[
                styles.durationPill,
                {
                  backgroundColor: colors.secondarySoft,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              <Text
                style={[
                  typography.label,
                  { color: colors.secondaryAccessibleText },
                ]}
              >
                Calculated duration: {inclusiveDays}{" "}
                {inclusiveDays === 1 ? "day" : "days"} (inclusive)
              </Text>
            </View>
          )}
        </SurfaceCard>
      ) : (
        <SurfaceCard style={{ gap: spacing.md }}>
          <CounterRow
            label="Available travel days"
            subtitle="Choose between 1 and 30 days"
            value={state.dates.flexibleDays}
            min={1}
            max={30}
            onChange={(flexibleDays) =>
              onChangeState((prev) => ({
                ...prev,
                dates: { ...prev.dates, flexibleDays },
              }))
            }
          />

          <View>
            <Text
              style={[
                typography.label,
                { color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Preferred travel month (optional)
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs }]}>
              {VISIT_MONTHS.map((month) => {
                const isSelected = state.dates.preferredMonth === month;
                return (
                  <TouchableOpacity
                    key={month}
                    onPress={() => togglePreferredMonth(month)}
                    activeOpacity={0.75}
                    style={[
                      styles.monthChip,
                      {
                        minHeight: sizes.touchTargetMin,
                        minWidth: 56,
                        paddingHorizontal: spacing.sm,
                        borderRadius: radius.pill,
                        backgroundColor: isSelected
                          ? colors.secondarySoft
                          : colors.background,
                        borderColor: isSelected
                          ? colors.secondary
                          : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.label,
                        {
                          color: isSelected
                            ? colors.secondaryAccessibleText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {month}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </SurfaceCard>
      )}

      <DateCalendarModal
        visible={calendarField !== null}
        title={
          calendarField === "start"
            ? "Select Departure Date"
            : "Select Return Date"
        }
        selectedDate={
          calendarField === "start"
            ? state.dates.startDate
            : state.dates.endDate
        }
        minDate={
          calendarField === "end" ? state.dates.startDate || undefined : undefined
        }
        onClose={() => setCalendarField(null)}
        onSelectDate={handleSelectDate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
  },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  dateCol: {
    flex: 1,
  },
  dateField: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  durationPill: {
    alignItems: "center",
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  monthChip: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
