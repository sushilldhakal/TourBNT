import { localIsoDate } from '@tourbnt/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Building2, CalendarDays, Check, CircleCheck, CircleHelp, CircleX, Info, MessageCircle, Route, Share2, Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import * as Api from '@/api';
import { Expandable } from '@/components/Expandable';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { RichText } from '@/components/RichText';
import { Text } from '@/components/Text';
import { Price, SaveButton } from '@/components/TourCard';
import { Trail } from '@/components/Trail';
import { Button, Card, Notice, Rating, Screen, SectionTitle, styles } from '@/components/ui';
import { SITE_URL } from '@/lib/config';
import { getSchedule } from '@/lib/departures';
import { ago, day, dayRange, factValue, money, placeName, plural, tourLength } from '@/lib/format';
import { adultOptions } from '@/lib/pricing';
import { toBlocks } from '@/lib/richText';
import { useSession } from '@/store/session';
import { NIGHT_SKY, radius, space, TOUCH, useTheme } from '@/theme';

function Gallery({ images, title }: { images: { src: string; caption?: string }[]; title: string }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  const height = Math.min(width * 0.75, 420);
  return (
    <View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))} scrollEventThrottle={64}>
        {images.map((image, i) => (
          <Image key={image.src} source={image.src} alt={image.caption || `${title}, photo ${i + 1}`} contentFit="cover" style={{ width, height, backgroundColor: theme.sunken }} />
        ))}
      </ScrollView>
      {images.length > 1 && (
        <View style={{ position: 'absolute', right: space.l, bottom: space.m, backgroundColor: `${NIGHT_SKY}CC`, borderRadius: radius.full, paddingHorizontal: space.m }}>
          <Text kind="label" style={{ color: '#FFFFFF' }}>{at + 1} of {images.length}</Text>
        </View>
      )}
    </View>
  );
}

function Reviews({ tourId }: { tourId: string }) {
  const theme = useTheme();
  const { user } = useSession();
  const [pages, setPages] = useState(1);
  const reviews = useQuery({
    queryKey: ['tour', tourId, 'reviews', pages],
    queryFn: async () => {
      const all = await Promise.all(Array.from({ length: pages }, (_, i) => Api.getTourReviews(tourId, i + 1)));
      return { ...all[0], items: all.flatMap((p) => p.items) };
    },
    placeholderData: (before) => before,
  });
  const allowed = useQuery({ queryKey: ['me', 'canReview', tourId], queryFn: () => Api.getReviewEligibility(tourId), enabled: !!user });
  return (
    <View style={{ gap: space.m }}>
      <SectionTitle icon={Star} title="Reviews" />
      {allowed.data?.canReview && <Button kind="soft" title="Write a review" onPress={() => router.push(`/review/${tourId}`)} />}
      <QueryView query={reviews}>
        {({ items, totalPages }) => (
          <View style={{ gap: space.l }}>
            {items.length === 0 && <Text color="muted">No reviews yet. Travellers can write one after their trip.</Text>}
            {items.map((r) => (
              <View key={r.id} style={{ gap: space.xs }}>
                <View style={styles.row}>
                  <Text kind="strong" style={{ flex: 1 }}>{r.user?.name ?? 'Traveller'}</Text>
                  <Text kind="small" color="muted">{ago(r.createdAt)}</Text>
                </View>
                <Rating value={r.rating} count={1} hideCount />
                {!!r.comment && <Text>{r.comment}</Text>}
                {r.replies?.map((reply) => (
                  <View key={reply.id} style={{ borderLeftWidth: 3, borderColor: theme.line, paddingLeft: space.m }}>
                    <Text kind="label">{reply.user?.name ?? 'Tour operator'}</Text>
                    <Text kind="small">{reply.comment}</Text>
                  </View>
                ))}
              </View>
            ))}
            {pages < totalPages && <Button kind="soft" title="More reviews" busy={reviews.isFetching} onPress={() => setPages(pages + 1)} />}
          </View>
        )}
      </QueryView>
    </View>
  );
}

