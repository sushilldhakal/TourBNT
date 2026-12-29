import { useQuery } from '@tanstack/react-query';
import { type Href, router, useFocusEffect } from 'expo-router';
import { ArrowDown, ArrowUp, type LucideIcon, Trash2 } from 'lucide-react-native';
import { useCallback, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { confirm } from '@/lib/dialog';
import { TOUCH, useTheme } from '@/theme';
import type { TourForm } from './tourForm';

export const KEY = ['me', 'work', 'tours'];

export type SetForm = <K extends keyof TourForm>(key: K, next: TourForm[K] | ((now: TourForm[K]) => TourForm[K])) => void;
export interface PartProps {
  form: TourForm;
  set: SetForm;
  /** Opens a part of this part: one day, one price option. */
  open: (id: string) => void;
  /** Saved already, so requests to suppliers can be sent. */
  tourId?: string;
  userId: string;
  admin: boolean;
}

/** A list the person keeps elsewhere in the dashboard. `add` goes there, and what was added is chosen on the way back. */
export function useChoices<T extends { id: string }>(name: string[], load: () => Promise<T[]>, onNew?: (item: T) => void) {
  const query = useQuery({ queryKey: [...KEY, 'choices', ...name], queryFn: load });
  const { refetch } = query;
  const before = useRef<Set<string> | null>(null);
  useFocusEffect(useCallback(() => {
    const known = before.current;
    if (!known) return;
    before.current = null;
    void refetch().then(({ data }) => {
      const fresh = (data ?? []).filter((item) => !known.has(item.id));
      if (fresh.length === 1) onNew?.(fresh[0]);
    });
  }, [refetch, onNew]));
  const items = query.data ?? [];
  return {
    items, query,
    add: (path: string) => {
      before.current = new Set(items.map((i) => i.id));
      router.push(path as Href);
    },
  };
}

export const move = <T,>(list: T[], from: number, to: number): T[] => {
  const next = list.filter((_, i) => i !== from);
  next.splice(to, 0, list[from]);
  return next;
};
export const replaceAt = <T,>(list: T[], index: number, item: T): T[] => list.map((x, i) => (i === index ? item : x));

export function IconButton({ icon: Icon, label, onPress, disabled, danger }: { icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.25 : pressed ? 0.5 : 1 })}
    >
      <Icon size={20} color={danger ? theme.danger : theme.ink} />
    </Pressable>
  );
}

/** Up, down and remove, for a list whose order matters. */
export function OrderTools<T>({ list, index, name, onChange, ask }: { list: T[]; index: number; name: string; onChange: (list: T[]) => void; ask?: string }) {
  const remove = async () => {
    if (ask && !(await confirm(`Remove ${name}?`, ask, 'Remove'))) return;
    onChange(list.filter((_, i) => i !== index));
  };
  return (
    <View style={{ flexDirection: 'row' }}>
      <IconButton icon={ArrowUp} label={`Move ${name} up`} disabled={index === 0} onPress={() => onChange(move(list, index, index - 1))} />
      <IconButton icon={ArrowDown} label={`Move ${name} down`} disabled={index === list.length - 1} onPress={() => onChange(move(list, index, index + 1))} />
      <IconButton danger icon={Trash2} label={`Remove ${name}`} onPress={remove} />
    </View>
  );
}
