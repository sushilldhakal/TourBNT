import { Image } from 'expo-image';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

interface Props {
  title: string;
  text?: ReactNode;
  icon?: LucideIcon;
  image?: string | null;
  end?: ReactNode;
  /** No line under the row: for a row alone in a card. */
  plain?: boolean;
  /** A button of its own at the end of the row. */
  action?: ReactNode;
  unread?: boolean;
  danger?: boolean;
  onPress: () => void;
}

export function ListRow({ title, text, icon: Icon, image, end, action, plain, unread, danger, onPress }: Props) {
  const theme = useTheme();
  const row = (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + 8, paddingVertical: space.s, flex: action ? 1 : undefined, opacity: pressed ? 0.6 : 1 })}
    >
      {image !== undefined && <Image source={image} contentFit="cover" style={{ width: 72, height: 72, borderRadius: radius.s, backgroundColor: theme.sunken }} />}
      {Icon && <Icon size={22} color={danger ? theme.danger : theme.primary} />}
      <View style={{ flex: 1 }}>
        <Text kind={unread === false ? 'body' : 'strong'} color={danger ? 'danger' : 'ink'} numberOfLines={2}>{title}</Text>
        {!!text && <Text kind="small" color="muted" numberOfLines={2}>{text}</Text>}
      </View>
      {!!end && <View>{end}</View>}
      {unread && <View accessibilityLabel="Unread" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.primary }} />}
      {!end && !unread && !action && <ChevronRight size={20} color={theme.muted} />}
    </Pressable>
  );
  const line = { borderBottomWidth: plain ? 0 : 1, borderColor: theme.line } as const;
  return action ? <View style={[line, { flexDirection: 'row', alignItems: 'center' }]}>{row}{action}</View> : <View style={line}>{row}</View>;
}
