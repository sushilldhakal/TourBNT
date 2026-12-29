import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { CalendarCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api/work/operations';
import { Filters, SearchField, Select, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Empty } from '@/components/ui';
import { Stats, workScreen } from '@/components/work';
import { BookingCard, PAYMENT_LABEL, useBookingActions } from '@/features/operations/bookings';
import { count, money } from '@/lib/format';
import { space } from '@/theme';

const STATUSES = [['all', 'All'], ['pending', 'Pending'], ['confirmed', 'Confirmed'], ['completed', 'Completed'], ['cancelled', 'Cancelled']] as const;
const PAYMENTS = [{ value: 'all', label: 'All payments' }, ...Object.entries(PAYMENT_LABEL).map(([value, label]) => ({ value, label }))];

function Bookings() {
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState<string>(STATUSES.find(([key]) => key === params.status)?.[0] ?? 'all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  const actions = useBookingActions();
  const stats = useQuery({ queryKey: ['me', 'work', 'bookings', 'stats'], queryFn: Api.getBookingStats });
  const rows = stats.data ?? [];
  const sum = (pick: (r: Api.BookingStat) => number) => rows.reduce((n, r) => n + pick(r), 0);
  const number = (key: string) => (key === 'all' ? sum((r) => r.count) : rows.find((r) => r._id === key)?.count ?? 0);
  const filters = { status, paymentStatus, q };
  return (
    <>
      <PagedList
        queryKey={['me', 'work', 'bookings', 'list', filters]}
        load={(page, signal) => Api.getBookings(page, filters, signal)}
        gap={space.m}
        header={() => (
          <View style={{ gap: space.m }}>
            {!!stats.data && (
              <Stats
                items={[
                  { label: 'Total bookings', value: count(number('all')) },
                  { label: 'To confirm', value: count(number('pending')), tone: number('pending') ? 'warn' : 'calm', onPress: () => setStatus('pending') },
                  { label: 'Booked revenue', value: money(Math.round(sum((r) => (r._id === 'cancelled' ? 0 : r.totalRevenue)))) },
                  { label: 'Collected', value: money(Math.round(sum((r) => r.paidRevenue))) },
                ]}
              />
            )}
            <SearchField value={search} onChange={setSearch} placeholder="Reference, traveller or tour" />
            <Filters options={STATUSES.map(([value, label]) => ({ value: value as string, label: stats.data ? `${label} ${count(number(value))}` : label }))} value={status} onChange={setStatus} />
            <Select label="Payment" options={PAYMENTS} value={paymentStatus} onChange={setPaymentStatus} />
          </View>
        )}
        render={(b) => <BookingCard booking={b} actions={actions.all(b)} />}
        empty={<Empty icon={CalendarCheck} title="No bookings found" text="Try another status, payment or search." />}
      />
      {actions.asking}
    </>
  );
}

export default workScreen('/work/tours/bookings', 'Bookings', Bookings);
