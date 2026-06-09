/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#2B2430',
    background: '#FFF7FB',
    backgroundElement: '#FCE5F1',
    backgroundSelected: '#FFD4E5',
    textSecondary: '#7D6B7D',
    surface: '#FFFFFF',
    surfaceMuted: '#F7EDFF',
    border: '#F1D8E7',
    accent: '#5FC7C7',
    accentWarm: '#FF7FA8',
    accentViolet: '#A78BFA',
    accentGold: '#F5A85F',
    positive: '#58B985',
  },
  dark: {
    text: '#FFF5FB',
    background: '#1B1520',
    backgroundElement: '#322338',
    backgroundSelected: '#47304C',
    textSecondary: '#D9C2D2',
    surface: '#261C2D',
    surfaceMuted: '#32233A',
    border: '#5A3F59',
    accent: '#78D8D6',
    accentWarm: '#FF95B8',
    accentViolet: '#B8A4FF',
    accentGold: '#FFC77D',
    positive: '#83D7A7',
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

export const BottomTabInset = Platform.select({ ios: 128, android: 116, web: 118 }) ?? 118;
export const MaxContentWidth = 800;
export const Radius = {
  small: 4,
  medium: 8,
} as const;
