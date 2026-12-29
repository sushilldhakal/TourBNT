import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Newspaper } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Empty } from '@/components/ui';
import { ago } from '@/lib/format';
import { toPlainText } from '@/lib/richText';
import { radius, space, useTheme } from '@/theme';

export default function Stories() {
  const theme = useTheme();
  return (
    <PagedList
      queryKey={['posts']}
      gap={space.xl}
      load={Api.getPosts}
      render={(post) => {
        const text = toPlainText(post.excerpt || post.content);
        return (
          <Pressable accessibilityRole="link" accessibilityLabel={post.title} onPress={() => router.push(`/blog/${post.id}`)} style={{ gap: space.s }}>
            {!!post.image && <Image source={post.image} contentFit="cover" style={{ width: '100%', aspectRatio: 1.8, borderRadius: radius.m, backgroundColor: theme.sunken }} />}
            <View>
              <Text kind="heading">{post.title}</Text>
              {!!text && <Text numberOfLines={3} color="muted">{text}</Text>}
              <Text kind="small" color="muted">{[post.author?.name, ago(post.createdAt)].filter(Boolean).join(', ')}</Text>
            </View>
          </Pressable>
        );
      }}
      empty={<Empty icon={Newspaper} title="No stories yet" />}
    />
  );
}
