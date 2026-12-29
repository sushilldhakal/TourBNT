import { useColorScheme } from 'react-native';

/** The five prayer-flag colours in the order they are always hung: sky, air, fire, water, earth. */
export const FLAGS = ['#2A86C8', '#F7F5EF', '#D3402F', '#2F8F5B', '#F0B429'] as const;

/** The website's colours (frontend/app/globals-optimized.css), so the app and tourbnt.com look like one thing. */
const light = {
  bg: '#F5FBFE',
  surface: '#FFFFFF',
  sunken: '#E1F2F9',
  ink: '#081318',
  muted: '#266C87',
  line: '#C4DCE7',
  primary: '#0A72B0',
  onPrimary: '#FFFFFF',
  primarySoft: '#DDEFF9',
  danger: '#B3261E',
  dangerSoft: '#FBE4E1',
  good: '#166534',
  goodSoft: '#DDF3E3',
  warn: '#7A5200',
  warnSoft: '#FCEFCB',
  star: '#C98A00',
  dark: false,
};
export type Theme = typeof light;

const night: Theme = {
  bg: '#051921',
  surface: '#11252D',
  sunken: '#1D313A',
  ink: '#F2FAFE',
  muted: '#8DBDD2',
  line: '#1A404F',
  primary: '#56BCE4',
  onPrimary: '#051921',
  primarySoft: '#0D3242',
  danger: '#FFB0A6',
  dangerSoft: '#4A1C18',
  good: '#8FDCB0',
  goodSoft: '#153C29',
  warn: '#FFD678',
  warnSoft: '#453408',
  star: '#F0B429',
  dark: true,
};

/** Behind photos and the drawing on the front page, in light and dark. */
export const NIGHT_SKY = '#0B2F45';
export const RIDGE = '#155A80';

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? night : light);

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 36 } as const;
export const radius = { s: 8, m: 12, l: 20, full: 999 } as const;
/** Smallest comfortable touch target. */
export const TOUCH = 48;

/** The website's two fonts: Nunito Sans for reading, Fraunces for headings. */
export const font = {
  regular: 'NunitoSans_400Regular',
  medium: 'NunitoSans_600SemiBold',
  bold: 'NunitoSans_700Bold',
  heavy: 'NunitoSans_800ExtraBold',
  display: 'Fraunces_700Bold',
} as const;
