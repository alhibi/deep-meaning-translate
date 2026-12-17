import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#fafafb",
    foreground: "#12162b",
    card: "#ffffff",
    cardForeground: "#12162b",
    primary: "#3346c4",
    primaryForeground: "#ffffff",
    secondary: "#ecedf2",
    secondaryForeground: "#12162b",
    muted: "#ecedf2",
    mutedForeground: "#5a5f73",
    destructive: "#c4281c",
    destructiveForeground: "#ffffff",
    border: "#e2e3ea",
    input: "#ecedf2",
  },
  dark: {
    background: "#0d0f18",
    foreground: "#f2f3fa",
    card: "#171a27",
    cardForeground: "#f2f3fa",
    primary: "#9dabff",
    primaryForeground: "#0d1030",
    secondary: "#1f2333",
    secondaryForeground: "#f2f3fa",
    muted: "#1f2333",
    mutedForeground: "#a1a6bc",
    destructive: "#ff6b5e",
    destructiveForeground: "#1a0704",
    border: "#2a2e40",
    input: "#1f2333",
  },
} as const;

// The app's idea: tone is ink concentration. A sentence said warmly is the lightest wash, said firmly the
// full ink; the reading floods with the wash of the tone it is read in. Motion verb: soak.
// Each wash carries the text colours that clear 4.5:1 on it.
export const washes = {
  light: {
    warm: { fill: "#e4e9fc", ink: "#12162b", sub: "#454b6b" },
    natural: { fill: "#b9c4f7", ink: "#12162b", sub: "#2c335c" },
    formal: { fill: "#4a5dd6", ink: "#ffffff", sub: "#eceeff" },
    firm: { fill: "#1f2a7a", ink: "#ffffff", sub: "#cfd5ff" },
  },
  dark: {
    warm: { fill: "#1a1f3d", ink: "#f2f3fa", sub: "#b0b6d9" },
    natural: { fill: "#2a357a", ink: "#f2f3fa", sub: "#ccd2f7" },
    formal: { fill: "#4658d0", ink: "#ffffff", sub: "#eceeff" },
    firm: { fill: "#b4c0ff", ink: "#0d1030", sub: "#2a3166" },
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
