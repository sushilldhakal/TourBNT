import type { LucideIcon } from 'lucide-react-native';
import { Star } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput,
  type TextInputProps, View, type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, radius, space, TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

/** Keeps lines readable on tablets. */
export const MAX_WIDTH = 720;

interface ScreenProps {
  children: ReactNode;
  onRefresh?: () => Promise<unknown>;
  /** Stays under the content, above the keyboard. */
  footer?: ReactNode;
  /** Edge-to-edge content sets its own side padding. */
  bleed?: boolean;
  top?: boolean;
  /** Above the content and as wide as the screen, also on tablets. */
  full?: ReactNode;
}

export function Screen({ children, onRefresh, footer, bleed, top, full }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = onRefresh && (async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  });
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={top ? 0 : 90}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space.xxl + (footer ? 0 : insets.bottom) }}
        refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} /> : undefined}
      >
        {full}
        <View
          style={[
            { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: space.l },
            !bleed && { paddingHorizontal: space.l, paddingTop: space.l },
            top && { paddingTop: insets.top + space.m },
          ]}
        >
          {children}
        </View>
      </ScrollView>
      {footer && <Footer>{footer}</Footer>}
    </KeyboardAvoidingView>
  );
}

export function Footer({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: theme.surface, borderTopWidth: 1, borderColor: theme.line }}>
      <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, paddingBottom: Math.max(insets.bottom, space.l), gap: space.s }}>
        {children}
      </View>
    </View>
  );
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  kind?: 'primary' | 'soft' | 'plain' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  grow?: boolean;
}

export function Button({ title, onPress, icon: Icon, kind = 'primary', busy, disabled, grow }: ButtonProps) {
  const theme = useTheme();
  const [bg, fg] = {
    primary: [theme.primary, theme.onPrimary],
    soft: [theme.primarySoft, theme.dark ? theme.ink : theme.primary],
    plain: ['transparent', theme.primary],
    danger: [theme.dangerSoft, theme.danger],
  }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, grow && { flex: 1 }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : Icon && <Icon size={20} color={fg} />}
      <Text kind="strong" style={{ color: fg }}>{title}</Text>
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Field({ label, error, hint, multiline, ...props }: FieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="label">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        multiline={multiline}
        {...props}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          { backgroundColor: theme.surface, color: theme.ink, borderColor: error ? theme.danger : focused ? theme.primary : theme.line },
          multiline && { minHeight: 110, textAlignVertical: 'top', paddingTop: space.m },
        ]}
      />
      {error ? <Text kind="small" color="danger" accessibilityLiveRegion="polite">{error}</Text> : hint ? <Text kind="small" color="muted">{hint}</Text> : null}
    </View>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return <View {...props} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }, style]} />;
}

export function Chip({ label, on, onPress, icon: Icon }: { label: string; on?: boolean; onPress: () => void; icon?: LucideIcon }) {
  const theme = useTheme();
  const fg = on ? theme.onPrimary : theme.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, { backgroundColor: on ? theme.primary : theme.surface, borderColor: on ? theme.primary : theme.line, opacity: pressed ? 0.7 : 1 }]}
    >
      {Icon && <Icon size={16} color={fg} />}
      <Text kind="label" style={{ color: fg }}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction, icon: Icon }: { title: string; action?: string; onAction?: () => void; icon?: LucideIcon }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {Icon && <Icon size={22} color={theme.primary} />}
      <Text kind="heading" style={{ flex: 1 }}>{title}</Text>
      {action && onAction && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${action}: ${title}`} onPress={onAction} hitSlop={12}>
          <Text kind="label" color="primary">{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const TONES = {
  good: ['goodSoft', 'good'],
  warn: ['warnSoft', 'warn'],
  bad: ['dangerSoft', 'danger'],
  calm: ['sunken', 'muted'],
} as const;
export type Tone = keyof typeof TONES;

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  const theme = useTheme();
  const [bg, fg] = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: theme[bg] }]}>
      <Text kind="label" color={fg}>{label}</Text>
    </View>
  );
}

export function Notice({ children, tone = 'calm' }: { children: ReactNode; tone?: Tone }) {
  const theme = useTheme();
  const [bg, fg] = TONES[tone];
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: theme[bg], borderRadius: radius.m, padding: space.m }}>
      <Text kind="small" color={fg}>{children}</Text>
    </View>
  );
}

export function Rating({ value, count, hideCount }: { value?: number | null; count?: number; hideCount?: boolean }) {
  const theme = useTheme();
  if (!value || !count) return <Text kind="small" color="muted">No reviews yet</Text>;
  return (
    <View style={[styles.row, { gap: space.xs }]} accessible accessibilityLabel={`Rated ${value.toFixed(1)} out of 5${hideCount ? '' : ` from ${count} reviews`}`}>
      <Star size={16} color={theme.star} fill={theme.star} />
      <Text kind="label">{value.toFixed(1)}</Text>
      {!hideCount && <Text kind="small" color="muted">({count})</Text>}
    </View>
  );
}

interface EmptyProps {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
}

export function Empty({ icon: Icon, title, text, action, onAction }: EmptyProps) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: space.s, paddingVertical: space.xxl, paddingHorizontal: space.xl }}>
      <Icon size={36} color={theme.primary} strokeWidth={1.6} />
      <Text kind="heading" center>{title}</Text>
      {!!text && <Text center color="muted">{text}</Text>}
      {action && onAction && <View style={{ marginTop: space.s }}><Button title={action} onPress={onAction} kind="soft" /></View>}
    </View>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 220, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg }}>
      <ActivityIndicator size="large" color={theme.primary} accessibilityLabel={label} />
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  button: { minHeight: TOUCH, borderRadius: radius.m, paddingHorizontal: space.xl, paddingVertical: space.s, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  input: { minHeight: TOUCH, borderWidth: 1.5, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, fontFamily: font.regular, fontSize: 16 },
  card: { borderRadius: radius.m, borderWidth: 1, padding: space.l, gap: space.s },
  chip: { minHeight: 40, borderRadius: radius.full, borderWidth: 1, paddingHorizontal: space.l, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  pill: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: space.m, paddingVertical: 2 },
});
