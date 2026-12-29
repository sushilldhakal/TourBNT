import { Route } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api';
import type { TripPartner } from '@/api/types';
import { BookingSummary } from '@/components/BookingSummary';
import { Expandable } from '@/components/Expandable';
import { Facts } from '@/components/Facts';
import { QueryView } from '@/components/QueryView';
import { RichText } from '@/components/RichText';
import { Text } from '@/components/Text';
import { Trail } from '@/components/Trail';
import { Button, Card, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { confirm } from '@/lib/dialog';
import { day, money } from '@/lib/format';
import { space } from '@/theme';

const ROLE: Record<TripPartner['role'], string> = { transport: 'Transport', accommodation: 'Stay', guide: 'Guide', meals: 'Meals', other: 'Also' };
const partnerLine = (p: TripPartner) =>
  [`${ROLE[p.role]}: ${[p.businessPartnerName, p.unitType].filter(Boolean).join(', ') || 'being arranged'}`, p.serviceTime, p.status === 'confirmed' ? 'confirmed' : null].filter(Boolean).join(', ');

function InvoiceView({ id }: { id: string }) {
  const invoice = useQuery({ queryKey: ['me', 'booking', id, 'invoice'], queryFn: () => Api.getInvoice(id) });
  return (
    <QueryView query={invoice}>
      {(i) => (
        <View style={{ gap: space.m }}>
          <Facts rows={[
            ['Number', i.invoiceNumber],
            ['Date', day(i.issuedAt)],
            ['Seller', i.seller?.name],
            ['Seller address', i.seller?.address],
            ['Tax number', i.seller?.taxId],
          ]} />
          <Facts
            wideLabels
            rows={[
              ...i.lines.map((l): [string, string] => [`${l.quantity} × ${l.description}`, money(l.amount, i.currency)]),
              ...(i.promo ? [[`Code ${i.promo.code}`, money(-i.promo.amount, i.currency)] as [string, string]] : []),
              ['Paid', money(i.amountPaid, i.currency)],
            ]}
            total={['Still to pay', money(i.balanceDue, i.currency)]}
          />
        </View>
      )}
    </QueryView>
  );
}

function Cancel({ id }: { id: string }) {
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => Api.cancelBooking(id, reason.trim()),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ['me', 'booking', id] }),
      client.invalidateQueries({ queryKey: ['me', 'bookings'] }),
    ]),
  });
  return (
    <Expandable title="Cancel this booking">
      <View style={{ gap: space.m }}>
        <Text color="muted">You can cancel here until 48 hours before departure. The operator is told right away.</Text>
        <Field label="Why are you cancelling?" value={reason} onChangeText={setReason} multiline maxLength={500} />
        {cancel.isError && <Notice tone="bad">{cancel.error.message}</Notice>}
        <Button
          kind="danger"
          title="Cancel booking"
          disabled={!reason.trim()}
          busy={cancel.isPending}
          onPress={async () => {
            if (await confirm('Cancel this booking?', 'Your places go back to other travellers.', 'Cancel booking')) cancel.mutate();
          }}
        />
      </View>
    </Expandable>
  );
}

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [openedAt] = useState(Date.now);
  const booking = useQuery({ queryKey: ['me', 'booking', id], queryFn: () => Api.getBooking(id) });
  const days = useQuery({ queryKey: ['me', 'booking', id, 'days'], queryFn: () => Api.getTripDays(id) });
  return (
    <QueryView query={booking}>
      {(b) => {
        const canCancel = (b.status === 'pending' || b.status === 'confirmed') 
          && new Date(b.departureDate).getTime() - openedAt > 48 * 3_600_000;
        return (
          <Screen onRefresh={() => Promise.all([booking.refetch(), days.refetch()])}>
            {booking.isRefetchError && <Notice tone="warn">Showing the copy saved on this phone.</Notice>}
            <BookingSummary booking={b} />
            {b.status !== 'cancelled' && !!days.data?.length && (
              <View style={{ gap: space.m }}>
                <SectionTitle icon={Route} title="Day by day" />
                <Trail
                  stops={days.data.map((d) => ({
                    key: d.dayId ?? String(d.dayIndex),
                    when: [`Day ${d.dayIndex + 1}`, day(d.date, false)].filter(Boolean).join(', '),
                    title: d.title || d.destination || 'On the way',
                    body: (
                      <View style={{ gap: space.xs }}>
                        <RichText content={d.description} />
                        {d.partners.map((p, i) => <Text key={i} kind="small" color="muted">{partnerLine(p)}</Text>)}
                      </View>
                    ),
                  }))}
                />
              </View>
            )}
            <Card style={{ paddingVertical: 0 }}>
              <Expandable title="Invoice"><InvoiceView id={id} /></Expandable>
              {canCancel && <Cancel id={id} />}
            </Card>
          </Screen>
        );
      }}
    </QueryView>
  );
}
