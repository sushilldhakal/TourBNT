import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Star } from 'lucide-react-native';
import { Pressable } from 'react-native';
import * as Api from '@/api';
import type { MyReview } from '@/api/types';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Card, Empty, Pill, Rating, Screen, type Tone } from '@/components/ui';
import { useSession } from '@/store/session';

const STATUS: Record<MyReview['status'], [string, Tone]> = { pending: ['Being checked', 'warn'], approved: ['Published', 'good'], rejected: ['Not published', 'bad'] };

export default function MyReviews() {
  const { user } = useSession();
  const query = useQuery({ queryKey: ['me', 'reviews'], queryFn: Api.getMyReviews, enabled: !!user });
  if (!user) return <Screen><SignInFirst icon={Star} title="My reviews" text="Sign in to see what you wrote." /></Screen>;
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {(list) => list.length === 0
          ? <Empty icon={Star} title="No reviews yet" text="After a trip, open the tour and tell others how it was." />
          : list.map((r) => (
            <Pressable key={r.id} accessibilityRole="link" onPress={() => router.push(`/tour/${r.tourId}`)}>
              <Card>
                <Text kind="strong">{r.tourTitle}</Text>
                <Rating value={r.rating} count={1} hideCount />
                <Text>{r.comment}</Text>
                <Pill label={STATUS[r.status][0]} tone={STATUS[r.status][1]} />
              </Card>
            </Pressable>
          ))}
      </QueryView>
    </Screen>
  );
}
