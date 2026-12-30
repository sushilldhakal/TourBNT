'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingCart, Trash2, Calendar, Clock, Users, ShieldCheck, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatCalendarDay } from '@/lib/calendarDay';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { toast } from '@/components/ui/use-toast';
import { CheckoutSteps } from '@/components/cart/CheckoutSteps';
import { removeFromCart, clearCart, useCartBookings } from '@/lib/cartUtils';
import { useIsClient } from '@/lib/hooks/useIsClient';
import { formatMoney } from '@/lib/utils';

export default function CartClient() {
    const router = useRouter();
    const cartBookings = useCartBookings();
    const isLoading = !useIsClient();

    const handleRemove = (bookingReference: string) => {
        removeFromCart(bookingReference);
        toast({
            title: 'Removed from cart',
            description: `Booking ${bookingReference} is still reserved. To cancel it, open My Bookings or contact us.`,
        });
    };

    const handleClearCart = () => {
        clearCart();
        toast({
            title: 'Cart cleared',
            description: 'Your bookings are still reserved. To cancel one, open My Bookings or contact us.',
        });
    };

    const total = cartBookings.reduce((sum, booking) => sum + booking.pricing.totalPrice, 0);

    if (isLoading) {
        return (
            <>
                <PageBanner title="Your Cart" crumbs={[{ label: 'Cart' }]} />
                <PageBody><LoadingState>Loading your cart…</LoadingState></PageBody>
            </>
        );
    }

    return (
        <>
            <PageBanner title="Your Cart" subtitle="Review your tour bookings before checkout" crumbs={[{ label: 'Cart' }]} />
            <PageBody>
                <CheckoutSteps currentStep={0} itemCount={cartBookings.length} />

                {cartBookings.length > 0 ? (
                    <div className="grid lg:grid-cols-3 gap-6">
                        <div className="lg:col-span-2 space-y-4">
                            {cartBookings.map((booking) => (
                                <Card key={booking.bookingReference} className="overflow-hidden rounded-xl py-0 shadow-none">
                                    <div className="flex flex-col sm:flex-row gap-4 p-4">
                                        {/* Tour Image */}
                                        <div className="relative h-48 w-full flex-shrink-0 overflow-hidden rounded-lg bg-muted sm:h-auto sm:min-h-40 sm:w-52">
                                            {booking.tourImage && (
                                                <Image
                                                    src={booking.tourImage}
                                                    alt={booking.tourTitle}
                                                    fill
                                                    sizes="(min-width: 640px) 192px, 100vw"
                                                    className="object-cover"
                                                />
                                            )}
                                        </div>

                                        {/* Tour Details */}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-4 mb-2">
                                                <div>
                                                    <h2 className="mb-1 text-lg font-semibold">{booking.tourTitle}</h2>
                                                    <div className="flex flex-wrap items-center gap-3 text-sm">
                                                        <div className="flex items-center gap-1.5 text-muted-foreground">
                                                            <span className="font-medium">Booking Ref:</span>
                                                            <span className="rounded bg-secondary px-2 py-0.5 font-semibold text-secondary-foreground">
                                                                {booking.bookingReference}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 text-muted-foreground">
                                                            <span className="font-medium">Tour Code:</span>
                                                            <span className="font-semibold text-foreground">
                                                                {booking.tourCode}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => handleRemove(booking.bookingReference)}
                                                    aria-label={`Remove ${booking.tourTitle} from cart`}
                                                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            </div>

                                            <div className="grid sm:grid-cols-2 gap-2 mb-4">
                                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                    <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />
                                                    <span>{formatCalendarDay(booking.departureDate, 'd MMM yyyy')}</span>
                                                </div>
                                                {booking.tour?.duration && (
                                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                        <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                                                        <span>{booking.tour.duration}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Participants Controls and Price */}
                                            <div className="flex flex-wrap items-end justify-between gap-4">
                                                <div className="space-y-3 flex-1">
                                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                        <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                                                        <span>
                                                            {booking.participants.adults} adult{booking.participants.adults === 1 ? '' : 's'}
                                                            {booking.participants.children > 0 && `, ${booking.participants.children} child${booking.participants.children === 1 ? '' : 'ren'}`}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="text-right">
                                                    <div className="text-sm text-muted-foreground mb-1">
                                                        Total for {booking.participants.adults + booking.participants.children} guest{(booking.participants.adults + booking.participants.children) > 1 ? 's' : ''}
                                                    </div>
                                                    <div className="text-2xl font-bold text-primary">
                                                        {formatMoney(booking.pricing.totalPrice, booking.pricing.currency)}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Contact Info */}
                                            <div className="mt-3 pt-3 border-t text-sm text-muted-foreground">
                                                Contact: {booking.contactName} • {booking.contactEmail}
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            ))}

                            <p className="text-sm text-muted-foreground">
                                Promo codes are applied on the tour page when you book, and the price here is the amount that will be charged.
                            </p>
                        </div>

                        {/* Order Summary */}
                        <div>
                            <Card className="gap-0 rounded-xl bg-secondary/60 p-6 shadow-none lg:sticky lg:top-24">
                                <h2 className="mb-5 text-xl font-bold">Order Summary</h2>

                                <div className="space-y-3 mb-6">
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Subtotal ({cartBookings.length} booking{cartBookings.length > 1 ? 's' : ''})</span>
                                        <span className="font-medium text-foreground">
                                            {formatMoney(total, cartBookings[0]?.pricing.currency)}
                                        </span>
                                    </div>

                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Service Fee</span>
                                        <span className="font-medium text-foreground">$0</span>
                                    </div>

                                    <div className="border-t pt-3 flex justify-between text-lg font-bold">
                                        <span>Total</span>
                                        <span className="text-primary">{formatMoney(total, cartBookings[0]?.pricing.currency)}</span>
                                    </div>
                                </div>

                                <Button size="lg" className="mb-3 h-12 w-full text-base font-semibold" onClick={() => router.push('/checkout')}>
                                    <CreditCard className="w-5 h-5 mr-2" />
                                    Proceed to Checkout
                                </Button>

                                <Button variant="outline" className="mb-6 h-11 w-full" onClick={() => router.push('/tours')}>
                                    Continue Shopping
                                </Button>

                                <div className="space-y-3 text-sm text-muted-foreground mb-6">
                                    <div className="flex items-start gap-2">
                                        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                                        <p>
                                            <span className="font-medium text-foreground">Secure payment</span>
                                            <br />
                                            Your information is protected with 256-bit SSL encryption
                                        </p>
                                    </div>

                                    <div className="flex items-start gap-2">
                                        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                                        <p>
                                            <span className="font-medium text-foreground">Cancellation</span>
                                            <br />
                                            Cancel online up to 48 hours before departure. See our <Link href="/refund-policy" className="underline hover:text-foreground">refund policy</Link>
                                        </p>
                                    </div>
                                </div>

                                <Button
                                    variant="ghost"
                                    className="w-full text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400"
                                    onClick={handleClearCart}
                                >
                                    Clear Cart
                                </Button>

                                <div className="mt-6 pt-6 border-t text-center text-sm text-muted-foreground">
                                    By proceeding, you agree to our{' '}
                                    <Link href="/terms" className="underline hover:text-foreground">Terms of Service</Link>
                                    {' '}and{' '}
                                    <Link href="/privacy" className="underline hover:text-foreground">Privacy Policy</Link>
                                </div>
                            </Card>
                        </div>
                    </div>
                ) : (
                    <EmptyState icon={ShoppingCart} title="Your cart is empty" text="Add some tours to get started!">
                        <Button asChild size="lg"><Link href="/tours">Browse Tours</Link></Button>
                    </EmptyState>
                )}
            </PageBody>
        </>
    );
}
