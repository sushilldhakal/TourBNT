import { localIsoDate, parseIsoDate } from '@tourbnt/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Luggage, Search } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import type { Booking } from '@/api/types';
import { BookingStatus } from '@/components/BookingStatus';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Card, Empty, Loading, Screen, SectionTitle } from '@/components/ui';
import { day, people } from '@/lib/format';
import { guestTripsQuery } from '@/store/guestTrips';
import { useSession } from '@/store/session';
import { space, useTheme } from '@/theme';

function TripCard({ booking }: { booking: Booking }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/booking/${booking.id}`)}>
      <Card style={{ padding: 0, overflow: 'hidden', flexDirection: 'row', gap: 0 }}>
        <Image source={booking.tour?.coverImage} contentFit="cover" style={{ width: 96, backgroundColor: theme.sunken }} />
        <View style={{ flex: 1, padding: space.m, gap: space.xs }}>
          <Text kind="strong" numberOfLines={2}>{booking.tourTitle}</Text>
          <Text kind="small" color="muted">{day(booking.departureDate)}, {people(booking.participants)}</Text>
          <BookingStatus status={booking.status} />
        </View>
      </Card>
    </Pressable>
  );
}

export default function Trips() {
  const { user, ready } = useSession();
  const bookings = useQuery({ queryKey: ['me', 'bookings'], queryFn: Api.getMyBookings, enabled: !!user });
  const guest = useQuery(guestTripsQuery);
  if (!ready) return <Loading />;

  const today = localIsoDate();
  const isAhead = (b: Booking) => (b.status === 'pending' || b.status === 'confirmed') && (parseIsoDate(b.departureDate) ?? '') >= today;
  return (
    <Screen top onRefresh={() => Promise.all([user && bookings.refetch(), guest.refetch()])}>
      <Text kind="title">Your trips</Text>
      {user ? (
        <QueryView query={bookings}>
          {(all) => {
            const ahead = all.filter(isAhead).sort((a, b) => a.departureDate.localeCompare(b.departureDate));
            const rest = all.filter((b) => !isAhead(b));
            if (!all.length) return <Empty icon={Luggage} title="No trips yet" text="Booked tours show up here, also without a connection." action="Explore tours" onAction={() => router.navigate('/explore')} />;
            return (
              <View style={{ gap: space.m }}>
                {ahead.length > 0 && <SectionTitle title="Coming up" />}
                {ahead.map((b) => <TripCard key={b.id} booking={b} />)}
                {rest.length > 0 && <SectionTitle title="Earlier and cancelled" />}
                {rest.map((b) => <TripCard key={b.id} booking={b} />)}
              </View>
            );
          }}
        </QueryView>
      ) : !guest.data?.length && <SignInFirst icon={Luggage} title="See your booked tours" text="Sign in to follow each day of your trip and keep it here when you have no signal." />}
      <View>
        {!!guest.data?.length && <SectionTitle title="Booked without an account" />}
        {guest.data?.map((t) => (
          <ListRow
            key={t.reference}
            icon={Luggage}
            title={t.tourTitle}
            text={`${day(t.departureDate)}, ${t.reference}`}
            onPress={() => router.push({ pathname: '/guest-booking', params: { reference: t.reference, email: t.email } })}
          />
        ))}
        <ListRow icon={Search} title="Find a booking" text="With your reference and email" onPress={() => router.push('/find-booking')} />
      </View>
    </Screen>
  );
}
