'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle, Mail, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckoutSteps } from '@/components/cart/CheckoutSteps';

export default function ConfirmationClient() {
    const router = useRouter();

    return (
        <div className="min-h-screen bg-background">
            {/* Booking Wizard Header */}
            <CheckoutSteps currentStep={2} />

            {/* Main Confirmation Content */}
            <div className="container mx-auto px-4 py-12">
                <Card className="max-w-2xl mx-auto p-8 text-center">
                    <div className="mb-6">
                        <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <CheckCircle className="w-12 h-12 text-primary" />
                        </div>
                        <h1 className="text-3xl font-bold mb-2">Booking Received</h1>
                        <p className="text-muted-foreground text-lg">
                            Thank you. Your places are reserved and the tour operator will confirm your booking and arrange payment.
                        </p>
                    </div>

                    <div className="bg-muted/50 rounded-lg p-6 mb-6">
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
                        <Button size="lg" onClick={() => router.push('/tours')}>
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
            </div>
        </div>
    );
}
