import { Metadata } from 'next';
import ConfirmationClient from '@/components/confirmation/ConfirmationClient';

export const metadata: Metadata = {
    title: 'Booking Received | Thank You',
    description: 'Your tour booking has been received',
};

export default function ConfirmationPage() {
    return <ConfirmationClient />;
}
