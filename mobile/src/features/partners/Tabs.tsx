import { type ComponentRef, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { space, TOUCH, useTheme } from '@/theme';

export interface Tab<T extends string> {
  value: T;
  label: string;
  /** Something waiting there. */
  count?: number;
}

/** The parts of a workspace, side by side. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Tab<T>[]; value: T; onChange: (value: T) => void }) {
  const theme = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <View style={{ borderBottomWidth: 1, borderColor: theme.line, marginHorizontal: -space.l }}>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.s }}>
        {tabs.map((t) => {
          const on = t.value === value;
          return (
            <Pressable
              key={t.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.count ? `${t.label}, ${t.count} waiting` : t.label}
              // The last tabs are off the screen on a small phone: bring the chosen one into view.
              onLayout={on ? (e) => scroll.current?.scrollTo({ x: Math.max(e.nativeEvent.layout.x - 80, 0), animated: false }) : undefined}
              onPress={() => onChange(t.value)}
              style={({ pressed }) => ({ minHeight: TOUCH, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: space.xs, borderBottomWidth: 3, borderColor: on ? theme.primary : 'transparent', opacity: pressed ? 0.6 : 1 })}
            >
              <Text kind="strong" color={on ? 'primary' : 'muted'}>{t.label}</Text>
              {!!t.count && <Text kind="label" color="warn" style={{ backgroundColor: theme.warnSoft, borderRadius: 999, paddingHorizontal: 7, overflow: 'hidden' }}>{t.count}</Text>}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
