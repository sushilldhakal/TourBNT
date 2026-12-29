import { router } from 'expo-router';
import { View } from 'react-native';
import type { Booking, PaymentStatus } from '@/api/types';
import { day, money, people } from '@/lib/format';
import { space } from '@/theme';
import { BookingStatus } from './BookingStatus';
import { Facts } from './Facts';
import { Text } from './Text';
import { Button, Card, Notice } from './ui';

const PAYMENT: Record<PaymentStatus, string> = { unpaid: 'Not paid yet', partial: 'Partly paid', paid: 'Paid', refunded: 'Refunded' };
const HOW: Record<Booking['paymentType'], string> = { full_payment: 'In full', deposit_percentage: 'Deposit first', pay_on_arrival: 'On arrival' };

export function BookingSummary({ booking }: { booking: Booking }) {
  const { currency } = booking.pricing;
  return (
    <View style={{ gap: space.l }}>
      <View style={{ gap: space.s }}>
        <Text kind="title">{booking.tourTitle}</Text>
        <BookingStatus status={booking.status} />
      </View>
      {booking.status === 'pending' && <Notice>The operator checks your request and contacts you to confirm and arrange payment.</Notice>}
      {booking.status === 'cancelled' && !!booking.cancellationReason && <Notice>Reason: {booking.cancellationReason}</Notice>}
      <Card>
        <Facts
          rows={[
            ['Reference', booking.bookingReference],
            ['Leaves', day(booking.departureDate)],
            ['Travellers', people(booking.participants)],
            ['Name', booking.contactName],
            ['Email', booking.contactEmail],
            ['Phone', booking.contactPhone],
            ['Your note', booking.specialRequests],
          ]}
        />
      </Card>
      <Card>
        <Facts
          rows={[
            ['How you pay', HOW[booking.paymentType]],
            ['Payment', PAYMENT[booking.paymentStatus]],
            ['Paid so far', booking.paidAmount ? money(booking.paidAmount, currency) : null],
            [`Code ${booking.pricing.promo?.code}`, booking.pricing.promo ? money(-booking.pricing.promo.amount, currency) : null],
          ]}
          total={['Total', money(booking.pricing.totalPrice, currency)]}
        />
      </Card>
      <Button kind="soft" title="See the tour" onPress={() => router.push(`/tour/${booking.tourId}`)} />
      <Button kind="soft" title="Ask the operator" onPress={() => router.push({ pathname: '/contact', params: { tourId: booking.tourId, tourTitle: booking.tourTitle, reference: booking.bookingReference } })} />
    </View>
  );
}
