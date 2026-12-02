import assert from "node:assert/strict";
import test from "node:test";
import type { ExpenseCategoryDTO, TripExpenseDTO } from "../types/aiItinerary";
import {
  filterAndGroupExpenses,
  formatMinorCurrency,
  formatMinorToInput,
  getCategoryDisplay,
  parseMajorToMinor,
} from "./financeHelpers";

const SAMPLE_EXPENSES: TripExpenseDTO[] = [
  {
    expenseId: "exp-1",
    itineraryId: "it-1",
    currency: "INR",
    amountMinor: 125050,
    categoryId: "food",
    description: "Riverside Cafe Dinner",
    expenseDate: "2026-12-10",
    dayNumber: 1,
    paidByParticipantId: "p1",
    paymentMethod: "upi",
    splitMethod: "equal",
    shares: [
      { participantId: "p1", amountMinor: 62525 },
      { participantId: "p2", amountMinor: 62525 },
    ],
    notes: "Included trout dinner",
    version: 1,
    createdAt: "2026-12-10T15:00:00Z",
    updatedAt: "2026-12-10T15:00:00Z",
  },
  {
    expenseId: "exp-2",
    itineraryId: "it-1",
    currency: "INR",
    amountMinor: 300000,
    categoryId: "fuel",
    description: "Petrol Highway Refill",
    expenseDate: "2026-12-11",
    dayNumber: 2,
    paidByParticipantId: "p2",
    paymentMethod: "card",
    splitMethod: "equal",
    shares: [
      { participantId: "p1", amountMinor: 150000 },
      { participantId: "p2", amountMinor: 150000 },
    ],
    version: 1,
    createdAt: "2026-12-11T09:00:00Z",
    updatedAt: "2026-12-11T09:00:00Z",
  },
  {
    expenseId: "exp-3",
    itineraryId: "it-1",
    currency: "INR",
    amountMinor: 50000,
    categoryId: "food",
    description: "Morning Chai & Snacks",
    expenseDate: "2026-12-11",
    dayNumber: 2,
    paidByParticipantId: "p1",
    paymentMethod: "cash",
    splitMethod: "personal",
    shares: [{ participantId: "p1", amountMinor: 50000 }],
    version: 1,
    createdAt: "2026-12-11T08:00:00Z",
    updatedAt: "2026-12-11T08:00:00Z",
  },
];

test("formatMinorCurrency formats positive, negative, fractional paise, and unknown values safely", () => {
  assert.equal(formatMinorCurrency(null, "INR"), "Unavailable");
  assert.equal(formatMinorCurrency(undefined, "INR"), "Unavailable");
  assert.equal(formatMinorCurrency(150000, "INR"), "INR 1,500");
  assert.equal(formatMinorCurrency(125050, "INR"), "INR 1,250.50");
  assert.equal(formatMinorCurrency(-50000, "INR"), "-INR 500");
  assert.equal(formatMinorCurrency(1234, "USD"), "USD 12.34");
});

test("parseMajorToMinor & formatMinorToInput convert accurately", () => {
  assert.equal(parseMajorToMinor(""), null);
  assert.equal(parseMajorToMinor("-10"), null);
  assert.equal(parseMajorToMinor("1,250.50"), 125050);
  assert.equal(parseMajorToMinor("3000"), 300000);
  assert.equal(formatMinorToInput(125050), "1250.50");
  assert.equal(formatMinorToInput(300000), "3000");
  assert.equal(formatMinorToInput(null), "");
});

test("filterAndGroupExpenses sorts newest date first and applies category, payer, day, and search filters", () => {
  const allGroups = filterAndGroupExpenses(SAMPLE_EXPENSES, {});
  assert.equal(allGroups.length, 2);
  assert.equal(allGroups[0].date, "2026-12-11");
  assert.equal(allGroups[0].dailyTotalMinor, 350000);
  assert.equal(allGroups[1].date, "2026-12-10");
  assert.equal(allGroups[1].dailyTotalMinor, 125050);

  const foodOnly = filterAndGroupExpenses(SAMPLE_EXPENSES, {
    categoryId: "food",
  });
  assert.equal(foodOnly.length, 2);
  assert.equal(foodOnly[0].dailyTotalMinor, 50000);

  const p2Only = filterAndGroupExpenses(SAMPLE_EXPENSES, {
    payerId: "p2",
  });
  assert.equal(p2Only.length, 1);
  assert.equal(p2Only[0].expenses[0].expenseId, "exp-2");

  const searchNotes = filterAndGroupExpenses(SAMPLE_EXPENSES, {
    searchQuery: "trout",
  });
  assert.equal(searchNotes.length, 1);
  assert.equal(searchNotes[0].expenses[0].expenseId, "exp-1");

  const day2Only = filterAndGroupExpenses(SAMPLE_EXPENSES, {
    dayNumber: 2,
  });
  assert.equal(day2Only.length, 1);
  assert.equal(day2Only[0].expenses.length, 2);
});

test("getCategoryDisplay falls back cleanly for unknown category ids", () => {
  const cats: ExpenseCategoryDTO[] = [
    {
      categoryId: "food",
      name: "Food & Dining",
      iconKey: "utensils",
      isSystem: true,
      includedInBudget: true,
      sortOrder: 3,
    },
  ];
  assert.equal(getCategoryDisplay(cats, "food").name, "Food & Dining");
  assert.equal(getCategoryDisplay(cats, "missing").iconKey, "tag");
});
