import { type Href, router } from 'expo-router';
import type { Payout } from '@/api/work/money';
import { ListRow } from '@/components/ListRow';
import { type Action, More, StatusPill } from '@/components/work';
import { moment, money, plural } from '@/lib/format';

export const payoutStatus = (p: Payout) => <StatusPill status={p.status} label={p.status === 'paid' ? 'Paid' : 'To transfer'} />;
/** The day of a moment, in the phone's own time zone. */
export const dayOf = (value: string) => moment(value).split(',')[0];

export function PayoutRow({ payout: p, name, actions }: { payout: Payout; name?: boolean; actions?: Action[] }) {
  return (
    <ListRow
      title={`${money(p.amount)}${name && p.sellerName ? ` to ${p.sellerName}` : ''}`}
      text={[`${dayOf(p.paidAt ?? p.createdAt)} · ${plural(p.bookingCount, 'booking')}`, p.reference && `Ref. ${p.reference}`].filter(Boolean).join('\n')}
      end={payoutStatus(p)}
      action={actions?.length ? <More title={`${money(p.amount)}, ${p.sellerName ?? 'payout'}`} actions={actions} /> : undefined}
      onPress={() => router.push(`/work/earnings/${p.id}` as Href)}
    />
  );
}
