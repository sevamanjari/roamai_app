import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LIGHT_COLORS, DARK_COLORS } from "./colors";
import { createTypography } from "./typography";
import { SPACING } from "./spacing";
import { RADIUS } from "./radius";
import { createShadows } from "./shadows";
import { SIZES } from "./sizes";

const APPEARANCE_STORAGE_KEY = "@roamai_appearance_mode_v1";

export function createTheme({ mode = "light", fontsLoaded = false } = {}) {
  const isDark = mode === "dark";
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;

  return {
    mode,
    isDark,
    colors,
    typography: createTypography(fontsLoaded),
    spacing: SPACING,
    radius: RADIUS,
    shadows: createShadows(colors, isDark),
    sizes: SIZES,
  };
}

const defaultTheme = createTheme({ mode: "light", fontsLoaded: false });

const ThemeContext = createContext({
  ...defaultTheme,
  appearanceMode: "light",
  theme: defaultTheme,
  setMode: /** @type {(mode: "light" | "dark" | "system") => void} */ (() => {}),
  setAppearanceMode: /** @type {(mode: "light" | "dark" | "system") => void} */ (() => {}),
  toggleTheme: () => {},
});

/**
 * Provides Ocean & Adventure theme tokens with light, dark, and system appearance modes.
 */
export function ThemeProvider({
  initialMode = "light",
  fontsLoaded = false,
  children,
}) {
  const systemColorScheme = useColorScheme();
  const [appearanceMode, setAppearanceModeState] = useState(initialMode);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(APPEARANCE_STORAGE_KEY)
      .then((saved) => {
        if (
          active &&
          (saved === "light" || saved === "dark" || saved === "system")
        ) {
          setAppearanceModeState(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setAppearanceMode = useCallback((nextMode) => {
    const safeMode =
      nextMode === "dark" || nextMode === "system" ? nextMode : "light";
    setAppearanceModeState(safeMode);
    AsyncStorage.setItem(APPEARANCE_STORAGE_KEY, safeMode).catch(() => {});
  }, []);

  const resolvedMode =
    appearanceMode === "system"
      ? systemColorScheme === "dark"
        ? "dark"
        : "light"
      : appearanceMode;

  const value = useMemo(() => {
    const theme = createTheme({ mode: resolvedMode, fontsLoaded });
    return {
      ...theme,
      appearanceMode,
      theme,
      setMode: setAppearanceMode,
      setAppearanceMode,
      toggleTheme: () =>
        setAppearanceMode(resolvedMode === "light" ? "dark" : "light"),
    };
  }, [resolvedMode, appearanceMode, fontsLoaded, setAppearanceMode]);

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

/**
 * Hook returning the active centralized theme tokens and appearance mode helpers.
 */
export function useTheme() {
  return useContext(ThemeContext);
}
