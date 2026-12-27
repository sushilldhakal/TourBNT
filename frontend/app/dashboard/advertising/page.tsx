'use client';

import { BusinessTypeDashboard } from '@/components/dashboard/business/BusinessTypeDashboard';

export default function AdvertisingDashboardPage() {
    return (
        <BusinessTypeDashboard
            types={['advertiser']}
            title="Advertising"
            description="Manage your business profile and ad campaigns."
            showLogistics={false}
        />
    );
}
