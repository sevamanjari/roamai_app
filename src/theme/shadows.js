/**
 * Subtle, restrained elevation presets suitable for light and dark themes.
 */
export function createShadows(colors, isDark = false) {
  const opacityScale = isDark ? 0.32 : 1;

  return {
    none: {
      shadowColor: "transparent",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    sm: {
      shadowColor: colors.shadowColor,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05 * opacityScale,
      shadowRadius: 3,
      elevation: 1,
    },
    md: {
      shadowColor: colors.shadowColor,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.07 * opacityScale,
      shadowRadius: 10,
      elevation: 3,
    },
  };
}
