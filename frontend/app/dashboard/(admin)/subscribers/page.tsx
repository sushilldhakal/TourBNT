'use client';

import { AdminGuard } from '@/components/dashboard/RoleGuard';
import { AddSubscriber, NewsletterComposer, NewsletterHistory, SubscriberList } from '@/components/dashboard/subscriber';
import { DashboardCardHeader } from '@/components/dashboard/layout/CardHeader';
;

export default function SubscribersPage() {
    return (
        <AdminGuard>
            <div className="container mx-auto py-8 px-4 max-w-6xl space-y-6">
                <DashboardCardHeader
                    title="Subscribers Management"
                    description="Send newsletters, see past sends, and manage the subscriber list"
                />

                <div className="grid min-w-0 grid-cols-1 gap-6">
                    <NewsletterComposer />
                    <NewsletterHistory />
                    <AddSubscriber />
                    <SubscriberList />
                </div>
            </div>
        </AdminGuard>
    );
}
