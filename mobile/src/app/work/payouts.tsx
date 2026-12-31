import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CircleCheck, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Money from '@/api/work/money';
import { NumberField } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { Lines, useAct, workScreen } from '@/components/work';
import { dayOf, PayoutRow } from '@/features/money/PayoutRow';
import { tell } from '@/lib/dialog';
import { money, plural } from '@/lib/format';

const KEY = ['me', 'work', 'money'];

/** The account to send the money to, for a list of facts. */
const bankRows = (bank?: Money.BankDetails | null): [string, string | undefined][] => (bank?.accountNumber
  ? [['Account', bank.accountNumber], ['Account name', bank.accountHolderName], ['Bank', [bank.bankName, bank.branchCode && `branch ${bank.branchCode}`].filter(Boolean).join(', ')]]
  : [['Account', 'Not filled in yet']]);

/** The default rate, or one operator's own (empty: the default). */
function RateSheet({ seller, rate, usual, onClose }: { seller?: Money.SellerBalance; rate: number | null; usual: number; onClose: () => void }) {
  const client = useQueryClient();
  const [value, setValue] = useState(rate);
  const save = useMutation({
    mutationFn: () => (seller ? Money.setSellerCommission(seller.sellerId, value) : Money.setCommission(value!)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: KEY });
      onClose();
    },
  });
  const wrong = value != null && value > 100;
  return (
    <Sheet open onClose={onClose} title={seller ? `Commission for ${seller.name}` : 'Default commission'} footer={<Button title="Save" busy={save.isPending} disabled={wrong || (!seller && value == null)} onPress={() => save.mutate()} />}>
      <NumberField label="Rate" prefix="%" value={value} onChange={setValue} error={wrong ? 'At most 100' : null} hint={seller ? `Leave empty for the default (${usual}%).` : undefined} />
      <Text kind="small" color="muted">Only new bookings use the new rate. Existing bookings keep theirs.</Text>
      {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
    </Sheet>
  );
}

function PaySheet({ payout, onClose }: { payout: Money.Payout; onClose: () => void }) {
  const client = useQueryClient();
  const [reference, setReference] = useState('');
  const pay = useMutation({
    mutationFn: () => Money.markPayoutPaid(payout.id, reference.trim()),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: KEY });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title="Mark as paid" footer={<Button title="Mark as paid" busy={pay.isPending} disabled={!reference.trim()} onPress={() => pay.mutate()} />}>
      <Text color="muted">{money(payout.amount)} to {payout.sellerName}. Do this after you made the transfer. The operator gets the reference by email.</Text>
      <Lines rows={bankRows(payout.bankDetails)} />
      <Field label="Transfer reference" value={reference} onChangeText={setReference} placeholder="Bank transaction number" autoCapitalize="characters" />
      {pay.isError && <Notice tone="bad">{pay.error.message}</Notice>}
    </Sheet>
  );
}

function Payouts() {
  const act = useAct(KEY);
  const balances = useQuery({ queryKey: [...KEY, 'balances'], queryFn: Money.getBalances });
  const payouts = useQuery({ queryKey: [...KEY, 'all'], queryFn: Money.getAllPayouts });
  const commission = useQuery({ queryKey: [...KEY, 'commission'], queryFn: Money.getCommission });
  const [rate, setRate] = useState<{ seller?: Money.SellerBalance } | null>(null);
  const [paying, setPaying] = useState<Money.Payout | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const usual = commission.data ?? 0;

  const create = async (b: Money.SellerBalance) => {
    setCreating(b.sellerId);
    let made: Money.Payout | undefined;
    await act(async () => {
      made = await Money.createPayout(b.sellerId);
    });
    setCreating(null);
    if (made) tell('Payout created', `Transfer ${money(made.amount)} to ${b.name}, then mark it as paid.`);
  };

  return (
    <Screen onRefresh={() => Promise.all([balances.refetch(), payouts.refetch(), commission.refetch()])}>
      <QueryView query={commission}>
        {(value) => (
          <Card>
            <Text kind="small" color="muted">TourBnT keeps</Text>
            <Text kind="title">{value}% of every booking</Text>
            <Text kind="small" color="muted">An operator can have an own rate.</Text>
            <Button kind="soft" title="Change the default rate" onPress={() => setRate({})} />
          </Card>
        )}
      </QueryView>
      <SectionTitle title="Ready to pay out" />
      <QueryView query={balances}>
        {(list) => list.length === 0
          ? <Empty icon={Banknote} title="Nothing to pay out now" text="A booking shows up here once it is confirmed, paid in full and its trip is over." />
          : list.map((b) => (
            <Card key={b.sellerId}>
              <Text kind="strong">{b.name}</Text>
              <Lines rows={[
                ['Email', b.email],
                ['Bookings', b.bookings],
                ['Commission', b.commissionRate != null ? `${b.commissionRate}% (own rate)` : `${usual}% (default)`],
                ['Due since', b.dueSince ? dayOf(b.dueSince) : undefined],
                ...bankRows(b.bankDetails),
                ['Owed', <Text key="o" kind="strong">{money(b.amount)}</Text>],
              ]} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                <Button grow title="Create payout" busy={creating === b.sellerId} disabled={!!creating} onPress={() => void create(b)} />
                <Button grow kind="soft" title="Change rate" onPress={() => setRate({ seller: b })} />
              </View>
            </Card>
          ))}
      </QueryView>
      <View>
        <SectionTitle title="Payouts" />
        <QueryView query={payouts}>
          {(list) => list.length === 0 ? <Text color="muted">No payouts yet.</Text> : list.map((p) => (
            <PayoutRow
              key={p.id}
              name
              payout={p}
              actions={p.status === 'paid' ? undefined : [
                { title: 'Mark as paid', icon: CircleCheck, onPress: () => setPaying(p) },
                {
                  title: 'Delete payout', icon: Trash2, danger: true,
                  onPress: () => void act(() => Money.deletePayout(p.id), { title: 'Delete this payout?', text: `Its ${plural(p.bookingCount, 'booking')} can be paid out again.`, action: 'Delete' }),
                },
              ]}
            />
          ))}
        </QueryView>
      </View>
      {rate && <RateSheet seller={rate.seller} rate={rate.seller ? rate.seller.commissionRate : usual} usual={usual} onClose={() => setRate(null)} />}
      {paying && <PaySheet payout={paying} onClose={() => setPaying(null)} />}
    </Screen>
  );
}

export default workScreen('/work/payouts', 'Payouts', Payouts);
