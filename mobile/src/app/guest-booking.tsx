import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as Api from '@/api';
import { BookingSummary } from '@/components/BookingSummary';
import { QueryView } from '@/components/QueryView';
import { Button, Notice, Screen } from '@/components/ui';
import { forgetGuestTrip, guestTripsQuery } from '@/store/guestTrips';
import { queryClient } from '@/lib/query';

export default function GuestBooking() {
  const { reference, email } = useLocalSearchParams<{ reference: string; email: string }>();
  const query = useQuery({ queryKey: ['guestBooking', reference, email], queryFn: () => Api.findBooking(reference, email) });
  return (
    <>
      <Stack.Screen options={{ title: 'Your booking' }} />
      <QueryView query={query}>
        {(booking) => (
          <Screen onRefresh={() => query.refetch()}>
            {query.isRefetchError && <Notice tone="warn">Showing the copy saved on this phone.</Notice>}
            <BookingSummary booking={booking} />
            <Notice>To change or cancel this booking, send the operator a message.</Notice>
            <Button
              kind="plain"
              title="Remove from this phone"
              onPress={async () => {
                await forgetGuestTrip(reference);
                queryClient.removeQueries({ queryKey: ['guestBooking', reference] });
                await queryClient.invalidateQueries({ queryKey: guestTripsQuery.queryKey });
                router.dismissTo('/trips');
              }}
            />
          </Screen>
        )}
      </QueryView>
    </>
  );
}
