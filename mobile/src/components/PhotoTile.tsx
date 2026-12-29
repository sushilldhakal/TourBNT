import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { RIDGE, radius, space } from '@/theme';
import { Text } from './Text';

/** A photo with its name on it, like the place and category cards on the website. */
export function PhotoTile({ title, image, width, height, onPress }: { title: string; image?: string | null; width: number; height: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({ width, height, borderRadius: radius.m, overflow: 'hidden', backgroundColor: RIDGE, justifyContent: 'flex-end', opacity: pressed ? 0.85 : 1 })}
    >
      <Image source={image} contentFit="cover" transition={150} style={{ position: 'absolute', width, height }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.35" stopColor="#000000" stopOpacity="0" />
              <Stop offset="1" stopColor="#000000" stopOpacity="0.8" />
            </LinearGradient>
          </Defs>
          <Rect width={width} height={height} fill="url(#shade)" />
        </Svg>
      </View>
      <Text kind="strong" numberOfLines={2} style={{ color: '#FFFFFF', padding: space.m }}>{title}</Text>
    </Pressable>
  );
}
