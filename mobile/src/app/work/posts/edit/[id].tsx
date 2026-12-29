import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { Eye, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import { deletePost, getCommentsOf, getWorkPost, type WorkPost } from '@/api/work/posts';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Notice, SectionTitle, styles } from '@/components/ui';
import { StatusPill, useAct, workScreen } from '@/components/work';
import { CommentItem } from '@/features/posts/CommentItem';
import { PostForm } from '@/features/posts/PostForm';
import { count, moment, plural } from '@/lib/format';
import { space } from '@/theme';

function Comments({ post }: { post: WorkPost }) {
  const query = useInfiniteQuery({
    queryKey: ['me', 'work', 'posts', 'comments', post.id],
    queryFn: ({ pageParam }) => getCommentsOf(post.id, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages && last.items.length > 0 ? last.page + 1 : undefined),
  });
  const list = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <View>
      <SectionTitle title="Comments" />
      {query.isError && <Notice tone="bad">{query.error.message}</Notice>}
      {query.isSuccess && !list.length && <Text color="muted">No comments yet.</Text>}
      {list.map((c) => <CommentItem key={c.id} comment={{ ...c, postId: post.id }} />)}
      {query.hasNextPage && <Button kind="soft" title="More comments" busy={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} />}
    </View>
  );
}

function EditPost() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useAct(['me', 'work', 'posts'], ['posts'], ['home']);
  // Never an old copy from the phone: saving it would undo what was written elsewhere since.
  const query = useQuery({ queryKey: ['work-post', id], queryFn: () => getWorkPost(id), staleTime: Infinity, gcTime: 0 });
  return (
    <QueryView query={query}>
      {(post) => (
        <PostForm
          key={post.id}
          post={post}
          top={
            <View style={{ gap: space.s }}>
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                <StatusPill status={post.status} />
                <Text kind="small" color="muted">{[post.author?.name, moment(post.createdAt).split(',')[0], `${count(post.views)} views`, plural(post.likes ?? 0, 'like')].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={styles.row}>
                <Button kind="soft" icon={Eye} title="Read it" onPress={() => router.push(`/blog/${id}`)} />
                <Button
                  kind="danger"
                  icon={Trash2}
                  title="Delete"
                  onPress={async () => {
                    if (!(await act(() => deletePost(id), { title: `Delete "${post.title}"?`, text: "Its comments go too. This can't be undone.", action: 'Delete' }))) return;
                    if (router.canGoBack()) router.back();
                    else router.replace('/work/posts' as Href);
                  }}
                />
              </View>
            </View>
          }
        >
          {post.enableComments && <Comments post={post} />}
        </PostForm>
      )}
    </QueryView>
  );
}

export default workScreen('/work/posts', 'Edit story', EditPost);
