import { longDate } from '@tourbnt/shared';
import { type ComponentRef, useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { plural, today } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { type dayMarks, weekday } from './logic';

const CELL = 56;

/** The days of the window side by side: how many trips are on the road, red or amber when one needs something. */
export function DayStrip({ dates, value, onChange, marks }: { dates: string[]; value: string; onChange: (day: string) => void; marks: ReturnType<typeof dayMarks> }) {
  const theme = useTheme();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = dates.indexOf(value);
  const start = dates[0];
  useEffect(() => {
    // After the strip has its width; two days before the chosen one stay in view.
    const timer = setTimeout(() => scroller.current?.scrollTo({ x: Math.max(0, (at - 2) * (CELL + space.s)), animated: false }), 50);
    return () => clearTimeout(timer);
  }, [at, start]);
  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -space.l }} contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }}>
      {dates.map((date) => {
        const on = date === value;
        const mark = marks.get(date);
        const fg = on ? theme.onPrimary : theme.ink;
        const badge = mark?.tone === 'bad' ? [theme.dangerSoft, theme.danger] : mark?.tone === 'warn' ? [theme.warnSoft, theme.warn] : [theme.sunken, theme.ink];
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${longDate(date)}, ${plural(mark?.count ?? 0, 'trip')}${mark?.tone === 'bad' ? ', needs attention' : mark?.tone === 'warn' ? ', waiting for a reply' : ''}`}
            onPress={() => onChange(date)}
            style={({ pressed }) => ({
              width: CELL, alignItems: 'center', gap: 2, paddingVertical: space.s, borderRadius: radius.m, borderWidth: 1.5, opacity: pressed ? 0.7 : 1,
              backgroundColor: on ? theme.primary : theme.surface, borderColor: on || date === today() ? theme.primary : theme.line,
            })}
          >
            <Text kind="small" style={{ color: on ? theme.onPrimary : theme.muted }}>{date === today() ? 'Today' : weekday(date).slice(0, 3)}</Text>
            <Text kind="heading" accessibilityRole="none" style={{ color: fg }}>{Number(date.slice(8))}</Text>
            <View style={{ minWidth: 24, height: 22, paddingHorizontal: space.s, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: mark ? badge[0] : 'transparent' }}>
              {!!mark && <Text kind="label" style={{ color: badge[1] }}>{mark.count}</Text>}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
