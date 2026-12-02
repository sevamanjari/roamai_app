import React, { useMemo, useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
} from "react-native";
import { ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { useTheme } from "../../theme";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function toIsoDate(year: number, monthZeroIdx: number, day: number): string {
  return `${year}-${pad2(monthZeroIdx + 1)}-${pad2(day)}`;
}

interface DateCalendarModalProps {
  visible: boolean;
  title: string;
  selectedDate: string;
  minDate?: string;
  onClose: () => void;
  onSelectDate: (isoDate: string) => void;
}

/**
 * Pure React Native calendar month modal outputting YYYY-MM-DD strings.
 */
export default function DateCalendarModal({
  visible,
  title,
  selectedDate,
  minDate,
  onClose,
  onSelectDate,
}: DateCalendarModalProps) {
  const { colors, typography, spacing, radius, sizes, shadows } = useTheme();
  const initialDate = useMemo(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m] = selectedDate.split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [selectedDate]);

  const [viewYear, setViewYear] = useState<number>(initialDate.year);
  const [viewMonth, setViewMonth] = useState<number>(initialDate.month);

  const cells = useMemo(() => {
    const firstDayWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const list: (number | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i += 1) {
      list.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      list.push(d);
    }
    while (list.length % 7 !== 0) {
      list.push(null);
    }
    return list;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
            shadows.md,
          ]}
        >
          <View style={styles.header}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {title}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
              accessibilityRole="button"
              accessibilityLabel="Close calendar"
            >
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={[styles.monthNav, { marginVertical: spacing.xs }]}>
            <TouchableOpacity
              onPress={() => shiftMonth(-1)}
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <ChevronLeft size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>

            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>

            <TouchableOpacity
              onPress={() => shiftMonth(1)}
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <ChevronRight size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.gridRow}>
            {WEEKDAYS.map((wd) => (
              <Text
                key={wd}
                style={[
                  styles.weekdayCell,
                  typography.caption,
                  { color: colors.textMuted },
                ]}
              >
                {wd}
              </Text>
            ))}
          </View>

          <View style={styles.daysGrid}>
            {cells.map((day, idx) => {
              if (!day) {
                return <View key={`empty-${idx}`} style={styles.dayCell} />;
              }
              const iso = toIsoDate(viewYear, viewMonth, day);
              const isSelected = iso === selectedDate;
              const isBeforeMin = Boolean(minDate && iso < minDate);

              return (
                <TouchableOpacity
                  key={iso}
                  disabled={isBeforeMin}
                  onPress={() => {
                    onSelectDate(iso);
                    onClose();
                  }}
                  activeOpacity={0.75}
                  style={[
                    styles.dayCell,
                    {
                      borderRadius: radius.sm,
                      backgroundColor: isSelected
                        ? colors.primary
                        : "transparent",
                      opacity: isBeforeMin ? 0.35 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isSelected
                          ? colors.onPrimary
                          : colors.textPrimary,
                      },
                    ]}
                  >
                    {day}
                  </Text>
                </TouchableOpacity>
              );
            })}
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
  card: {
    width: "100%",
    maxWidth: 360,
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  gridRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  weekdayCell: {
    width: "14.285%",
    textAlign: "center",
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCell: {
    width: "14.285%",
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
});
