import type { Tour } from '@tourbnt/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Clock, Heart, MapPin } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { money, placeName, tourLength } from '@/lib/format';
import { cardPrice } from '@/lib/pricing';
import { useSavedTours, useToggleSaved } from '@/store/saved';
import { useSession } from '@/store/session';
import { radius, space, useTheme } from '@/theme';
import { Rating, styles } from './ui';
import { Text } from './Text';

export function SaveButton({ tour, plain }: { tour: Pick<Tour, 'id' | 'title' | 'coverImage' | 'price'>; plain?: boolean }) {
  const theme = useTheme();
  const { user } = useSession();
  const saved = !!useSavedTours().data?.some((t) => t.tourId === tour.id);
  const toggle = useToggleSaved();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: saved }}
      accessibilityLabel={saved ? `Remove ${tour.title} from saved tours` : `Save ${tour.title}`}
      hitSlop={6}
      disabled={toggle.isPending}
      onPress={() => {
        if (!user) router.push('/login');
        else toggle.mutate({ saved, tour: { tourId: tour.id, title: tour.title, coverImage: tour.coverImage ?? null, price: tour.price } });
      }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: plain ? 'transparent' : theme.surface }}
    >
      <Heart size={22} color={saved ? '#D3402F' : theme.ink} fill={saved ? '#D3402F' : 'none'} />
    </Pressable>
  );
}

export function Price({ tour }: { tour: Parameters<typeof cardPrice>[0] & { pricePerPerson?: boolean } }) {
  const { price, was } = cardPrice(tour);
  return (
    <Text kind="small" color="muted">
      {was != null && <><Text kind="small" color="muted" style={{ textDecorationLine: 'line-through' }}>{money(was)}</Text>{'  '}</>}
      <Text kind="heading" color={was != null ? 'good' : 'ink'}>{money(price)}</Text>
      {tour.pricePerPerson === false ? ' per group' : ' per person'}
    </Text>
  );
}

/** `wide` fills the column; otherwise it is a card in a sideways row. */
export function TourCard({ tour, wide }: { tour: Tour; wide?: boolean }) {
  const theme = useTheme();
  const length = tourLength(tour);
  const place = placeName(tour.location);
  return (
    <View style={[{ backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderRadius: radius.m, overflow: 'hidden' }, wide ? { width: '100%' } : { width: 268 }]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${tour.title}, ${money(cardPrice(tour).price)}`} onPress={() => router.push(`/tour/${tour.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, flex: 1 })}>
        <Image source={tour.coverImage} recyclingKey={tour.id} contentFit="cover" transition={150} style={{ width: '100%', aspectRatio: wide ? 1.9 : 1.6, backgroundColor: theme.sunken }} />
        <View style={{ padding: space.m, gap: space.xs, flex: 1 }}>
          <Text kind="strong" numberOfLines={2} style={{ fontSize: 17 }}>{tour.title}</Text>
          {!!(length || place) && (
            <View style={[styles.row, { flexWrap: 'wrap', rowGap: 0, columnGap: space.m }]}>
              {!!length && <View style={[styles.row, { gap: space.xs }]}><Clock size={15} color={theme.muted} /><Text kind="small" color="muted">{length}</Text></View>}
              {!!place && <View style={[styles.row, { gap: space.xs, flexShrink: 1 }]}><MapPin size={15} color={theme.muted} /><Text kind="small" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>{place}</Text></View>}
            </View>
          )}
          <Rating value={tour.averageRating} count={tour.approvedReviewCount ?? tour.reviewCount} />
          <View style={{ flex: 1, justifyContent: 'flex-end' }}><Price tour={tour} /></View>
        </View>
      </Pressable>
      <View style={{ position: 'absolute', top: space.s, right: space.s }}><SaveButton tour={tour} /></View>
    </View>
  );
}
