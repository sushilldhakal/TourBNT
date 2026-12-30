import { useQuery } from '@tanstack/react-query';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { Mail, Phone } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api/work/operations';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Notice, Screen, SectionTitle, styles } from '@/components/ui';
import { ActionSheet, Lines, StatusPill, workScreen } from '@/components/work';
import { openInvoice, PaymentPill, useBookingActions } from '@/features/operations/bookings';
import { call, email } from '@/features/operations/contact';
import { PAYMENT_TERMS } from '@/features/operations/invoice';
import { dayOf } from '@/features/operations/logic';
import { day, money, people, plural, words } from '@/lib/format';
import { space } from '@/theme';

function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['me', 'work', 'bookings', 'one', id], queryFn: () => Api.getManagedBooking(id) });
  const { setStatus, payments, asking, busy } = useBookingActions();
  const [paying, setPaying] = useState(false);
  return (
    <QueryView query={query}>
      {(b) => {
        const { currency } = b.pricing;
        const live = b.status !== 'cancelled';
        const travellers = (b.travelers ?? []).filter((t) => t.fullName);
        return (
          <Screen onRefresh={query.refetch}>
            <Stack.Screen options={{ title: b.bookingReference }} />
            <View style={{ gap: space.s }}>
              <Text kind="title">{b.tourTitle}</Text>
              <View style={[styles.row, { flexWrap: 'wrap' }]}><StatusPill status={b.status} /><PaymentPill status={b.paymentStatus} /></View>
            </View>
            {!live && !!b.cancellationReason && <Notice>Reason: {b.cancellationReason}</Notice>}
            {live && (
              <View style={{ gap: space.s }}>
                {b.status !== 'confirmed' && <Button title="Confirm booking" busy={busy} onPress={() => void setStatus(b, 'confirmed')} />}
                {b.status !== 'completed' && <Button kind="soft" title="Mark as completed" busy={busy} onPress={() => void setStatus(b, 'completed')} />}
              </View>
            )}

            <Card>
              <SectionTitle title="Traveller" />
              <Lines rows={[
                ['Name', b.contactName],
                ['Booked as', b.isGuestBooking ? 'Guest, without an account' : null],
                ['Email', b.contactEmail],
                ['Phone', b.contactPhone],
              ]} />
              <View style={styles.row}>
                {!!b.contactPhone && <Button grow kind="soft" icon={Phone} title="Call" onPress={() => call(b.contactPhone)} />}
                <Button grow kind="soft" icon={Mail} title="Email" onPress={() => email(b.contactEmail, `${b.tourTitle}: ${b.bookingReference}`)} />
              </View>
            </Card>

            <Card>
              <SectionTitle title="Trip" />
              <Lines rows={[
                ['Leaves', day(b.departureDate)],
                ['Travellers', [people(b.participants), b.participants.infants ? plural(b.participants.infants, 'infant') : ''].filter(Boolean).join(', ')],
                ...travellers.map((t, i): [string, string] => [`Traveller ${i + 1}`, [t.fullName, t.nationality].filter(Boolean).join(', ')]),
                ['Tour code', b.tourCode],
                ['Booked', dayOf(b.bookingDate)],
              ]} />
              {!!b.specialRequests && <Notice>Request: {b.specialRequests}</Notice>}
              {!!b.notes && <Notice>Note: {b.notes}</Notice>}
            </Card>

            <Card>
              <SectionTitle title="Payment" />
              <Lines rows={[
                ['Total', money(b.pricing.totalPrice, currency)],
                ['Paid', money(b.paidAmount, currency)],
                ['Terms', PAYMENT_TERMS[b.paymentType] ?? words(b.paymentType)],
                ['Promo code', b.promoCode],
                ['Paid by', b.paymentMethod ? words(b.paymentMethod) : null],
                ['Transaction', b.transactionId],
                [`Commission${b.commissionRate != null ? ` (${b.commissionRate}%)` : ''}`, b.commissionAmount != null ? money(b.commissionAmount, currency) : null],
                ['Operator receives', b.sellerEarning != null ? money(b.sellerEarning, currency) : null],
              ]} />
              {payments(b).length > 0 && <Button kind="soft" title="Change payment status" busy={busy} onPress={() => setPaying(true)} />}
            </Card>

            <View>
              <ListRow title="Invoice" onPress={() => openInvoice(b.id)} />
              <ListRow title="Suppliers and day plan" text="This departure on the timeline" onPress={() => router.push(`/work/operations/timeline?date=${b.departureDate.slice(0, 10)}&q=${encodeURIComponent(b.tourCode || b.tourTitle)}` as Href)} />
              <ListRow title="Open the tour" onPress={() => router.push(`/work/tours/edit/${b.tourId}` as Href)} />
            </View>
            {live && <Button kind="danger" title="Cancel booking" busy={busy} onPress={() => void setStatus(b, 'cancelled')} />}
            <ActionSheet open={paying} onClose={() => setPaying(false)} title="Payment" actions={payments(b)} />
            {asking}
          </Screen>
        );
      }}
    </QueryView>
  );
}

export default workScreen('/work/tours/bookings', 'Booking', BookingScreen);
