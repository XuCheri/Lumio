/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#181510',
    background: '#FAF8F4',
    backgroundElement: '#EFE9DF',
    backgroundSelected: '#E2D7C9',
    textSecondary: '#746D63',
    surface: '#FFFFFF',
    surfaceMuted: '#F4EFE7',
    border: '#DED3C4',
    accent: '#0B8F87',
    accentWarm: '#D9543F',
    accentViolet: '#7258D8',
    accentGold: '#B98218',
    positive: '#267A52',
  },
  dark: {
    text: '#F8F0E6',
    background: '#15120F',
    backgroundElement: '#27211C',
    backgroundSelected: '#3B3027',
    textSecondary: '#C9BFB2',
    surface: '#1D1915',
    surfaceMuted: '#2B251F',
    border: '#4B4035',
    accent: '#41BEB5',
    accentWarm: '#F0745E',
    accentViolet: '#A18BFF',
    accentGold: '#E4B65A',
    positive: '#72C594',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
export const Radius = {
  small: 4,
  medium: 8,
} as const;
