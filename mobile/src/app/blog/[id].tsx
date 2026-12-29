import { useMutation, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { MessagesSquare, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import * as Api from '@/api';
import type { PostComment } from '@/api/types';
import { QueryView } from '@/components/QueryView';
import { RichText } from '@/components/RichText';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { SITE_URL } from '@/lib/config';
import { ago } from '@/lib/format';
import { useSession } from '@/store/session';
import { space, TOUCH, useTheme } from '@/theme';

function Comment({ comment, depth = 0 }: { comment: PostComment; depth?: number }) {
  const theme = useTheme();
  return (
    <View style={[{ gap: space.xs }, depth > 0 && { borderLeftWidth: 3, borderColor: theme.line, paddingLeft: space.m }]}>
      <Text kind="label">{comment.user?.name ?? 'Reader'} <Text kind="small" color="muted">{ago(comment.createdAt)}</Text></Text>
      <Text>{comment.text}</Text>
      {/* Deeper answers stay at the same indent, or the text gets too narrow to read. */}
      {comment.replies?.filter((r) => r.approve).map((r) => <Comment key={r.id} comment={r} depth={1} />)}
    </View>
  );
}

function Comments({ postId }: { postId: string }) {
  const { user } = useSession();
  const [text, setText] = useState('');
  const comments = useQuery({ queryKey: ['post', postId, 'comments'], queryFn: () => Api.getPostComments(postId) });
  const add = useMutation({ mutationFn: () => Api.addPostComment(postId, text.trim()), onSuccess: () => { setText(''); void comments.refetch(); } });
  const shown = comments.data?.filter((c) => c.approve) ?? [];
  return (
    <View style={{ gap: space.l }}>
      <SectionTitle icon={MessagesSquare} title="Comments" />
      {shown.map((c) => <Comment key={c.id} comment={c} />)}
      {comments.isSuccess && !shown.length && <Text color="muted">No comments yet.</Text>}
      {user ? (
        <View style={{ gap: space.m }}>
          <Field label="Your comment" value={text} onChangeText={(t) => { setText(t); add.reset(); }} multiline maxLength={2000} />
          {add.isError && <Notice tone="bad">{add.error.message}</Notice>}
          {add.isSuccess && <Notice tone="good">Thank you. Your comment appears once it has been checked.</Notice>}
          <Button kind="soft" title="Send comment" disabled={!text.trim()} busy={add.isPending} onPress={() => add.mutate()} />
        </View>
      ) : <Button kind="soft" title="Sign in to comment" onPress={() => router.push('/login')} />}
    </View>
  );
}

export default function Post() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['post', id], queryFn: () => Api.getPost(id) });
  return (
    <QueryView query={query}>
      {(post) => (
        <Screen bleed onRefresh={() => query.refetch()} full={post.image ? <Image source={post.image} contentFit="cover" style={{ width: '100%', aspectRatio: 1.6, maxHeight: 420, backgroundColor: theme.sunken }} /> : undefined}>
          <Stack.Screen
            options={{
              headerRight: () => (
                <Pressable accessibilityRole="button" accessibilityLabel="Share this story" onPress={() => void Share.share({ message: `${post.title}\n${SITE_URL}/blog/${post.id}` }).catch(() => {})} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
                  <Share2 size={22} color={theme.ink} />
                </Pressable>
              ),
            }}
          />
          <View style={{ paddingHorizontal: space.l, paddingTop: space.l, gap: space.xl }}>
            <View>
              <Text kind="title">{post.title}</Text>
              <Text kind="small" color="muted">{[post.author?.name, ago(post.createdAt)].filter(Boolean).join(', ')}</Text>
            </View>
            <RichText content={post.content} />
            {post.enableComments !== false && <Comments postId={post.id} />}
          </View>
        </Screen>
      )}
    </QueryView>
  );
}
