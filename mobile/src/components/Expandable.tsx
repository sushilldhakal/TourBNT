import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { space, TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

export function Expandable({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <View style={{ borderBottomWidth: 1, borderColor: theme.line }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.s }}>
        <Text kind="strong" style={{ flex: 1 }}>{title}</Text>
        <Icon size={20} color={theme.muted} />
      </Pressable>
      {open && <View style={{ paddingBottom: space.l }}>{children}</View>}
    </View>
  );
}
