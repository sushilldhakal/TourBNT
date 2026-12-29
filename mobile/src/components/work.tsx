import { useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { ChevronRight, Ellipsis, Lock, type LucideIcon, Plus } from 'lucide-react-native';
import { type ComponentType, type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { canOpen } from '@/lib/access';
import { confirm, tell } from '@/lib/dialog';
import { useSession } from '@/store/session';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { Sheet } from './Sheet';
import { SignInFirst } from './SignInFirst';
import { Text } from './Text';
import { Empty, Loading, Pill, Screen, type Tone } from './ui';

/** Wraps a dashboard screen: its title, and only for people whose role may open `path`. */
export function workScreen(path: string, title: string, Content: ComponentType) {
  function WorkScreen() {
    const { user, ready } = useSession();
    return (
      <>
        <Stack.Screen options={{ title }} />
        {!ready ? <Loading />
          : !user ? <Screen><SignInFirst icon={Lock} title={title} text="Sign in with your business account." /></Screen>
          : !canOpen(path, user.roles) ? <Screen><Empty icon={Lock} title="Not part of your account" text="Your role can't open this page." action="Back to the dashboard" onAction={() => router.replace('/dashboard')} /></Screen>
          : <Content />}
      </>
    );
  }
  return WorkScreen;
}

/** A round "+" in the header. Render it anywhere in the screen. */
export function HeaderAdd({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
            <Plus size={26} color={theme.primary} />
          </Pressable>
        ),
      }}
    />
  );
}

const STATUS_TONES: Record<string, Tone> = {
  confirmed: 'good', approved: 'good', completed: 'good', paid: 'good', active: 'good', live: 'good', published: 'good', verified: 'good', sent: 'good',
  pending: 'warn', held: 'warn', countered: 'warn', partial: 'warn', requested: 'warn', submitted: 'warn', unpaid: 'warn', scheduled: 'warn',
  declined: 'bad', rejected: 'bad', cancelled: 'bad', failed: 'bad', suspended: 'bad', blocked: 'bad',
};
/** The word for a status, in one colour scheme everywhere. */
export const StatusPill = ({ status, label }: { status: string | null | undefined; label?: string }) => {
  const text = label ?? (status ?? '').replace(/_/g, ' ');
  return status ? <Pill tone={STATUS_TONES[status.toLowerCase()] ?? 'calm'} label={text.charAt(0).toUpperCase() + text.slice(1)} /> : null;
};

/** Headline numbers, two in a row. */
export function Stats({ items }: { items: { label: string; value: string | number; hint?: string; tone?: Tone; onPress?: () => void }[] }) {
  const theme = useTheme();
  const color = { good: 'good', warn: 'warn', bad: 'danger', calm: 'ink' } as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
      {items.map((s) => (
        <Pressable
          key={s.label}
          disabled={!s.onPress}
          accessibilityRole={s.onPress ? 'button' : undefined}
          accessible
          accessibilityLabel={[s.label, s.value, s.hint].filter(Boolean).join(', ')}
          onPress={s.onPress}
          style={({ pressed }) => ({ flexGrow: 1, flexBasis: '45%', backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderRadius: radius.m, padding: space.m, opacity: pressed ? 0.7 : 1 })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text kind="small" color="muted" style={{ flex: 1 }}>{s.label}</Text>
            {s.onPress && <ChevronRight size={16} color={theme.muted} />}
          </View>
          <Text kind="title" color={color[s.tone ?? 'calm']} style={{ fontVariant: ['tabular-nums'] }}>{s.value}</Text>
          {!!s.hint && <Text kind="small" color="muted">{s.hint}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

/** "Label    value" lines. Empty values are left out. */
export function Lines({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <View style={{ gap: space.s }}>
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false).map(([label, value]) => (
        <View key={label} style={{ flexDirection: 'row', gap: space.l, justifyContent: 'space-between' }}>
          <Text kind="small" color="muted">{label}</Text>
          {typeof value === 'string' || typeof value === 'number' ? <Text kind="small" selectable style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text> : <View style={{ flexShrink: 1 }}>{value}</View>}
        </View>
      ))}
    </View>
  );
}

export interface Action {
  title: string;
  icon?: LucideIcon;
  danger?: boolean;
  onPress: () => void;
}

/** Shows a list of things to do with something. */
export function ActionSheet({ open, onClose, title, actions }: { open: boolean; onClose: () => void; title: string; actions: Action[] }) {
  const theme = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View>
        {actions.map(({ title: name, icon: Icon, danger, onPress }) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              // iOS shows only one modal at a time: let this one go before the next opens.
              setTimeout(onPress, 350);
            }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + 4, opacity: pressed ? 0.6 : 1 })}
          >
            {Icon && <Icon size={22} color={danger ? theme.danger : theme.primary} />}
            <Text kind="strong" color={danger ? 'danger' : 'ink'}>{name}</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/** The "…" button at the end of a row, with its list. Use as ListRow's `action`. */
export function More({ title, actions }: { title: string; actions: Action[] }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`More for ${title}`} onPress={() => setOpen(true)} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
        <Ellipsis size={22} color={theme.muted} />
      </Pressable>
      <ActionSheet open={open} onClose={() => setOpen(false)} title={title} actions={actions} />
    </>
  );
}

/**
 * For one-tap changes in lists: runs it, reloads the queries that start with these keys, and says what went wrong.
 * `ask` shows a question first. Returns whether it was done.
 */
export function useAct(...keys: string[][]) {
  const client = useQueryClient();
  return async (work: () => Promise<unknown>, ask?: { title: string; text: string; action: string }): Promise<boolean> => {
    if (ask && !(await confirm(ask.title, ask.text, ask.action))) return false;
    try {
      await work();
      return true;
    } catch (error) {
      tell("That didn't work", (error as Error).message);
      return false;
    } finally {
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
    }
  };
}
