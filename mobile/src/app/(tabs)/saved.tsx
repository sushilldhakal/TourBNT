import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { View } from 'react-native';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { SaveButton } from '@/components/TourCard';
import { Empty, Loading, Screen } from '@/components/ui';
import { money } from '@/lib/format';
import { useSavedTours } from '@/store/saved';
import { useSession } from '@/store/session';

export default function Saved() {
  const { user, ready } = useSession();
  const saved = useSavedTours();
  if (!ready) return <Loading />;
  return (
    <Screen top onRefresh={user ? () => saved.refetch() : undefined}>
      <Text kind="title">Saved tours</Text>
      {!user ? <SignInFirst icon={Heart} title="Keep the ones you like" text="Sign in and tap the heart on a tour. Your list is the same here and on the website." />
      : (
        <QueryView query={saved}>
          {(tours) => tours.length === 0
            ? <Empty icon={Heart} title="Nothing saved yet" text="Tap the heart on a tour to keep it here." action="Explore tours" onAction={() => router.navigate('/explore')} />
            : (
              <View>
                {tours.map((t) => (
                  <ListRow
                    key={t.tourId}
                    image={t.coverImage}
                    title={t.title}
                    text={t.price == null ? undefined : `Listed at ${money(t.price)}`}
                    action={<SaveButton plain tour={{ id: t.tourId, title: t.title, coverImage: t.coverImage, price: t.price ?? 0 }} />}
                    onPress={() => router.push(`/tour/${t.tourId}`)}
                  />
                ))}
              </View>
            )}
        </QueryView>
      )}
    </Screen>
  );
}
