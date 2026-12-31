import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Banknote, CalendarX, CircleCheck, FileText, Flag } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Api from '@/api/work/operations';
import type { BookingStatus, PaymentStatus } from '@/api/types';
import { NumberField } from '@/components/form';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Pill, styles } from '@/components/ui';
import { type Action, More, StatusPill } from '@/components/work';
import { confirm, tell } from '@/lib/dialog';
import { day, money, plural } from '@/lib/format';
import { useSession } from '@/store/session';
import { space } from '@/theme';
import { dayOf } from './logic';

export const PAYMENT_LABEL: Record<PaymentStatus, string> = { unpaid: 'Unpaid', partial: 'Part paid', paid: 'Paid', refunded: 'Refunded' };
const PAYMENT_TONE = { unpaid: 'warn', partial: 'warn', paid: 'good', refunded: 'calm' } as const;
export const PaymentPill = ({ status }: { status: PaymentStatus }) => <Pill tone={PAYMENT_TONE[status]} label={PAYMENT_LABEL[status]} />;

type Booking = Api.ManagedBooking;
export const travellerCount = ({ participants: p }: Booking) => p.adults + p.children + (p.infants ?? 0);

/** Asks how much of the price has come in. The traveller's receipt and the invoice show it. */
function PartPaid({ booking: { pricing, paidAmount, contactName }, onSave, onClose }: { booking: Booking; onSave: (amount: number) => void; onClose: () => void }) {
  const price = pricing.totalPrice ?? 0;
  const [amount, setAmount] = useState<number | null>(paidAmount > 0 && paidAmount < price ? paidAmount : null);
  const wrong = amount != null && (amount <= 0 || amount >= price);
  return (
    <Sheet open onClose={onClose} title="Part paid" footer={<Button title="Save" disabled={amount == null || wrong} onPress={() => onSave(amount!)} />}>
      <Text color="muted">How much has {contactName} paid in total? The price is {money(price, pricing.currency)}.</Text>
      <NumberField label="Paid so far" prefix={pricing.currency || 'USD'} value={amount} onChange={setAmount} error={wrong ? 'More than 0 and less than the price' : null} />
    </Sheet>
  );
}

/** What an operator can do with a booking, for the list's menu and the booking's own screen. */
export function useBookingActions() {
  const client = useQueryClient();
  // TourBnT collects the money, so only an admin records payments.
  const admin = useSession().user?.roles === 'admin';
  const [part, setPart] = useState<Booking | null>(null);
  const change = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    onError: (error) => tell("That didn't work", error.message),
    // The timeline counts its guests, the dashboard and earnings their money from bookings.
    onSettled: () => Promise.all(['bookings', 'summary', 'operations', 'money'].map((area) => client.invalidateQueries({ queryKey: ['me', 'work', area] }))),
  });

  const setStatus = async (b: Booking, status: BookingStatus) => {
    if (status === 'cancelled' && !(await confirm(`Cancel booking ${b.bookingReference}?`, "The traveller is told. A cancelled booking can't be reopened.", 'Cancel booking'))) return;
    change.mutate(() => Api.setBookingStatus(b.id, status));
  };
  const setPayment = (b: Booking, status: PaymentStatus) =>
    change.mutate(() => Api.setPaymentStatus(b.id, status, status === 'paid' ? b.pricing.totalPrice : status === 'unpaid' ? 0 : undefined));
  const asking = part && (
    <PartPaid
      booking={part}
      onClose={() => setPart(null)}
      onSave={(amount) => {
        setPart(null);
        change.mutate(() => Api.setPaymentStatus(part.id, 'partial', amount));
      }}
    />
  );

  const payments = (b: Booking): Action[] =>
    (admin ? ['paid', 'partial', 'unpaid', 'refunded'] as const : []).filter((p) => p !== b.paymentStatus || p === 'partial')
      .map((p) => ({ title: p === b.paymentStatus ? 'Change the paid amount' : `Mark as ${PAYMENT_LABEL[p].toLowerCase()}`, icon: Banknote, onPress: () => (p === 'partial' ? setPart(b) : setPayment(b, p)) }));
  const all = (b: Booking): Action[] => [
    // The API refuses to reopen a cancelled booking.
    ...(b.status === 'cancelled' ? [] : [
      { title: 'Confirm booking', icon: CircleCheck, onPress: () => void setStatus(b, 'confirmed'), for: 'confirmed' },
      { title: 'Mark as completed', icon: Flag, onPress: () => void setStatus(b, 'completed'), for: 'completed' },
    ].filter((a) => a.for !== b.status)),
    ...payments(b),
    { title: 'View invoice', icon: FileText, onPress: () => openInvoice(b.id) },
    ...(b.status === 'cancelled' ? [] : [{ title: 'Cancel booking', icon: CalendarX, danger: true, onPress: () => void setStatus(b, 'cancelled') }]),
  ];
  return { setStatus, payments, all, asking, busy: change.isPending };
}

export const openInvoice = (id: string) => router.push(`/work/tours/bookings/${id}/invoice`);

export function BookingCard({ booking: b, actions }: { booking: Booking; actions: Action[] }) {
  const { currency } = b.pricing;
  return (
    <Card style={{ paddingRight: space.xs, paddingVertical: space.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <Pressable accessibilityRole="button" onPress={() => router.push(`/work/tours/bookings/${b.id}`)} style={({ pressed }) => ({ flex: 1, gap: space.s, opacity: pressed ? 0.6 : 1 })}>
          <View>
            <Text kind="strong" numberOfLines={2}>{b.tourTitle}</Text>
            <Text kind="small" color="muted">{b.bookingReference}, booked {dayOf(b.bookingDate)}</Text>
          </View>
          <View>
            <Text kind="label">{b.contactName}{b.isGuestBooking ? ' (guest)' : ''}</Text>
            <Text kind="small" color="muted" numberOfLines={1}>{b.contactEmail}</Text>
          </View>
          <Text kind="small">Leaves {day(b.departureDate)}, {plural(travellerCount(b), 'traveller')}</Text>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <StatusPill status={b.status} />
            <PaymentPill status={b.paymentStatus} />
            <Text kind="small" color="muted"><Text kind="label">{money(b.pricing.totalPrice, currency)}</Text>, {money(b.paidAmount, currency)} paid</Text>
          </View>
        </Pressable>
        <More title={`Booking ${b.bookingReference}`} actions={actions} />
      </View>
    </Card>
  );
}
