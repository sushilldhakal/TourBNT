'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { formatCalendarDay } from '@/lib/calendarDay';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { LoadingState } from '@/components/common/LoadingState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckoutSteps } from '@/components/cart/CheckoutSteps';
import { clearCart, useCartBookings } from '@/lib/cartUtils';
import { useIsClient } from '@/lib/hooks/useIsClient';
import { formatMoney } from '@/lib/utils';

const CRUMBS = [{ label: 'Cart', href: '/cart' }, { label: 'Checkout' }];

/**
 * The last look at bookings the tour page has already created. No payment provider is connected yet, so nothing
 * is charged here: this used to post to a payment endpoint that doesn't exist, and always failed.
 */
export default function CheckoutClient() {
    const router = useRouter();
    const cartBookings = useCartBookings();
    const isClient = useIsClient();
    // Set once finished, so emptying the cart doesn't bounce the traveller back to /cart.
    const finishedRef = useRef(false);

    // Nothing to check out: back to the cart.
    useEffect(() => {
        if (isClient && cartBookings.length === 0 && !finishedRef.current) router.push('/cart');
    }, [isClient, cartBookings.length, router]);

    const handleFinish = () => {
        finishedRef.current = true;
        clearCart();
        router.push('/confirmation');
    };

    const total = cartBookings.reduce((sum, booking) => sum + booking.pricing.totalPrice, 0);

    if (!isClient || cartBookings.length === 0) {
        return (
            <>
                <PageBanner title="Checkout" crumbs={CRUMBS} />
                <PageBody><LoadingState>Loading checkout…</LoadingState></PageBody>
            </>
        );
    }

    return (
        <>
            <PageBanner title="Checkout" subtitle="One last look before you finish" crumbs={CRUMBS} />
            <PageBody>
                <CheckoutSteps currentStep={1} />

                <div className="grid lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 space-y-6">
                        <Card className="rounded-xl shadow-none">
                            <CardHeader>
                                <CardTitle className="text-xl font-bold">Your Bookings</CardTitle>
                            </CardHeader>
                            <CardContent className="divide-y">
                                {cartBookings.map((booking) => (
                                    <div key={booking.bookingReference} className="py-4 first:pt-0 last:pb-0 space-y-1">
                                        <p className="text-lg font-semibold">{booking.tourTitle}</p>
                                        <p className="text-muted-foreground">
                                            Ref <span className="font-semibold text-foreground">{booking.bookingReference}</span> • {formatCalendarDay(booking.departureDate, 'd MMM yyyy')}
                                        </p>
                                        <p className="text-muted-foreground">
                                            {booking.contactName} • {booking.contactEmail} • {booking.contactPhone}
                                        </p>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>

                        <Card className="rounded-xl shadow-none">
                            <CardHeader>
                                <CardTitle className="text-xl font-bold">Payment</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-muted-foreground">
                                    Nothing is charged now. The tour operator will contact you to confirm your booking and arrange payment.
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Order Summary */}
                    <div>
                        <Card className="rounded-xl bg-secondary/60 shadow-none lg:sticky lg:top-24">
                            <CardHeader>
                                <CardTitle className="text-xl font-bold">Order Summary</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    {cartBookings.map((booking) => (
                                        <div key={booking.bookingReference} className="flex justify-between text-sm">
                                            <span className="text-muted-foreground truncate mr-2">{booking.tourTitle}</span>
                                            <span className="font-medium">{formatMoney(booking.pricing.totalPrice, booking.pricing.currency)}</span>
                                        </div>
                                    ))}
                                </div>

                                <div className="border-t pt-4 flex justify-between font-bold text-lg">
                                    <span>Total</span>
                                    <span className="text-primary">{formatMoney(total, cartBookings[0].pricing.currency)}</span>
                                </div>

                                <Button className="h-12 w-full text-base font-semibold" size="lg" onClick={handleFinish}>
                                    Finish Booking
                                </Button>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </PageBody>
        </>
    );
}
