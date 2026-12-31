'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';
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
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const q = useDebouncedValue(search.trim());

    if (!PARTNER_TYPE_LABELS[type]) {
        notFound();
    }

    const { data, isLoading } = useQuery({
        queryKey: ['partners-directory', type, q, page],
        queryFn: () => searchBusinessPartners({ type: type as BusinessPartnerType, q: q || undefined, page, limit: 24 }),
        placeholderData: keepPreviousData,
    });

    const partners = data?.data ?? [];
    const totalPages = data?.pagination?.totalPages ?? 1;

    return (
        <>
            <PageBanner
                title={PARTNER_TYPE_LABELS[type]}
                subtitle={`Verified ${PARTNER_TYPE_LABELS[type].toLowerCase()} on TourBnT, reviewed by real travelers.`}
                crumbs={[{ label: PARTNER_TYPE_LABELS[type] }]}
            />
            <PageBody>
            <nav aria-label="Business types" className="mb-6 flex flex-wrap gap-2">
                {Object.entries(PARTNER_TYPE_LABELS).map(([kind, label]) => (
                    <Link
                        key={kind}
                        href={`/partners/${kind}`}
                        aria-current={kind === type ? 'page' : undefined}
                        className={cn('inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors', kind === type ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary hover:text-primary')}
                    >
                        {label}
                    </Link>
                ))}
            </nav>
            <div className="relative mb-8 max-w-md">
                <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden="true" />
                <Input type="search" aria-label="Search by name" placeholder="Search by name…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="h-12 rounded-xl pl-11 text-base" />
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
            {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-3">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                    <span className="text-sm text-muted-foreground">Page {page} of {totalPages}</span>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
            )}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-secondary/60 p-5 sm:p-6">
                <p className="font-medium">Do you run a business travelers need? Get listed and receive requests from tour operators.</p>
                <Button asChild><Link href="/apply-partner">List your business</Link></Button>
            </div>
            </PageBody>
        </>
    );
}
