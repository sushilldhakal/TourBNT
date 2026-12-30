import Link from 'next/link';
import { ArrowRight, Calendar } from 'lucide-react';
import type { AccountBooking } from '@/lib/api/account';
import { StatusPill } from '@/components/common/StatusPill';
import { formatCalendarDay } from '@/lib/calendarDay';
import { formatMoney } from '@/lib/utils';

/** One of the traveller's bookings. The whole card opens it. */
export function BookingCard({ booking }: { booking: AccountBooking }) {
    const total = booking.pricing?.totalPrice;
    return (
        <article className="group relative flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-xl border bg-card p-5 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-lg">
            <div className="min-w-0 space-y-2">
                <h2 className="text-lg font-semibold leading-snug">
                    <Link href={`/booking/${booking.id}`} className="outline-none after:absolute after:inset-0 group-hover:text-primary">{booking.tourTitle}</Link>
                </h2>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                    <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4 text-primary" aria-hidden="true" />Departs {formatCalendarDay(booking.departureDate, 'd MMM yyyy') || '—'}</span>
                    <span>Ref {booking.bookingReference}</span>
                </p>
                <p className="flex flex-wrap gap-2">
                    <StatusPill status={booking.status} />
                    <StatusPill status={booking.paymentStatus} label={booking.paymentStatus === 'partial' ? 'part paid' : undefined} />
                </p>
            </div>
            <div className="flex items-center gap-5 max-sm:w-full max-sm:justify-between max-sm:border-t max-sm:pt-4">
                {total != null && <strong className="text-xl text-primary">{formatMoney(Number(total), booking.pricing?.currency)}</strong>}
                <span aria-hidden="true" className="inline-flex items-center gap-1.5 font-semibold text-primary">View <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" /></span>
            </div>
        </article>
    );
}
