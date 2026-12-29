import type { ReactNode } from 'react';
import { View } from 'react-native';
import { FLAGS, space, useTheme } from '@/theme';
import { Text } from './Text';

export interface Stop {
  key: string;
  when: string;
  title: string;
  body?: ReactNode;
}

/** Days of a trip along one line, each marked in the next flag colour. */
export function Trail({ stops }: { stops: Stop[] }) {
  const theme = useTheme();
  return (
    <View>
      {stops.map((stop, i) => (
        <View key={stop.key} style={{ flexDirection: 'row', gap: space.m }}>
          <View style={{ alignItems: 'center', width: 18 }}>
            <View style={{ width: 14, height: 14, borderRadius: 7, marginTop: 5, backgroundColor: FLAGS[i % 5], borderWidth: 1.5, borderColor: theme.dark ? theme.line : theme.ink }} />
            {i < stops.length - 1 && <View style={{ flex: 1, width: 0, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: theme.line, marginTop: 4 }} />}
          </View>
          <View style={{ flex: 1, paddingBottom: space.xl, gap: 2 }}>
            <Text kind="label" color="muted">{stop.when}</Text>
            <Text kind="strong">{stop.title}</Text>
            {stop.body}
          </View>
        </View>
      ))}
    </View>
  );
}
