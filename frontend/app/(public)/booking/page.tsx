'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, LogIn } from 'lucide-react';
import { getAccountBookings } from '@/lib/api/account';
import { BookingCard } from '@/components/booking/BookingCard';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';

export default function BookingsPage() {
    const { data: bookings = [], isPending, isError } = useQuery({ queryKey: ['account', 'bookings'], queryFn: getAccountBookings, retry: false });

    return (
        <>
            <PageBanner title="My Bookings" subtitle="View and manage your tour bookings" crumbs={[{ label: 'My Bookings' }]} />
            <PageBody>
                {isPending ? <LoadingState>Loading your bookings…</LoadingState> : isError ? (
                    <EmptyState icon={LogIn} title="Sign in to view your bookings">
                        <Button asChild><Link href="/auth/login?redirect=/booking">Sign in</Link></Button>
                        <Button asChild variant="outline"><Link href="/tours">Browse Tours</Link></Button>
                    </EmptyState>
                ) : bookings.length === 0 ? (
                    <EmptyState icon={CalendarCheck} title="You don't have any bookings yet" text="When you book a tour, it will show up here.">
                        <Button asChild><Link href="/tours">Browse Tours</Link></Button>
                    </EmptyState>
                ) : (
                    <div className="space-y-4">{bookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div>
                )}
            </PageBody>
        </>
    );
}
