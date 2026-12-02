import type {
  ExpenseCategoryDTO,
  TripExpenseDTO,
} from "../types/aiItinerary";

export function formatMinorCurrency(
  amountMinor: number | null | undefined,
  currency: string = "INR",
  minorScale = 100
): string {
  if (amountMinor === null || amountMinor === undefined || Number.isNaN(amountMinor)) {
    return "Unavailable";
  }
  const major = amountMinor / minorScale;
  const hasCents = amountMinor % minorScale !== 0;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const sign = major < 0 ? "-" : "";
  const formatted = Math.abs(major).toLocaleString(locale, {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${sign}${currency} ${formatted}`;
}

export function parseMajorToMinor(
  input: string,
  minorScale = 100
): number | null {
  const cleaned = input.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return Math.round(val * minorScale);
}

export function formatMinorToInput(
  amountMinor: number | null | undefined,
  minorScale = 100
): string {
  if (amountMinor === null || amountMinor === undefined) return "";
  const major = amountMinor / minorScale;
  return Number.isInteger(major) ? String(major) : major.toFixed(2);
}

export interface ExpenseDateGroup {
  date: string;
  dailyTotalMinor: number;
  expenses: TripExpenseDTO[];
}

export function filterAndGroupExpenses(
  expenses: TripExpenseDTO[],
  filters: {
    searchQuery?: string;
    categoryId?: string | null;
    payerId?: string | null;
    dayNumber?: number | null;
    dateFilter?: string | null;
  }
): ExpenseDateGroup[] {
  const q = filters.searchQuery?.trim().toLowerCase() ?? "";

  const filtered = expenses.filter((exp) => {
    if (filters.categoryId && exp.categoryId !== filters.categoryId) {
      return false;
    }
    if (filters.payerId && exp.paidByParticipantId !== filters.payerId) {
      return false;
    }
    if (
      filters.dayNumber !== undefined &&
      filters.dayNumber !== null &&
      exp.dayNumber !== filters.dayNumber
    ) {
      return false;
    }
    if (filters.dateFilter && exp.expenseDate !== filters.dateFilter) {
      return false;
    }
    if (
      q &&
      !exp.description.toLowerCase().includes(q) &&
      !(exp.notes ?? "").toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const groupMap = new Map<string, TripExpenseDTO[]>();
  for (const exp of filtered) {
    const bucket = groupMap.get(exp.expenseDate);
    if (bucket) bucket.push(exp);
    else groupMap.set(exp.expenseDate, [exp]);
  }

  return Array.from(groupMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => ({
      date,
      dailyTotalMinor: list.reduce((sum, e) => sum + e.amountMinor, 0),
      expenses: list,
    }));
}

export function getCategoryDisplay(
  categories: ExpenseCategoryDTO[],
  categoryId: string
): ExpenseCategoryDTO {
  return (
    categories.find((c) => c.categoryId === categoryId) ?? {
      categoryId,
      name: categoryId,
      iconKey: "tag",
      isSystem: false,
      includedInBudget: true,
      sortOrder: 999,
    }
  );
}
