import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { space, TOUCH, useTheme } from '@/theme';

/** A round picture, or the first letters of the name. */
export function Avatar({ name, image, size = 44 }: { name: string; image?: string | null; size?: number }) {
  const theme = useTheme();
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text kind="label" style={{ color: theme.dark ? theme.ink : theme.primary, fontSize: size * 0.36, lineHeight: size * 0.5 }}>{letters || '?'}</Text>
      {!!image && <Image source={image} contentFit="cover" style={{ position: 'absolute', width: size, height: size }} />}
    </View>
  );
}

interface Props {
  name: string;
  image?: string | null;
  text?: string;
  /** Under the text, for small labels. */
  children?: ReactNode;
  end?: ReactNode;
  lines?: number;
  onPress?: () => void;
}

export function PersonRow({ name, image, text, children, end, lines = 1, onPress }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + 8, paddingVertical: space.m, borderBottomWidth: 1, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}
    >
      <Avatar name={name} image={image} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text kind="strong" numberOfLines={1}>{name}</Text>
        {!!text && <Text kind="small" color="muted" numberOfLines={lines}>{text}</Text>}
        {children}
      </View>
      {end}
    </Pressable>
  );
}
