'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle, Mail, Calendar } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckoutSteps } from '@/components/cart/CheckoutSteps';

export default function ConfirmationClient() {
    const router = useRouter();

    return (
        <>
            <PageBanner title="Booking Received" subtitle="Thank you for booking with TourBnT" crumbs={[{ label: 'Confirmation' }]} />
            <PageBody>
                <CheckoutSteps currentStep={2} />
                <Card className="mx-auto max-w-2xl gap-0 rounded-xl p-6 text-center shadow-none sm:p-8">
                    <div className="mb-6">
                        <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <CheckCircle className="w-12 h-12 text-primary" />
                        </div>
                        <h2 className="mb-2 text-2xl font-bold">Your places are reserved</h2>
                        <p className="text-muted-foreground text-lg">
                            The tour operator will confirm your booking and arrange payment.
                        </p>
                    </div>

                    <div className="rounded-xl bg-secondary/60 p-6 mb-6">
                        <div className="grid gap-4 text-left">
                            <div className="flex items-start gap-3">
                                <Mail className="w-5 h-5 text-primary mt-0.5" />
                                <div>
                                    <p className="font-medium">Check Your Email</p>
                                    <p className="text-sm text-muted-foreground">
                                        We email your booking reference and the details to the address you gave
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <Calendar className="w-5 h-5 text-primary mt-0.5" />
                                <div>
                                    <p className="font-medium">Save the Date</p>
                                    <p className="text-sm text-muted-foreground">
                                        Don&apos;t forget to mark your tour dates
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <Button size="lg" onClick={() => router.push('/booking')}>
                            My Bookings
                        </Button>
                        <Button size="lg" variant="outline" onClick={() => router.push('/tours')}>
                            Browse More Tours
                        </Button>
                        <Button size="lg" variant="outline" onClick={() => router.push('/')}>
                            Back to Home
                        </Button>
                    </div>

                    <p className="text-sm text-muted-foreground mt-6">
                        Need help? <Link href="/contact" className="text-primary hover:underline">Contact us</Link>
                    </p>
                </Card>
            </PageBody>
        </>
    );
}
