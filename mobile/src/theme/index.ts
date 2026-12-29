import { useColorScheme } from 'react-native';

/** The five prayer-flag colours in the order they are always hung: sky, air, fire, water, earth. */
export const FLAGS = ['#2A86C8', '#F7F5EF', '#D3402F', '#2F8F5B', '#F0B429'] as const;

const light = {
  bg: '#F3F7F9',
  surface: '#FFFFFF',
  sunken: '#E7EEF2',
  ink: '#0F2A40',
  muted: '#4E6475',
  line: '#D5DFE6',
  primary: '#1567A3',
  onPrimary: '#FFFFFF',
  primarySoft: '#DFEDF7',
  danger: '#B3261E',
  dangerSoft: '#FBE4E1',
  good: '#1E6B42',
  goodSoft: '#DDF1E5',
  warn: '#7A5200',
  warnSoft: '#FCEFCB',
  star: '#C98A00',
  dark: false,
};
export type Theme = typeof light;

const night: Theme = {
  bg: '#0A1620',
  surface: '#12232F',
  sunken: '#1B303E',
  ink: '#EAF1F5',
  muted: '#A3B6C3',
  line: '#294150',
  primary: '#7CC0F0',
  onPrimary: '#08202F',
  primarySoft: '#17384F',
  danger: '#FFB0A6',
  dangerSoft: '#4A1C18',
  good: '#8FDCB0',
  goodSoft: '#153C29',
  warn: '#FFD678',
  warnSoft: '#453408',
  star: '#F0B429',
  dark: true,
};

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? night : light);

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 36 } as const;
export const radius = { s: 8, m: 14, l: 20, full: 999 } as const;
/** Smallest comfortable touch target. */
export const TOUCH = 48;

export const font = {
  regular: 'Mukta_400Regular',
  medium: 'Mukta_500Medium',
  bold: 'Mukta_700Bold',
  heavy: 'Mukta_800ExtraBold',
} as const;
