import { Platform } from "react-native";

const HEADING_FALLBACK = Platform.select({
  web: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  ios: "System",
  android: "sans-serif",
  default: "System",
});

const BODY_FALLBACK = Platform.select({
  web: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  ios: "System",
  android: "sans-serif",
  default: "System",
});

/**
 * Returns loaded Manrope (headings) and Inter (body) font family names with fallbacks.
 */
export function getFontFamilies(fontsLoaded) {
  if (!fontsLoaded) {
    return {
      headingRegular: HEADING_FALLBACK,
      headingSemiBold: HEADING_FALLBACK,
      headingBold: HEADING_FALLBACK,
      headingExtraBold: HEADING_FALLBACK,
      bodyRegular: BODY_FALLBACK,
      bodyMedium: BODY_FALLBACK,
      bodySemiBold: BODY_FALLBACK,
      bodyBold: BODY_FALLBACK,
    };
  }

  return {
    headingRegular: "Manrope_600SemiBold",
    headingSemiBold: "Manrope_600SemiBold",
    headingBold: "Manrope_700Bold",
    headingExtraBold: "Manrope_800ExtraBold",
    bodyRegular: "Inter_400Regular",
    bodyMedium: "Inter_500Medium",
    bodySemiBold: "Inter_600SemiBold",
    bodyBold: "Inter_700Bold",
  };
}

/**
 * Generates semantic typography styles using Manrope for headings and Inter for body copy.
 */
export function createTypography(fontsLoaded) {
  const fonts = getFontFamilies(fontsLoaded);

  return {
    fonts,
    display: {
      fontFamily: fonts.headingExtraBold,
      fontSize: 28,
      lineHeight: 34,
      letterSpacing: -0.5,
    },
    h1: {
      fontFamily: fonts.headingBold,
      fontSize: 24,
      lineHeight: 30,
      letterSpacing: -0.4,
    },
    h2: {
      fontFamily: fonts.headingBold,
      fontSize: 20,
      lineHeight: 26,
      letterSpacing: -0.3,
    },
    h3: {
      fontFamily: fonts.headingSemiBold,
      fontSize: 17,
      lineHeight: 23,
      letterSpacing: -0.2,
    },
    bodyLg: {
      fontFamily: fonts.bodyRegular,
      fontSize: 16,
      lineHeight: 24,
    },
    body: {
      fontFamily: fonts.bodyRegular,
      fontSize: 14,
      lineHeight: 20,
    },
    bodyMedium: {
      fontFamily: fonts.bodyMedium,
      fontSize: 14,
      lineHeight: 20,
    },
    bodySm: {
      fontFamily: fonts.bodyRegular,
      fontSize: 13,
      lineHeight: 18,
    },
    label: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 18,
    },
    caption: {
      fontFamily: fonts.bodyMedium,
      fontSize: 12,
      lineHeight: 16,
    },
    tabLabel: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 11,
      lineHeight: 14,
    },
    button: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 15,
      lineHeight: 20,
    },
  };
}
