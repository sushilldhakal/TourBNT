import { localIsoDate, parseIsoDate } from '@tourbnt/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { BookOpen, Building2, Compass, Luggage, MapPin, Mountain, Star } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import { HomeHero } from '@/components/HomeHero';
import { ListRow } from '@/components/ListRow';
import { PhotoTile } from '@/components/PhotoTile';
import { QueryView } from '@/components/QueryView';
import { Shelf } from '@/components/Shelf';
import { Text } from '@/components/Text';
import { TourCard } from '@/components/TourCard';
import { Card, Rating, Screen, SectionTitle } from '@/components/ui';
import { ago, day } from '@/lib/format';
import { useSession } from '@/store/session';
import { space } from '@/theme';

export default function Home() {
  const client = useQueryClient();
  const { user } = useSession();
  const home = useQuery({ queryKey: ['home'], queryFn: Api.getHome });
  const bookings = useQuery({ queryKey: ['me', 'bookings'], queryFn: Api.getMyBookings, enabled: !!user });
  const today = localIsoDate();
  const next = bookings.data
    ?.filter((b) => (b.status === 'confirmed' || b.status === 'pending') && (parseIsoDate(b.departureDate) ?? '') >= today)
    .sort((a, b) => a.departureDate.localeCompare(b.departureDate))[0];

  return (
    <Screen
      bleed
      onRefresh={() => Promise.all([client.invalidateQueries({ queryKey: ['home'] }), client.invalidateQueries({ queryKey: ['me', 'bookings'] })])}
      full={<HomeHero name={user?.name.split(' ')[0]} />}
    >
      <StatusBar style="light" />
      {next && (
        <View style={{ paddingHorizontal: space.l }}>
          <Card style={{ paddingVertical: space.xs }}>
            <ListRow plain icon={Luggage} title={next.tourTitle} text={`Your next trip leaves on ${day(next.departureDate)}`} onPress={() => router.push(`/booking/${next.id}`)} />
          </Card>
        </View>
      )}
      <QueryView query={home}>
        {(feed) => (
          <View style={{ gap: space.xl + space.s }}>
            {feed.tours.length > 0 && (
              <Shelf title="Tours to start with" icon={Compass} action="See all" onAction={() => router.navigate('/explore')}>
                {feed.tours.map((tour) => <TourCard key={tour.id} tour={tour} />)}
              </Shelf>
            )}
            {feed.destinations.length > 0 && (
              <Shelf title="Places" icon={MapPin}>
                {feed.destinations.map((place) => (
                  <PhotoTile key={place.id} title={place.name} image={place.coverImage} width={150} height={190} onPress={() => router.push(`/destination/${place.id}`)} />
                ))}
              </Shelf>
            )}
            {feed.categories.length > 0 && (
              <Shelf title="What do you feel like?" icon={Mountain}>
                {feed.categories.map((c) => <PhotoTile key={c.id} title={c.name} image={c.imageUrl} width={190} height={130} onPress={() => router.push(`/category/${c.id}`)} />)}
              </Shelf>
            )}
            {feed.reviews.length > 0 && (
              <Shelf title="From people who went" icon={Star}>
                {feed.reviews.map((r) => (
                  <Pressable key={r.id} accessibilityRole="link" disabled={!r.tourId} onPress={() => router.push(`/tour/${r.tourId!}`)}>
                    <Card style={{ width: 280, flex: 1 }}>
                      <Rating value={r.rating} count={1} hideCount />
                      <Text numberOfLines={5}>{r.comment}</Text>
                      <Text kind="small" color="muted">{[r.user?.name, r.tourTitle].filter(Boolean).join(', ')}</Text>
                    </Card>
                  </Pressable>
                ))}
              </Shelf>
            )}
            <View style={{ paddingHorizontal: space.l, gap: space.s }}>
              {feed.posts.length > 0 && (
                <>
                  <SectionTitle icon={BookOpen} title="Travel stories" action="See all" onAction={() => router.push('/stories')} />
                  {feed.posts.slice(0, 4).map((p) => (
                    <ListRow key={p.id} image={p.image ?? null} title={p.title} text={ago(p.createdAt)} onPress={() => router.push(`/blog/${p.id}`)} />
                  ))}
                </>
              )}
              <ListRow icon={Building2} title="Meet the tour operators" text="Local companies that run these trips" onPress={() => router.push('/agencies')} />
            </View>
          </View>
        )}
      </QueryView>
    </Screen>
  );
}
