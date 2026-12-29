import type { Metadata } from 'next';
import { Suspense } from 'react';
import UnsubscribeClient from '@/components/newsletter/UnsubscribeClient';

export const metadata: Metadata = {
    title: 'Unsubscribe | TourBNT',
    description: 'Stop receiving the TourBNT newsletter.',
    robots: { index: false, follow: false },
};

export default function UnsubscribePage() {
    return <Suspense><UnsubscribeClient /></Suspense>;
}
