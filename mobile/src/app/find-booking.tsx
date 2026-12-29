import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import * as Api from '@/api';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { isEmail } from '@/lib/format';
import { rememberGuestTrip } from '@/store/guestTrips';

export default function FindBooking() {
  const client = useQueryClient();
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const find = useMutation({
    mutationFn: () => Api.findBooking(reference.trim().toUpperCase(), email.trim()),
    onSuccess: async (booking) => {
      const params = { reference: booking.bookingReference, email: email.trim() };
      client.setQueryData(['guestBooking', params.reference, params.email], booking);
      await rememberGuestTrip({ ...params, tourTitle: booking.tourTitle, departureDate: booking.departureDate });
      void client.invalidateQueries({ queryKey: ['guestTrips'] });
      router.replace({ pathname: '/guest-booking', params });
    },
  });
  return (
    <Screen>
      <Text>The reference is in your confirmation email.</Text>
      <Field label="Booking reference" value={reference} onChangeText={setReference} autoCapitalize="characters" autoCorrect={false} />
      <Field label="Email used for the booking" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      {find.isError && <Notice tone="bad">{find.error.message}</Notice>}
      <Button title="Find booking" busy={find.isPending} disabled={!reference.trim() || !isEmail(email)} onPress={() => find.mutate()} />
    </Screen>
  );
}
