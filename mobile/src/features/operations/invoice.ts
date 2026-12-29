import type { FullInvoice } from '@/api/work/operations';
import type { Tone } from '@/components/ui';

export const PAYMENT_TERMS: Record<FullInvoice['paymentType'], string> = {
  full_payment: 'Full payment', deposit_percentage: 'Deposit now, balance later', pay_on_arrival: 'Pay on arrival',
};

export function invoiceState(i: Pick<FullInvoice, 'status' | 'paymentStatus'>): [label: string, tone: Tone] {
  if (i.status === 'cancelled') return [i.paymentStatus === 'refunded' ? 'Cancelled, refunded' : 'Cancelled', 'bad'];
  const states: Record<FullInvoice['paymentStatus'], [string, Tone]> = { paid: ['Paid', 'good'], partial: ['Part paid', 'warn'], refunded: ['Refunded', 'calm'], unpaid: ['Unpaid', 'warn'] };
  return states[i.paymentStatus];
}
