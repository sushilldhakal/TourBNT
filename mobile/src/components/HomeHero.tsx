import { router } from 'expo-router';
import { Search } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { MAX_WIDTH } from '@/components/ui';
import { NIGHT_SKY, radius, RIDGE, space, TOUCH, useTheme } from '@/theme';
import { PrayerFlags } from './PrayerFlags';
import { Text } from './Text';

/** Night-blue sky, flags across it, and a ridge that runs into the page. */
export function HomeHero({ name }: { name?: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: NIGHT_SKY, paddingTop: insets.top }}>
      <PrayerFlags count={15} height={52} onDark />
      <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, paddingTop: space.l, gap: space.l }}>
        <View>
          {!!name && <Text style={{ color: '#B9D3E6' }}>Namaste, {name}</Text>}
          <Text kind="hero" style={{ color: '#FFFFFF' }}>Where will the{'\n'}trail take you?</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.navigate('/explore')}
          style={{ minHeight: TOUCH + 4, borderRadius: radius.m, backgroundColor: theme.surface, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l }}
        >
          <Search size={20} color={theme.muted} />
          <Text color="muted">Search treks, places, tours</Text>
        </Pressable>
      </View>
      <Svg width="100%" height={92} viewBox="0 0 390 92" preserveAspectRatio="none">
        <Path d="M0 62 L44 38 L70 50 L118 12 L150 42 L176 30 L214 58 L262 22 L300 48 L334 34 L390 60 V92 H0Z" fill={RIDGE} />
        <Path d="M118 12 L103 24 L112 27 L119 22 L127 30 L133 26Z M262 22 L248 32 L257 35 L263 30 L272 37 L279 33Z" fill="#DCEBF5" />
        <Path d="M0 84 L58 60 L104 78 L160 56 L222 82 L280 62 L330 80 L390 66 V92 H0Z" fill={theme.bg} />
      </Svg>
    </View>
  );
}
