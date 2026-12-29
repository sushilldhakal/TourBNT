import Svg, { Path } from 'react-native-svg';
import { View } from 'react-native';
import { FLAGS, useTheme } from '@/theme';

interface Props {
  count?: number;
  /** Flags after this many are only outlined: used as a progress indicator. */
  raised?: number;
  height?: number;
  onDark?: boolean;
  label?: string;
}

const W = 300;

/** A string of prayer flags across the width. Decoration, or with `raised` how far along something is. */
export function PrayerFlags({ count = 15, raised, height = 34, onDark, label }: Props) {
  const theme = useTheme();
  const cord = onDark ? '#FFFFFF' : theme.muted;
  const sag = 9;
  const y = (x: number) => 2 + sag * 4 * (x / W) * (1 - x / W);
  const step = W / count;
  const width = step * 0.74;
  const drop = 34 - sag - 5;
  return (
    <View
      accessible={!!label}
      accessibilityLabel={label}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
    >
      <Svg width="100%" height={height} viewBox={`0 0 ${W} 34`} preserveAspectRatio="none">
        {Array.from({ length: count }, (_, i) => {
          const x = step * i + (step - width) / 2;
          const up = raised === undefined || i < raised;
          return (
            <Path
              key={i}
              d={`M${x} ${y(x)} L${x + width} ${y(x + width)} L${x + width} ${y(x + width) + drop} L${x + width / 2} ${y(x + width / 2) + drop - 2} L${x} ${y(x) + drop} Z`}
              fill={up ? FLAGS[i % FLAGS.length] : 'none'}
              stroke={up ? (theme.dark || onDark ? 'none' : '#0F2A4022') : theme.muted}
              strokeWidth={0.7}
            />
          );
        })}
        <Path d={`M0 2 Q${W / 2} ${2 + sag * 2} ${W} 2`} stroke={cord} strokeWidth={1} fill="none" />
      </Svg>
    </View>
  );
}
