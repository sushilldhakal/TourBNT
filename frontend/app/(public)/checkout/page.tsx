import { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';

export const metadata: Metadata = {
    title: 'Checkout | Complete Your Booking',
    description: 'Review and finish your tour booking',
};

export default function CheckoutPage() {
    return <CheckoutClient />;
}
