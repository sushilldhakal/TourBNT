'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Calendar, CalendarX, Compass, ReceiptText, User } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getBookingById, cancelBooking, type BookingDetail } from '@/lib/api/bookings';
import { apiErrorMessage } from '@/lib/api/apiClient';
import { toast } from '@/components/ui/use-toast';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { StatusPill } from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { formatCalendarDay } from '@/lib/calendarDay';
import { formatMoney } from '@/lib/utils';

export default function SingleBookingPage() {
    const params = useParams();
    const bookingId = typeof params.bookingId === 'string' ? params.bookingId : '';
    const [booking, setBooking] = useState<BookingDetail | null>(null);
    const [loading, setLoading] = useState(!!bookingId);
    const [error, setError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);

    useEffect(() => {
        if (!bookingId) return;
        let cancelled = false;
        getBookingById(bookingId)
            .then((data) => {
                if (!cancelled) setBooking(data);
            })
            .catch(() => {
                if (!cancelled) setError('Booking not found or you don’t have access.');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, [bookingId]);

    const handleCancel = async () => {
        if (!bookingId || !confirm('Are you sure you want to cancel this booking?')) return;
        setCancelling(true);
        try {
            await cancelBooking(bookingId);
            setBooking((prev) => (prev ? { ...prev, status: 'cancelled' } : null));
        } catch (err) {
            // A toast, not setError: that would replace the whole booking with the error.
            toast({ title: 'Booking not cancelled', description: apiErrorMessage(err, 'Failed to cancel booking.'), variant: 'destructive' });
        } finally {
            setCancelling(false);
        }
    };

    if (loading) return <PageBody><LoadingState>Loading your booking…</LoadingState></PageBody>;
    if (error || !booking) {
        return (
            <PageBody>
                <EmptyState icon={CalendarX} title={error ?? 'Booking not found'}>
                    <Button asChild><Link href="/booking">Back to My Bookings</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

    const title = booking.tourTitle || booking.tour?.title || 'Tour';
    const total = booking.pricing?.totalPrice;
    const guests = booking.participants
        ? (Number(booking.participants.adults ?? 0) + Number(booking.participants.children ?? 0))
        : null;
    const canCancel = booking.status === 'pending' || booking.status === 'confirmed';

    const reference = booking.bookingReference ?? booking.id;
    const departure = formatCalendarDay(booking.departureDate, 'd MMM yyyy') || '—';

    return (
        <>
            <PageBanner
                title={title}
                image={booking.tour?.coverImage}
                align="start"
                crumbs={[{ label: 'My Bookings', href: '/booking' }, { label: reference }]}
            >
                <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-white/95">
                    <span className="flex items-center gap-1.5"><Calendar className="h-5 w-5" aria-hidden="true" />Departs {departure}</span>
                    <span>Booking {reference}</span>
                </p>
            </PageBanner>
            <PageBody>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
                    <div className="space-y-6 lg:col-span-2">
                        <section className="rounded-xl border bg-card p-5 sm:p-6">
                            <SectionHeading icon={Compass} className="mb-4">Tour Information</SectionHeading>
                            <dl className="divide-y">
                                <Row label="Tour"><Link href={`/tours/${booking.tourId}`} className="text-primary underline-offset-4 hover:underline">{title}</Link></Row>
                                {booking.tourCode && <Row label="Tour code">{booking.tourCode}</Row>}
                                {booking.tour?.location && typeof booking.tour.location === 'string' && <Row label="Location">{booking.tour.location}</Row>}
                                <Row label="Departure">{departure}</Row>
                            </dl>
                        </section>
                        <section className="rounded-xl border bg-card p-5 sm:p-6">
                            <SectionHeading icon={User} className="mb-4">Traveler Information</SectionHeading>
                            <dl className="divide-y">
                                {booking.contactName && <Row label="Name">{booking.contactName}</Row>}
                                {booking.contactEmail && <Row label="Email">{booking.contactEmail}</Row>}
                                {booking.contactPhone && <Row label="Phone">{booking.contactPhone}</Row>}
                                {booking.specialRequests && <Row label="Special requests">{booking.specialRequests}</Row>}
                            </dl>
                        </section>
                    </div>

                    <aside>
                        <div className="rounded-xl border bg-secondary/60 p-5 sm:p-6 lg:sticky lg:top-24">
                            <h2 className="mb-3 text-xl font-bold">Booking Summary</h2>
                            <dl className="mb-5 divide-y">
                                <Row label="Status">{booking.status ? <StatusPill status={booking.status} /> : '—'}</Row>
                                <Row label="Guests">{guests ?? '—'}</Row>
                                <Row label="Total"><span className="text-xl text-primary">{total != null ? formatMoney(Number(total), booking.pricing?.currency) : '—'}</span></Row>
                            </dl>
                            <div className="space-y-3">
                                <Button asChild className="h-11 w-full"><Link href={`/booking/${bookingId}/invoice`}><ReceiptText className="mr-2 h-4 w-4" aria-hidden="true" />View invoice</Link></Button>
                                {canCancel && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={cancelling}
                                        onClick={handleCancel}
                                        className="h-11 w-full border-red-700/40 text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400"
                                    >
                                        {cancelling ? 'Cancelling…' : 'Cancel Booking'}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </aside>
                </div>
            </PageBody>
        </>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-6 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right font-semibold">{children}</dd>
        </div>
    );
}
