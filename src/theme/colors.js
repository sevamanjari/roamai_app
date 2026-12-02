/**
 * Ocean & Adventure brand palette and semantic color tokens.
 * Light mode is the default; DARK_COLORS provides dark-mode parity.
 */
export const PALETTE = {
  ocean: "#0F3D56",
  oceanHover: "#0B2E41",
  oceanSoft: "#E6EFF4",
  teal: "#0D9488",
  tealDeep: "#0B6E65",
  tealSoft: "#E6F6F4",
  amber: "#F4A261",
  amberSoft: "#FEF3E7",
  offWhite: "#F5F8FA",
  white: "#FFFFFF",
  ink: "#17212A",
  slate600: "#475569",
  slate500: "#64748B",
  slate200: "#E2E8F0",
  green700: "#15803D",
  greenSoft: "#ECFDF3",
  amber700: "#B45309",
  amberWarnSoft: "#FFFBEB",
  red600: "#DC2626",
  redSoft: "#FEF2F2",
  blue600: "#2563EB",
  blueSoft: "#EFF6FF",
  violet600: "#7C3AED",
  violetSoft: "#F3E8FF",
};

export const LIGHT_COLORS = {
  primary: PALETTE.ocean,
  primaryPressed: PALETTE.oceanHover,
  primarySoft: PALETTE.oceanSoft,
  onPrimary: PALETTE.white,

  secondary: PALETTE.teal,
  secondaryAccessibleText: PALETTE.tealDeep,
  secondarySoft: PALETTE.tealSoft,
  onSecondary: PALETTE.white,

  accent: PALETTE.amber,
  accentSoft: PALETTE.amberSoft,
  onAccent: PALETTE.ink,

  background: PALETTE.offWhite,
  surface: PALETTE.white,
  surfaceMuted: "#EEF3F7",
  border: PALETTE.slate200,
  divider: "#EEF2F6",

  textPrimary: PALETTE.ink,
  textSecondary: PALETTE.slate600,
  textMuted: PALETTE.slate500,

  success: PALETTE.green700,
  successSoft: PALETTE.greenSoft,
  warning: PALETTE.amber700,
  warningSoft: PALETTE.amberWarnSoft,
  error: PALETTE.red600,
  errorSoft: PALETTE.redSoft,
  info: PALETTE.blue600,
  infoSoft: PALETTE.blueSoft,

  // Reserved exclusively for AI-related insights and features
  ai: PALETTE.violet600,
  aiSoft: PALETTE.violetSoft,
  onAI: PALETTE.white,

  imageScrim: "rgba(15, 61, 86, 0.56)",
  shadowColor: PALETTE.ink,
};

export const DARK_COLORS = {
  primary: "#3887AD",
  primaryPressed: "#2D7192",
  primarySoft: "#122B3B",
  onPrimary: PALETTE.white,

  secondary: "#14B8A6",
  secondaryAccessibleText: "#5EEAD4",
  secondarySoft: "#102E2C",
  onSecondary: PALETTE.ink,

  accent: PALETTE.amber,
  accentSoft: "#362514",
  onAccent: PALETTE.ink,

  background: "#0B131B",
  surface: "#121E29",
  surfaceMuted: "#192836",
  border: "#223444",
  divider: "#1C2B39",

  textPrimary: "#F1F5F9",
  textSecondary: "#CBD5E1",
  textMuted: "#94A3B8",

  success: "#22C55E",
  successSoft: "#112D1C",
  warning: "#F59E0B",
  warningSoft: "#31230D",
  error: "#F87171",
  errorSoft: "#351618",
  info: "#60A5FA",
  infoSoft: "#132640",

  // Reserved exclusively for AI-related insights and features
  ai: "#A78BFA",
  aiSoft: "#261B3F",
  onAI: PALETTE.ink,

  imageScrim: "rgba(11, 19, 27, 0.68)",
  shadowColor: "#000000",
};
