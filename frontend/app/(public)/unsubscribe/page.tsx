import type { Metadata } from 'next';
import { Suspense } from 'react';
import UnsubscribeClient from '@/components/newsletter/UnsubscribeClient';

export const metadata: Metadata = {
    title: 'Unsubscribe | TourBnT',
    description: 'Stop receiving the TourBnT newsletter.',
    robots: { index: false, follow: false },
};

export default function UnsubscribePage() {
    return <Suspense><UnsubscribeClient /></Suspense>;
}
