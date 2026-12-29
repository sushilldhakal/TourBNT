import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { tell } from '@/lib/dialog';
import { useTheme } from '@/theme';

const WORDS = ['', 'Bad', 'Not good', 'Okay', 'Good', 'Great'];

export default function WriteReview() {
  const theme = useTheme();
  const client = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tour = useQuery({ queryKey: ['tour', id], queryFn: () => Api.getTour(id) });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const send = useMutation({
    mutationFn: () => Api.addReview(id, rating, comment.trim()),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['me', 'canReview', id] });
      void client.invalidateQueries({ queryKey: ['me', 'reviews'] });
      router.back();
      tell('Thank you', 'Your review appears once it has been checked.');
    },
  });
  return (
    <Screen>
      <Text kind="title">{tour.data ? `How was ${tour.data.title}?` : 'How was it?'}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityRole="radiogroup" accessibilityLabel="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: n === rating }} accessibilityLabel={`${n} of 5, ${WORDS[n]}`} onPress={() => setRating(n)} style={{ width: 50, height: 50, alignItems: 'center', justifyContent: 'center' }}>
            <Star size={34} color={theme.star} fill={n <= rating ? theme.star : 'none'} />
          </Pressable>
        ))}
        <Text kind="strong" style={{ flex: 1, textAlign: 'right' }}>{WORDS[rating]}</Text>
      </View>
      <Field label="Your review" value={comment} onChangeText={setComment} multiline maxLength={2000} placeholder="What should other travellers know?" />
      {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
      <Button title="Send review" disabled={!rating || !comment.trim()} busy={send.isPending} onPress={() => send.mutate()} />
    </Screen>
  );
}
