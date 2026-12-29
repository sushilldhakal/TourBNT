import { Star } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { type BusinessReview, getReviews, replyToReview } from '@/api/work/partners';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Rating, styles } from '@/components/ui';
import { ago } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { FormSheet } from './FormSheet';
import { businessKey } from './keys';
import type { TabProps } from './Workspace';

export function ReviewsTab({ business, head }: TabProps) {
  const theme = useTheme();
  const [answering, setAnswering] = useState<BusinessReview | null>(null);
  return (
    <>
      <PagedList
        queryKey={businessKey(business.id, 'reviews')}
        load={(page) => getReviews(business.id, page)}
        gap={space.m}
        header={() => <View style={{ paddingBottom: space.l }}>{head}</View>}
        empty={<Empty icon={Star} title="No reviews yet" text="Approved reviews from travellers show up here, and you can answer them." />}
        render={(r) => (
          <Card>
            <View style={styles.row}>
              <Text kind="strong" style={{ flex: 1 }}>{r.user?.name || 'Anonymous'}</Text>
              <Rating value={r.rating} count={1} hideCount />
            </View>
            {!!r.createdAt && <Text kind="small" color="muted">{ago(r.createdAt)}</Text>}
            <Text>{r.comment}</Text>
            {r.replies?.map((reply) => (
              <View key={reply.id} style={{ borderLeftWidth: 3, borderColor: theme.line, paddingLeft: space.m }}>
                <Text kind="label">{reply.user?.name || 'Reply'}</Text>
                <Text kind="small">{reply.comment}</Text>
              </View>
            ))}
            <Button kind="soft" title="Answer" onPress={() => setAnswering(r)} />
          </Card>
        )}
      />
      {answering && <ReplySheet review={answering} business={business.id} onClose={() => setAnswering(null)} />}
    </>
  );
}

function ReplySheet({ review, business, onClose }: { review: BusinessReview; business: string; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <FormSheet
      title={`Answer ${review.user?.name || 'this review'}`}
      onClose={onClose}
      action="Post answer"
      ready={text.trim() !== ''}
      keys={[businessKey(business, 'reviews')]}
      onSubmit={async () => { await replyToReview(review.id, text.trim()); }}
    >
      <Text color="muted">{review.comment}</Text>
      <Field multiline label="Your answer" value={text} onChangeText={setText} hint="Everyone can read it." />
    </FormSheet>
  );
}
