import { useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { MessagesSquare } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { deleteComments, getComments, showComment, type WorkComment } from '@/api/work/posts';
import { SearchField, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Button, Chip, Empty, Footer, styles } from '@/components/ui';
import { useAct, workScreen } from '@/components/work';
import { CommentItem } from '@/features/posts/CommentItem';
import { plural } from '@/lib/format';
import { space } from '@/theme';

function Comments() {
  const client = useQueryClient();
  const act = useAct(['me', 'work', 'posts'], ['post']);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<WorkComment[] | null>(null);
  const [busy, setBusy] = useState('');
  const q = useSettled(text.trim());
  const key = ['me', 'work', 'posts', 'comments', 'all', q];
  const loaded = () => client.getQueryData<{ pages: { items: WorkComment[] }[] }>(key)?.pages.flatMap((p) => p.items) ?? [];
  const waiting = chosen?.filter((c) => !c.approve) ?? [];
  const run = async (name: string, work: () => Promise<unknown>, ask?: { title: string; text: string; action: string }) => {
    setBusy(name);
    if (await act(work, ask)) setChosen(null);
    setBusy('');
  };
  return (
    <>
      <PagedList
        gap={0}
        queryKey={key}
        load={(page, signal) => getComments(page, q, signal)}
        header={(total) => (
          <View style={{ gap: space.m }}>
            <SearchField value={text} onChange={setText} placeholder="Search comments" />
            <Text kind="small" color="muted">Comments stay hidden from readers until you approve them.</Text>
            <View style={styles.row}>
              <Text kind="small" color="muted" style={{ flex: 1 }}>{chosen ? `${chosen.length} chosen` : total === undefined ? '' : plural(total, 'comment')}</Text>
              {chosen && <Chip label="Choose all" onPress={() => setChosen(loaded())} />}
              {!!total && <Chip label={chosen ? 'Done' : 'Select'} onPress={() => setChosen(chosen ? null : [])} />}
            </View>
          </View>
        )}
        empty={<Empty icon={MessagesSquare} title="No comments found" text={q ? 'Try another word.' : 'What readers write under your stories lands here.'} />}
        render={(c) => (
          <CommentItem
            comment={c}
            about={c.post?.title ?? 'a story'}
            onAbout={() => c.post && router.push(`/work/posts/edit/${c.post.id}` as Href)}
            chosen={chosen?.some((x) => x.id === c.id)}
            onChoose={chosen ? () => setChosen(chosen.some((x) => x.id === c.id) ? chosen.filter((x) => x.id !== c.id) : [...chosen, c]) : undefined}
          />
        )}
      />
      {!!chosen?.length && (
        <Footer>
          <View style={styles.row}>
            <Button grow kind="danger" title={`Delete ${chosen.length}`} busy={busy === 'delete'} onPress={() => void run('delete', () => deleteComments(chosen.map((c) => c.id)), { title: `Delete ${plural(chosen.length, 'comment')}?`, text: "Replies to them go too. This can't be undone.", action: 'Delete' })} />
            {waiting.length > 0 && <Button grow title={`Approve ${waiting.length}`} busy={busy === 'approve'} onPress={() => void run('approve', async () => { for (const c of waiting) await showComment(c.id, true); })} />}
          </View>
        </Footer>
      )}
    </>
  );
}

export default workScreen('/work/posts/comments', 'Comments', Comments);
