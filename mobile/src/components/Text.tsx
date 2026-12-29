import { createContext, useContext } from 'react';
import { StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { font, useTheme, type Theme } from '@/theme';

const styles = StyleSheet.create({
  hero: { fontFamily: font.display, fontSize: 32, lineHeight: 40 },
  title: { fontFamily: font.display, fontSize: 25, lineHeight: 33 },
  heading: { fontFamily: font.display, fontSize: 20, lineHeight: 28 },
  /** A price or another number that matters. */
  figure: { fontFamily: font.bold, fontSize: 20, lineHeight: 28 },
  strong: { fontFamily: font.bold, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 25 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 21 },
});

const Plain = createContext(false);
/** Headings inside use the reading font: for the dashboard, where the website does the same. */
export const PlainHeadings = Plain.Provider;

interface Props extends TextProps {
  kind?: keyof typeof styles;
  color?: Exclude<keyof Theme, 'dark'>;
  center?: boolean;
}

export function Text({ kind = 'body', color, center, style, ...props }: Props) {
  const theme = useTheme();
  const plain = useContext(Plain);
  const heading = kind === 'hero' || kind === 'title' || kind === 'heading';
  return (
    <RNText
      accessibilityRole={heading ? 'header' : undefined}
      {...props}
      style={[styles[kind], heading && plain && { fontFamily: font.heavy }, { color: theme[color ?? 'ink'] }, center && { textAlign: 'center' }, style]}
    />
  );
}
