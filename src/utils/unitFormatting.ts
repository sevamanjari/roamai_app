import type {
  CurrencyCode,
  DateFormatOption,
  DistanceUnit,
  FuelEfficiencyUnit,
  SupportedLanguage,
  TemperatureUnit,
  TimeFormatOption,
} from "../types/aiItinerary";

const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; locale: string }
> = {
  INR: { symbol: "₹", locale: "en-IN" },
  USD: { symbol: "$", locale: "en-US" },
  EUR: { symbol: "€", locale: "de-DE" },
  GBP: { symbol: "£", locale: "en-GB" },
  AED: { symbol: "AED ", locale: "en-AE" },
};

export function convertCelsiusToUnit(
  celsius: number,
  unit: TemperatureUnit
): number {
  if (unit === "F") {
    return (celsius * 9) / 5 + 32;
  }
  return celsius;
}

export function formatTemperatureUnit(
  celsius: number | null | undefined,
  unit: TemperatureUnit = "C"
): string {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) {
    return "Unavailable";
  }
  const val = Math.round(convertCelsiusToUnit(celsius, unit));
  return `${val}°${unit}`;
}

export function convertKmToUnit(km: number, unit: DistanceUnit): number {
  if (unit === "mi") {
    return km * 0.621371;
  }
  return km;
}

export function formatDistanceUnit(
  km: number | null | undefined,
  unit: DistanceUnit = "km"
): string {
  if (km === null || km === undefined || !Number.isFinite(km)) {
    return "Unavailable";
  }
  const converted = convertKmToUnit(km, unit);
  return converted >= 10
    ? `${Math.round(converted)} ${unit}`
    : `${converted.toFixed(1)} ${unit}`;
}

export function formatFuelEfficiencyUnit(
  kmPerL: number | null | undefined,
  unit: FuelEfficiencyUnit = "km/L"
): string {
  if (
    kmPerL === null ||
    kmPerL === undefined ||
    !Number.isFinite(kmPerL) ||
    kmPerL <= 0
  ) {
    return "Unavailable";
  }
  if (unit === "L/100km") {
    return `${(100 / kmPerL).toFixed(1)} L/100km`;
  }
  if (unit === "mpg") {
    return `${(kmPerL * 2.352145).toFixed(1)} mpg`;
  }
  return `${kmPerL.toFixed(1)} km/L`;
}

export function formatClockPreference(
  isoOrHhmm: string | null | undefined,
  timeFormat: TimeFormatOption = "24h"
): string {
  if (!isoOrHhmm) return "Unavailable";
  const match = isoOrHhmm.match(/(?:T|^)(\d{2}):(\d{2})/);
  if (!match) return "Unavailable";
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return "Unavailable";

  if (timeFormat === "24h") {
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
}

export function formatCalendarDatePreference(
  isoDate: string | null | undefined,
  dateFormat: DateFormatOption = "DD/MM/YYYY",
  _language: SupportedLanguage = "en"
): string {
  if (!isoDate) return "Unavailable";
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "Unavailable";
  const [, yyyy, mm, dd] = match;
  switch (dateFormat) {
    case "MM/DD/YYYY":
      return `${mm}/${dd}/${yyyy}`;
    case "YYYY-MM-DD":
      return `${yyyy}-${mm}-${dd}`;
    default:
      return `${dd}/${mm}/${yyyy}`;
  }
}

/**
 * Formats an accounting monetary amount strictly in its recorded currency.
 * Never fabricates FX exchange rates when preferred display currency differs.
 */
export function formatAccountingCurrency(
  minorAmount: number | null | undefined,
  recordCurrency: CurrencyCode = "INR",
  preferredCurrency?: CurrencyCode
): { formatted: string; conversionNote: string | null } {
  if (
    minorAmount === null ||
    minorAmount === undefined ||
    !Number.isFinite(minorAmount)
  ) {
    return { formatted: "Unavailable", conversionNote: null };
  }
  const meta = CURRENCY_META[recordCurrency] ?? CURRENCY_META.INR;
  const major = minorAmount / 100;
  const absFormatted = Math.abs(major).toLocaleString(meta.locale, {
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const sign = major < 0 ? "-" : "";
  const formatted = `${sign}${meta.symbol}${absFormatted}`;
  const conversionNote =
    preferredCurrency && preferredCurrency !== recordCurrency
      ? `Original trip currency (${recordCurrency}); live FX conversion is disabled.`
      : null;

  return { formatted, conversionNote };
}

