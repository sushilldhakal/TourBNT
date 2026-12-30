import { format } from 'date-fns';
import type { ManagedBooking } from '@/lib/api/adminLists';

type Money = Pick<ManagedBooking, 'status' | 'paymentStatus' | 'sellerEarning' | 'payoutDue' | 'payoutStatus'>;

export const NOTHING = 'Nothing to pay out';

/** Where the seller's share of a booking stands. The server's `PAYABLE` in payouts.rs decides what is really paid out. */
export function payoutState(b: Money, now = new Date()): string {
    if (b.payoutStatus === 'paid') return 'Paid out';
    if (b.payoutStatus === 'pending') return 'Being paid';
    if (!b.sellerEarning || b.status === 'cancelled' || b.paymentStatus === 'refunded') return NOTHING;
    if (b.paymentStatus !== 'paid') return 'After the traveller pays';
    if (b.status === 'pending') return 'After it is confirmed';
    if (!b.payoutDue) return '—';
    const due = new Date(b.payoutDue);
    return due < now ? 'Due now' : `Due ${format(due, 'd MMM yyyy')}`;
}
