import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import { Platform, Share, View } from 'react-native';
import { getStatement, type PayoutStatement } from '@/api/work/money';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Screen, SectionTitle } from '@/components/ui';
import { Lines, workScreen } from '@/components/work';
import { dayOf, payoutStatus } from '@/features/money/PayoutRow';
import { day, money, plural } from '@/lib/format';

const sum = (p: PayoutStatement, key: 'total' | 'commissionAmount') => p.items.reduce((n, i) => n + i[key], 0);

/** The statement as text, for mail or an accountant. */
const asText = (p: PayoutStatement) => [
  `TourBnT payout statement ${p.id.slice(0, 8).toUpperCase()}`,
  `${p.sellerName ?? ''} (${p.sellerEmail ?? ''})`,
  `Created ${dayOf(p.createdAt)}. ${p.status === 'paid' ? `Paid ${p.paidAt ? dayOf(p.paidAt) : ''}` : 'Waiting for the transfer'}${p.reference ? `, reference ${p.reference}` : ''}`,
  '',
  ...p.items.map((i) => `${i.bookingReference}  ${i.tourTitle}, ${day(i.departureDate)}, ${i.contactName}: ${money(i.total)} - ${money(i.commissionAmount)} commission = ${money(i.sellerEarning)}`),
  '',
  `Total: ${money(sum(p, 'total'))} - ${money(sum(p, 'commissionAmount'))} commission = ${money(p.amount)} (US dollars)`,
].join('\n');

function Statement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['me', 'work', 'money', 'statement', id], queryFn: () => getStatement(id) });
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {(p) => (
          <>
            <View style={{ gap: 4 }}>
              <Text kind="title">{money(p.amount)}</Text>
              {payoutStatus(p)}
            </View>
            <Card>
              <Lines rows={[
                ['Statement', p.id.slice(0, 8).toUpperCase()],
                ['Operator', p.sellerName],
                ['Email', p.sellerEmail],
                ['Created', dayOf(p.createdAt)],
                ['Paid', p.paidAt ? dayOf(p.paidAt) : null],
                ['Transfer reference', p.reference],
                ['Note', p.notes],
              ]} />
            </Card>
            <SectionTitle title={plural(p.items.length, 'booking')} />
            {p.items.map((i) => (
              <Card key={i.id}>
                <Text kind="strong">{i.tourTitle}</Text>
                <Text kind="small" color="muted">{i.bookingReference} · {i.contactName} · {day(i.departureDate)}</Text>
                <Lines rows={[
                  ['Booking total', money(i.total)],
                  [`Commission${i.commissionRate != null ? ` (${i.commissionRate}%)` : ''}`, `-${money(i.commissionAmount)}`],
                  ['Earned', <Text key="e" kind="strong">{money(i.sellerEarning)}</Text>],
                ]} />
              </Card>
            ))}
            <Card>
              <Lines rows={[
                ['All bookings', money(sum(p, 'total'))],
                ['Commission', `-${money(sum(p, 'commissionAmount'))}`],
                ['Payout', <Text key="p" kind="strong">{money(p.amount)}</Text>],
              ]} />
            </Card>
            <Text kind="small" color="muted">Amounts are in US dollars. Commission is TourBnT&apos;s share of each booking, at the rate that applied when it was made.</Text>
            {Platform.OS !== 'web' && <Button kind="soft" icon={Share2} title="Send this statement" onPress={() => void Share.share({ message: asText(p) }).catch(() => {})} />}
          </>
        )}
      </QueryView>
    </Screen>
  );
}

export default workScreen('/work/earnings', 'Payout statement', Statement);
