import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { getFullInvoice } from '@/api/work/operations';
import { Facts } from '@/components/Facts';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Card, Pill, Screen, SectionTitle } from '@/components/ui';
import { Lines, workScreen } from '@/components/work';
import { invoiceState, PAYMENT_TERMS } from '@/features/operations/invoice';
import { dayOf } from '@/features/operations/logic';
import { day, money, words } from '@/lib/format';
import { space } from '@/theme';

function InvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['me', 'work', 'bookings', 'one', id, 'invoice'], queryFn: () => getFullInvoice(id) });
  return (
    <QueryView query={query}>
      {(i) => {
        const cash = (amount: number) => money(amount, i.currency);
        const [state, tone] = invoiceState(i);
        const due = i.status !== 'cancelled' && i.balanceDue > 0;
        return (
          <Screen onRefresh={query.refetch}>
            <View style={{ gap: space.s }}>
              <Text kind="title" selectable>{i.invoiceNumber}</Text>
              <Pill tone={tone} label={state} />
            </View>
            <Card>
              <Lines rows={[
                ['Issued', dayOf(i.issuedAt)],
                ['Booking', i.bookingReference],
                ['Tour', [i.tour.title, i.tour.code].filter(Boolean).join(', ')],
                ['Departure', day(i.departureDate)],
                ['Payment terms', PAYMENT_TERMS[i.paymentType] ?? words(i.paymentType)],
              ]} />
            </Card>
            <Card>
              <SectionTitle title="Billed to" />
              <Lines rows={[['Name', i.billTo.name], ['Email', i.billTo.email], ['Phone', i.billTo.phone], ['Country', i.billTo.country]]} />
            </Card>
            {i.seller && (
              <Card>
                <SectionTitle title="Tour operator" />
                <Lines rows={[
                  ['Name', i.seller.name], ['Address', i.seller.address], ['Email', i.seller.email], ['Phone', i.seller.phone],
                  ['Registration number', i.seller.registrationNumber], ['Tax ID', i.seller.taxId],
                ]} />
              </Card>
            )}
            <Card style={{ gap: space.m }}>
              {i.lines.map((l, n) => (
                <View key={n} style={{ flexDirection: 'row', gap: space.l }}>
                  <View style={{ flex: 1 }}>
                    <Text>{l.description}</Text>
                    <Text kind="small" color="muted">{l.quantity} × {cash(l.unitPrice)}</Text>
                  </View>
                  <Text>{cash(l.amount)}</Text>
                </View>
              ))}
              <Facts
                rows={[
                  [`Code ${i.promo?.code}`, i.promo ? cash(-i.promo.amount) : null],
                  ['Total', cash(i.total)],
                  ['Paid', cash(i.amountPaid)],
                ]}
                total={['Balance due', cash(i.balanceDue)]}
              />
              <Lines rows={[['Paid on', dayOf(i.paidAt)], ['Paid by', i.paymentMethod ? words(i.paymentMethod) : null], ['Transaction', i.transactionId]]} />
            </Card>
            <View style={{ gap: space.s }}>
              {i.status === 'cancelled' && <Text kind="small" color="muted">This booking was cancelled{i.cancelledAt ? ` on ${dayOf(i.cancelledAt)}` : ''}. Any refund follows the cancellation and refund policy.</Text>}
              {due && i.paymentType === 'deposit_percentage' && <Text kind="small" color="muted">A deposit of {i.depositPercentage != null ? `${i.depositPercentage}% (${cash(i.amountDueNow)})` : cash(i.amountDueNow)} is due when booking. The other {cash(i.amountDueLater)} is due before departure.</Text>}
              {due && i.paymentType === 'pay_on_arrival' && <Text kind="small" color="muted">The balance is paid to the tour operator on arrival.</Text>}
              <Text kind="small" color="muted">Amounts are in {i.currency}. Booked through TourBNT; the tour is provided by the tour operator named above.</Text>
            </View>
          </Screen>
        );
      }}
    </QueryView>
  );
}

export default workScreen('/work/tours/bookings', 'Invoice', InvoiceScreen);