export default function TourScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['tour', id], queryFn: () => Api.getTour(id) });
  const operator = useQuery({ queryKey: ['tour', id, 'business'], queryFn: () => Api.getTourBusiness(id) });

  return (
    <QueryView query={query}>
      {(tour) => {
        const gallery = (tour.gallery ?? []).map((g) => ({ src: g.image, caption: g.caption }));
        const images = [...(tour.coverImage ? [{ src: tour.coverImage, caption: undefined }] : []), ...gallery]
          .filter((image, i, all) => image.src && all.findIndex((other) => other.src === image.src) === i);
        const facts = (tour.facts ?? []).map((f) => [f.title ?? f.name ?? '', factValue(f)] as const).filter(([label, value]) => label && value);
        const schedule = getSchedule(tour.tourDates, localIsoDate());
        const options = adultOptions(tour);
        const bookable = schedule.kind === 'window' || schedule.trips.length > 0;
        const included = toBlocks(tour.include);
        const excluded = toBlocks(tour.exclude);
        const place = [tourLength(tour), placeName(tour.location)].filter(Boolean).join(' in ');
        const ask = () => router.push({ pathname: '/contact', params: { tourId: tour.id, tourTitle: tour.title } });
        return (
          <>
            <Stack.Screen
              options={{
                headerRight: () => (
                  <View style={{ flexDirection: 'row' }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Share this tour"
                      onPress={() => void Share.share({ message: `${tour.title}\n${SITE_URL}/tours/${tour.id}` }).catch(() => {})}
                      style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Share2 size={22} color={theme.ink} />
                    </Pressable>
                    <SaveButton tour={tour} plain />
                  </View>
                ),
              }}
            />
            <Screen
              bleed
              onRefresh={() => Promise.all([query.refetch(), operator.refetch()])}
              full={images.length ? <Gallery images={images} title={tour.title} /> : undefined}
              footer={
                <View style={[styles.row, { gap: space.l }]}>
                  <View style={{ flex: 1 }}><Price tour={tour} /></View>
                  {bookable ? <Button title="Choose a date" onPress={() => router.push(`/book/${tour.id}`)} /> : <Button title="Ask for dates" onPress={ask} />}
                </View>
              }
            >
              <View style={{ paddingHorizontal: space.l, paddingTop: space.l, gap: space.xl }}>
                <View style={{ gap: space.xs }}>
                  <Text kind="title">{tour.title}</Text>
                  {!!place && <Text color="muted">{place}</Text>}
                  <Rating value={tour.averageRating} count={tour.approvedReviewCount ?? tour.reviewCount} />
                </View>
                <RichText content={tour.description || tour.excerpt} />

                {facts.length > 0 && (
                  <View style={{ gap: space.m }}>
                    <SectionTitle icon={Info} title="Good to know" />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.m }}>
                      {facts.map(([label, value]) => (
                        <View key={label} style={{ width: '50%', paddingRight: space.m }}>
                          <Text kind="small" color="muted">{label}</Text>
                          <Text kind="strong">{value}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {!!tour.itinerary?.length && (
                  <View style={{ gap: space.m }}>
                    <SectionTitle icon={Route} title="Day by day" />
                    <Trail
                      stops={tour.itinerary.map((stop, i) => ({
                        key: stop.id ?? String(i),
                        when: String(stop.day ?? '').trim() || `Day ${i + 1}`,
                        title: stop.title || stop.destination || `Day ${i + 1}`,
                        body: <RichText content={stop.description} />,
                      }))}
                    />
                  </View>
                )}

                {included.length > 0 && <View style={{ gap: space.m }}><SectionTitle icon={CircleCheck} title="Included" /><RichText content={tour.include} mark="✓" /></View>}
                {excluded.length > 0 && <View style={{ gap: space.m }}><SectionTitle icon={CircleX} title="Not included" /><RichText content={tour.exclude} mark="–" /></View>}

                <View style={{ gap: space.m }}>
                  <SectionTitle icon={CalendarDays} title="Dates and prices" />
                  {!bookable && <Notice>There are no dates to book right now. Ask the operator when the next trip leaves.</Notice>}
                  {schedule.kind === 'window' && <Text>Start on any day between {day(schedule.from)} and {day(schedule.to)}.</Text>}
                  {schedule.kind === 'departures' && schedule.trips.slice(0, 4).map((t) => (
                    <View key={t.start} style={styles.row}>
                      <Check size={18} color={theme.good} />
                      <Text style={{ flex: 1 }}>{dayRange(t.start, t.end)}</Text>
                      {!!t.label && <Text kind="small" color="muted">{t.label}</Text>}
                    </View>
                  ))}
                  {schedule.kind === 'departures' && schedule.trips.length > 4 && <Text color="muted">And {plural(schedule.trips.length - 4, 'later date')}.</Text>}
                  {options.length > 1 && options.map((o) => (
                    <View key={o.id ?? o.name} style={styles.row}>
                      <Text style={{ flex: 1 }}>{o.name}</Text>
                      <Text kind="strong">{money(o.price)}</Text>
                    </View>
                  ))}
                </View>

                {!!tour.faqs?.length && (
                  <View>
                    <SectionTitle icon={CircleHelp} title="Questions and answers" />
                    {tour.faqs.map((f, i) => <Expandable key={f.id ?? i} title={f.question}><RichText content={f.answer} /></Expandable>)}
                  </View>
                )}

                <Card>
                  {operator.data && (
                    <ListRow
                      plain
                      icon={Building2}
                      title={operator.data.name}
                      text={operator.data.tourCount ? `Runs ${plural(operator.data.tourCount, 'tour')} on TourBNT` : 'Tour operator'}
                      onPress={() => router.push(`/agency/${operator.data!.id}`)}
                    />
                  )}
                  <Button kind="soft" icon={MessageCircle} title="Ask a question" onPress={ask} />
                </Card>

                <Reviews tourId={tour.id} />
              </View>
            </Screen>
          </>
        );
      }}
    </QueryView>
  );
}
