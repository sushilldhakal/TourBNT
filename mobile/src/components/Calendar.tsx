import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { longDate } from '@tourbnt/shared';
import { canStartOn, firstDay, lastDay, monthGrid, type Schedule, shiftMonth } from '@/lib/departures';
import { monthName } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { styles } from './ui';
import { Text } from './Text';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** Pick a first day. Only days the tour can start on can be pressed. */
export function Calendar({ schedule, value, onChange }: { schedule: Schedule; value: string | null; onChange: (day: string) => void }) {
  const theme = useTheme();
  const first = (firstDay(schedule) ?? '').slice(0, 7);
  const last = (lastDay(schedule) ?? '').slice(0, 7);
  const [month, setMonth] = useState((value ?? '').slice(0, 7) || first);
  if (!month) return null;

  const arrow = (by: 1 | -1) => {
    const off = by < 0 ? month <= first : month >= last;
    const Icon = by < 0 ? ChevronLeft : ChevronRight;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={by < 0 ? 'Previous month' : 'Next month'}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => setMonth(shiftMonth(month, by))}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.25 : 1 }}
      >
        <Icon size={24} color={theme.ink} />
      </Pressable>
    );
  };

  return (
    <View>
      <View style={styles.row}>
        {arrow(-1)}
        <Text kind="strong" center style={{ flex: 1 }} accessibilityLiveRegion="polite">{monthName(month)}</Text>
        {arrow(1)}
      </View>
      <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEKDAYS.map((d) => <Text key={d} kind="small" color="muted" center style={{ flex: 1 }}>{d}</Text>)}
      </View>
      {monthGrid(month).map((week, i) => (
        <View key={i} style={{ flexDirection: 'row' }}>
          {week.map((d, j) => {
            if (!d) return <View key={j} style={{ flex: 1 }} />;
            const open = canStartOn(schedule, d);
            const on = d === value;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={longDate(d)}
                accessibilityState={{ disabled: !open, selected: on }}
                disabled={!open}
                onPress={() => onChange(d)}
                style={{ flex: 1, height: 46, padding: 2 }}
              >
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: on ? theme.primary : open ? theme.primarySoft : 'transparent' }}>
                  <Text kind={open ? 'strong' : 'small'} style={{ color: on ? theme.onPrimary : open ? theme.ink : theme.muted, opacity: open ? 1 : 0.5 }}>{Number(d.slice(8))}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <Text kind="small" color="muted" style={{ marginTop: space.s }}>Days in colour are open for departure.</Text>
    </View>
  );
}
