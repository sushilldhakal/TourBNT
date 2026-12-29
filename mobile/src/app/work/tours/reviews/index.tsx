import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Check, MessageSquareReply, Star, ThumbsUp, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Library from '@/api/work/library';
import { Filters, SearchField, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, styles } from '@/components/ui';
import { StatusPill, useAct, workScreen } from '@/components/work';
import { day } from '@/lib/format';
import { space, useTheme } from '@/theme';

const KEY = ['me', 'work', 'library', 'reviews'];

function ReplySheet({ review, onClose }: { review: Library.ManagedReview; onClose: () => void }) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => Library.replyToReview(review.id, text.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: KEY });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title={`Reply to ${review.user?.name ?? 'the traveller'}`} footer={<Button title="Send reply" busy={send.isPending} disabled={!text.trim()} onPress={() => send.mutate()} />}>
      {!!review.comment && <Text color="muted">{review.comment}</Text>}
      <Field label="Your reply" multiline value={text} onChangeText={setText} hint="Everyone who reads the review sees it." />
      {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
    </Sheet>
  );
}

function ReviewCard({ review: r, onReply }: { review: Library.ManagedReview; onReply: () => void }) {
  const theme = useTheme();
  const act = useAct(['me', 'work']);
  const [busy, setBusy] = useState<string | null>(null);
  const set = async (status: 'approved' | 'rejected') => {
    setBusy(status);
    await act(() => Library.setReviewStatus(r.id, status));
    setBusy(null);
  };
  return (
    <Card style={{ gap: space.m }}>
      <View style={styles.row}>
        <Image source={r.user?.avatar} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.sunken }} />
        <View style={{ flex: 1 }}>
          <Text kind="strong">{r.user?.name ?? 'Former user'}</Text>
          <Text kind="small" color="muted">{day(r.createdAt)}</Text>
        </View>
        <View><StatusPill status={r.status} label={r.status === 'pending' ? 'Waiting' : undefined} /></View>
      </View>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <View accessible accessibilityLabel={`${r.rating} of 5 stars`} style={{ flexDirection: 'row' }}>
          {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} color={theme.star} fill={n <= r.rating ? theme.star : 'transparent'} />)}
        </View>
        {r.likes > 0 && <View accessible accessibilityLabel={`${r.likes} likes`} style={[styles.row, { gap: space.xs }]}><ThumbsUp size={16} color={theme.muted} /><Text kind="small" color="muted">{r.likes}</Text></View>}
      </View>
      {!!r.comment && <Text>{r.comment}</Text>}
      {!!r.tourTitle && <Text kind="small" color="muted">{[r.tourTitle, r.tourCode].filter(Boolean).join(' · ')}</Text>}
      {r.replies.map((x) => (
        <View key={x.id} style={{ borderLeftWidth: 3, borderColor: theme.primary, paddingLeft: space.m }}>
          <Text kind="small" color="muted">{x.user?.name ?? 'Team'} · {day(x.createdAt)}</Text>
          <Text>{x.comment}</Text>
        </View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {r.status !== 'approved' && <Button icon={Check} title="Approve" busy={busy === 'approved'} disabled={!!busy} onPress={() => void set('approved')} />}
        {r.status !== 'rejected' && <Button kind="danger" icon={X} title="Reject" busy={busy === 'rejected'} disabled={!!busy} onPress={() => void set('rejected')} />}
        <Button kind="soft" icon={MessageSquareReply} title="Reply" onPress={onReply} />
      </View>
    </Card>
  );
}

function Reviews() {
  const [status, setStatus] = useState<Library.ReviewFilter>('all');
  const [text, setText] = useState('');
  const q = useSettled(text.trim());
  const [replying, setReplying] = useState<Library.ManagedReview | null>(null);
  const counts = useQuery({ queryKey: [...KEY, 'counts', q], queryFn: () => Library.getReviewCounts(q) }).data;
  const label = (name: string, n: number | undefined) => (n === undefined ? name : `${name} (${n})`);
  return (
    <>
      <PagedList
        queryKey={[...KEY, status, q]}
        load={(page, signal) => Library.getManagedReviews(status, q, page, signal)}
        header={() => (
          <View style={{ gap: space.m }}>
            <SearchField value={text} onChange={setText} placeholder="Search review, traveller or tour" />
            <Filters value={status} onChange={setStatus} options={[
              { value: 'all', label: label('All', counts && counts.pending + counts.approved + counts.rejected) }, { value: 'pending', label: label('Waiting', counts?.pending) },
              { value: 'approved', label: label('Approved', counts?.approved) }, { value: 'rejected', label: label('Rejected', counts?.rejected) },
            ]} />
          </View>
        )}
        empty={<Empty icon={Star} title={q || status !== 'all' ? 'Nothing found' : 'No reviews yet'} text={q || status !== 'all' ? 'Try another word or filter.' : 'Reviews of your tours show up here.'} />}
        render={(r) => <ReviewCard review={r} onReply={() => setReplying(r)} />}
      />
      {replying && <ReplySheet review={replying} onClose={() => setReplying(null)} />}
    </>
  );
}

export default workScreen('/work/tours/reviews', 'Reviews', Reviews);
