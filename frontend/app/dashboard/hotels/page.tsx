'use client';

import { BusinessTypeDashboard } from '@/components/dashboard/business/BusinessTypeDashboard';

export default function HotelsDashboardPage() {
    return (
        <BusinessTypeDashboard
            types={['hotel', 'guesthouse']}
            title="Hotels & Guesthouses"
            description="Manage your property, room availability, and the tours booking you."
        />
    );
}
