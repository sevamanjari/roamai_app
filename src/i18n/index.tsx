import React, { createContext, useContext, useMemo, useState } from "react";
import type { SupportedLanguage } from "../types/aiItinerary";
import { en, type TranslationDictionary } from "./translations/en";
import { hi } from "./translations/hi";

export const SUPPORTED_LANGUAGES: {
  code: SupportedLanguage;
  nativeLabel: string;
  englishLabel: string;
}[] = [
  { code: "en", nativeLabel: "English", englishLabel: "English" },
  { code: "hi", nativeLabel: "हिन्दी", englishLabel: "Hindi" },
];

const DICTIONARIES: Record<SupportedLanguage, TranslationDictionary> = {
  en,
  hi,
};

function getNestedValue(obj: unknown, dotPath: string): string | undefined {
  const parts = dotPath.split(".");
  let cursor: unknown = obj;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return typeof cursor === "string" ? cursor : undefined;
}

function interpolate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{{${k}}}`
  );
}

export function translateKey(
  language: SupportedLanguage,
  key: string,
  params?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[language] ?? DICTIONARIES.en;
  const raw =
    getNestedValue(dict, key) ?? getNestedValue(DICTIONARIES.en, key) ?? key;
  return interpolate(raw, params);
}

export function pluralizeKey(
  language: SupportedLanguage,
  baseKey: string,
  count: number,
  params?: Record<string, string | number>
): string {
  const suffix = Math.abs(count) === 1 ? "_one" : "_other";
  return translateKey(language, `${baseKey}${suffix}`, {
    ...params,
    count,
  });
}

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  tp: (
    baseKey: string,
    count: number,
    params?: Record<string, string | number>
  ) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: "en",
  setLanguage: () => {},
  t: (key, params) => translateKey("en", key, params),
  tp: (baseKey, count, params) => pluralizeKey("en", baseKey, count, params),
});

export function I18nProvider({
  initialLanguage = "en",
  children,
}: {
  initialLanguage?: SupportedLanguage;
  children: React.ReactNode;
}) {
  const [language, setLanguage] = useState<SupportedLanguage>(initialLanguage);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, params) => translateKey(language, key, params),
      tp: (baseKey, count, params) =>
        pluralizeKey(language, baseKey, count, params),
    }),
    [language]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

