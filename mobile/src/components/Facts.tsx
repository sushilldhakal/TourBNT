import { View } from 'react-native';
import { space, useTheme } from '@/theme';
import { Text } from './Text';

/** Label and value lines; the last can be the total. */
export function Facts({ rows, total, wideLabels }: { wideLabels?: boolean; rows: [string, string | null | undefined][]; total?: [string, string] }) {
  const theme = useTheme();
  return (
    <View style={{ gap: space.s }}>
      {rows.filter(([, value]) => value).map(([label, value]) => (
        <View key={label} style={{ flexDirection: 'row', gap: space.l }}>
          <Text color="muted" style={wideLabels ? { flex: 3 } : { maxWidth: '45%' }}>{label}</Text>
          <Text style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>{value}</Text>
        </View>
      ))}
      {total && (
        <View style={{ flexDirection: 'row', gap: space.l, borderTopWidth: 1, borderColor: theme.line, paddingTop: space.s }}>
          <Text kind="strong" style={{ flex: 1 }}>{total[0]}</Text>
          <Text kind="heading">{total[1]}</Text>
        </View>
      )}
    </View>
  );
}
