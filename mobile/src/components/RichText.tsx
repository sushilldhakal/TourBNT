import { Image } from 'expo-image';
import { Linking, View } from 'react-native';
import { type Span, toBlocks } from '@/lib/richText';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from './Text';

function Spans({ spans }: { spans: Span[] }) {
  return spans.map((s, i) => (
    <Text
      key={i}
      color={s.href ? 'primary' : undefined}
      accessibilityRole={s.href ? 'link' : undefined}
      onPress={s.href ? () => void Linking.openURL(s.href!).catch(() => {}) : undefined}
      style={[s.bold && { fontFamily: font.bold }, s.italic && { fontStyle: 'italic' }, s.href && { textDecorationLine: 'underline' }]}
    >
      {s.text}
    </Text>
  ));
}

/** Seller-written text. `mark` replaces the bullets of lists (included and not included). */
export function RichText({ content, mark }: { content: unknown; mark?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: space.s }}>
      {toBlocks(content).map((block, i) => {
        switch (block.type) {
          case 'image':
            return <Image key={i} source={block.src} alt={block.alt} contentFit="cover" style={{ width: '100%', aspectRatio: 1.6, borderRadius: radius.m, backgroundColor: theme.sunken }} />;
          case 'heading':
            return <Text key={i} kind="strong" accessibilityRole="header" style={{ marginTop: space.s, fontSize: 18 }}><Spans spans={block.spans} /></Text>;
          case 'quote':
            return <View key={i} style={{ borderLeftWidth: 3, borderColor: theme.primary, paddingLeft: space.m }}><Text color="muted"><Spans spans={block.spans} /></Text></View>;
          case 'item':
            return (
              <View key={i} style={{ flexDirection: 'row', gap: space.s, paddingLeft: block.depth * space.l }}>
                <Text color="primary" style={{ minWidth: 14 }}>{mark ?? block.marker}</Text>
                <Text style={{ flex: 1 }}><Spans spans={block.spans} /></Text>
              </View>
            );
          default:
            return <Text key={i}><Spans spans={block.spans} /></Text>;
        }
      })}
    </View>
  );
}
