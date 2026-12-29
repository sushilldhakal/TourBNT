import { StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { font, useTheme, type Theme } from '@/theme';

const styles = StyleSheet.create({
  hero: { fontFamily: font.heavy, fontSize: 32, lineHeight: 40 },
  title: { fontFamily: font.heavy, fontSize: 25, lineHeight: 33 },
  heading: { fontFamily: font.bold, fontSize: 20, lineHeight: 28 },
  strong: { fontFamily: font.bold, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 25 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 21 },
});

interface Props extends TextProps {
  kind?: keyof typeof styles;
  color?: Exclude<keyof Theme, 'dark'>;
  center?: boolean;
}

export function Text({ kind = 'body', color, center, style, ...props }: Props) {
  const theme = useTheme();
  const heading = kind === 'hero' || kind === 'title' || kind === 'heading';
  return (
    <RNText
      accessibilityRole={heading ? 'header' : undefined}
      {...props}
      style={[styles[kind], { color: theme[color ?? 'ink'] }, center && { textAlign: 'center' }, style]}
    />
  );
}
