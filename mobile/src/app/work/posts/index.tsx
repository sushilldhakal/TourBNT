import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Eye, FileText, Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { deletePost, getMyPosts, type PostStatus } from '@/api/work/posts';
import { Filters, SearchField } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Empty, Screen } from '@/components/ui';
import { HeaderAdd, More, useAct, workScreen } from '@/components/work';
import { count, moment, plural } from '@/lib/format';
import { useSession } from '@/store/session';

function Posts() {
  const { user } = useSession();
  const act = useAct(['me', 'work', 'posts'], ['posts'], ['home']);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<PostStatus | ''>('');
  const query = useQuery({ queryKey: ['me', 'work', 'posts', 'list'], queryFn: getMyPosts });
  const add = () => router.push('/work/posts/add' as Href);
  return (
    <Screen onRefresh={() => query.refetch()}>
      <HeaderAdd label="Write a story" onPress={add} />
      <QueryView query={query}>
        {(posts) => {
          if (!posts.length) return <Empty icon={FileText} title="No stories yet" text="Share tips, news and trips. Travellers read them under Travel stories." action="Write a story" onAction={add} />;
          const needle = text.trim().toLowerCase();
          const found = posts.filter((p) => `${p.title} ${p.author?.name ?? ''} ${(p.tags ?? []).join(' ')}`.toLowerCase().includes(needle));
          const shown = found.filter((p) => !status || p.status === status);
          return (
            <>
              <SearchField value={text} onChange={setText} placeholder="Search title, author or tag" />
              <Filters
                value={status}
                onChange={setStatus}
                options={[{ value: '' as const, label: `All ${found.length}` }, ...(['Published', 'Draft', 'Archived'] as const).map((s) => ({ value: s, label: `${s} ${found.filter((p) => p.status === s).length}` }))]}
              />
              {!shown.length && <Empty icon={FileText} title="No stories found" text="Try another word or status." />}
              <View>
                {shown.map((p) => (
                  <ListRow
                    key={p.id}
                    title={p.title}
                    image={p.image}
                    // Published is the usual case, so only the others are named.
                    text={
                      <Text kind="small" color="muted">
                        {[user?.roles === 'admin' && p.author?.name, moment(p.createdAt).split(',')[0]].filter(Boolean).join(' · ')}
                        {'\n'}
                        {p.status !== 'Published' && <Text kind="label" color="warn">{p.status} · </Text>}
                        {[`${count(p.views)} views`, p.commentsCount && plural(p.commentsCount, 'comment')].filter(Boolean).join(' · ')}
                      </Text>
                    }
                    onPress={() => router.push(`/work/posts/edit/${p.id}` as Href)}
                    action={
                      <More
                        title={p.title}
                        actions={[
                          { title: 'Edit', icon: Pencil, onPress: () => router.push(`/work/posts/edit/${p.id}` as Href) },
                          { title: 'Read it', icon: Eye, onPress: () => router.push(`/blog/${p.id}`) },
                          { title: 'Delete', icon: Trash2, danger: true, onPress: () => void act(() => deletePost(p.id), { title: `Delete "${p.title}"?`, text: "Its comments go too. This can't be undone.", action: 'Delete' }) },
                        ]}
                      />
                    }
                  />
                ))}
              </View>
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

export default workScreen('/work/posts', 'Stories', Posts);
