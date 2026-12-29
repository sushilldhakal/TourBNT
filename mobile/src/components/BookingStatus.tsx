import type { Booking } from '@/api/types';
import { Pill, type Tone } from './ui';

const STATUS: Record<Booking['status'], [string, Tone]> = {
  pending: ['Waiting for the operator', 'warn'],
  confirmed: ['Confirmed', 'good'],
  completed: ['Completed', 'calm'],
  cancelled: ['Cancelled', 'bad'],
};

export function BookingStatus({ status }: { status: Booking['status'] }) {
  const [label, tone] = STATUS[status] ?? [status, 'calm'];
  return <Pill label={label} tone={tone} />;
}
