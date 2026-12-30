'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Search, Star } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { searchBusinessPartners, BusinessPartnerType } from '@/lib/api/businessPartners';
import { notFound } from 'next/navigation';

export const PARTNER_TYPE_LABELS: Record<string, string> = {
    guide: 'Tour Guides',
    hotel: 'Hotels',
    guesthouse: 'Guesthouses',
    restaurant: 'Restaurants',
    transport: 'Transport & Logistics',
    advertiser: 'Advertisers',
};

export function PartnerDirectoryClient() {
    const { type } = useParams<{ type: string }>();
    const [q, setQ] = useState('');

    if (!PARTNER_TYPE_LABELS[type]) {
        notFound();
    }

    const { data, isLoading } = useQuery({
        queryKey: ['partners-directory', type, q],
        queryFn: () => searchBusinessPartners({ type: type as BusinessPartnerType, q: q || undefined, limit: 24 }),
    });

    const partners = data?.data ?? [];

    return (
        <>
            <PageBanner
                title={PARTNER_TYPE_LABELS[type]}
                subtitle={`Verified ${PARTNER_TYPE_LABELS[type].toLowerCase()} on TourBNT, reviewed by real travelers.`}
                crumbs={[{ label: PARTNER_TYPE_LABELS[type] }]}
            />
            <PageBody>
            <div className="relative mb-8 max-w-md">
                <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden="true" />
                <Input type="search" aria-label="Search by name" placeholder="Search by name…" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 rounded-xl pl-11 text-base" />
            </div>

            {isLoading && <p className="text-muted-foreground">Loading...</p>}
            {!isLoading && partners.length === 0 && (
                <EmptyState icon={Search} title={`No ${PARTNER_TYPE_LABELS[type].toLowerCase()} found yet`} />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {partners.map((partner) => (
                    <Link key={partner.id} href={`/partners/${type}/${partner.slug}`}>
                        <Card className="h-full gap-0 overflow-hidden rounded-xl py-0 shadow-none transition-shadow hover:shadow-lg">
                            {partner.coverImage && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={partner.coverImage} alt={partner.name} className="h-44 w-full object-cover" />
                            )}
                            <CardContent className="p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <h2 className="text-lg font-semibold leading-snug">{partner.name}</h2>
                                    <Badge variant="secondary" className="shrink-0 capitalize">{partner.type}</Badge>
                                </div>
                                <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{partner.description}</p>
                                <div className="flex items-center gap-1 mt-2 text-sm">
                                    <Star className="h-4 w-4 fill-primary text-primary" />
                                    {partner.approvedReviewCount > 0 && <span>{partner.averageRating.toFixed(1)}</span>}
                                    <span className="text-muted-foreground">{partner.approvedReviewCount ? `(${partner.approvedReviewCount} review${partner.approvedReviewCount === 1 ? '' : 's'})` : 'No reviews yet'}</span>
                                </div>
                            </CardContent>
                        </Card>
                    </Link>
                ))}
            </div>
            </PageBody>
        </>
    );
}
