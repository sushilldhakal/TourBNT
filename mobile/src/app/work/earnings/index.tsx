import { useQuery } from '@tanstack/react-query';
import { Banknote } from 'lucide-react-native';
import { View } from 'react-native';
import { getEarnings, getMyPayouts } from '@/api/work/money';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Empty, Screen, SectionTitle } from '@/components/ui';
import { Stats, workScreen } from '@/components/work';
import { PayoutRow } from '@/features/money/PayoutRow';
import { money, plural } from '@/lib/format';

function Earnings() {
  const summary = useQuery({ queryKey: ['me', 'work', 'money', 'summary'], queryFn: getEarnings });
  const payouts = useQuery({ queryKey: ['me', 'work', 'money', 'mine'], queryFn: getMyPayouts });
  return (
    <Screen onRefresh={() => Promise.all([summary.refetch(), payouts.refetch()])}>
      <QueryView query={summary}>
        {(s) => (
          <>
            <Text color="muted">You earn each paid booking minus TourBNT&apos;s {s.commissionRate}% commission. A booking can be paid out the day after its trip.</Text>
            <Stats items={[
              { label: 'Ready for payout', value: money(s.payable.amount), hint: `${plural(s.payable.bookings, 'finished trip')}, paid in full`, tone: s.payable.amount ? 'good' : 'calm' },
              { label: 'Coming up', value: money(s.upcoming.amount), hint: `${plural(s.upcoming.bookings, 'paid booking')}, trip not over` },
              { label: 'Being paid', value: money(s.inPendingPayouts), hint: 'In a payout to transfer' },
              { label: 'Paid out', value: money(s.paidOut), hint: 'Transferred to you so far' },
            ]} />
          </>
        )}
      </QueryView>
      <View>
        <SectionTitle title="Payouts" />
        <QueryView query={payouts}>
          {(list) => list.length
            ? list.map((p) => <PayoutRow key={p.id} payout={p} />)
            : <Empty icon={Banknote} title="No payouts yet" text="When a trip is over and paid for, TourBNT transfers what you earned to your bank account. It shows up here with a statement." />}
        </QueryView>
      </View>
    </Screen>
  );
}

export default workScreen('/work/earnings', 'Earnings', Earnings);
