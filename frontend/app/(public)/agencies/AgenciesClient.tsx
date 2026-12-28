'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Building2, MapPin, Search, Star } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { getAgencies } from '@/lib/api/tours';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';

export function AgenciesClient() {
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const q = useDebouncedValue(search.trim());

    const { data, isLoading, isError } = useQuery({
        queryKey: ['agencies', { q, page }],
        queryFn: () => getAgencies({ search: q || undefined, page, limit: 24 }),
        placeholderData: keepPreviousData,
        staleTime: 60_000,
    });
    const agencies = data?.items ?? [];

    return (
        <>
            <PageBanner title="Tour Agencies" subtitle="The local operators behind our tours" crumbs={[{ label: 'Tour Agencies' }]} />
            <PageBody>
            <div className="relative mb-8 max-w-md">
                <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden="true" />
                <Input className="h-12 rounded-xl pl-11 text-base" type="search" aria-label="Search agencies" placeholder="Search agencies…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>

            {isLoading ? (
                <div className="text-center py-16 text-muted-foreground">Loading...</div>
            ) : isError || agencies.length === 0 ? (
                <EmptyState icon={Building2} title={q ? `No agencies match “${q}”` : 'No agencies available at the moment'}>
                    {q ? <Button onClick={() => setSearch('')}>Clear search</Button> : <Button asChild><Link href="/tours">Browse all tours</Link></Button>}
                </EmptyState>
            ) : (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {agencies.map((a) => (
                            <Link key={a.id} href={`/agencies/${a.id}`} className="group flex flex-col rounded-xl border bg-card p-5 transition-shadow hover:shadow-lg">
                                <div className="flex items-start gap-4">
                                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                        <Building2 className="h-6 w-6" aria-hidden="true" />
                                    </div>
                                    <div className="min-w-0">
                                        <h2 className="line-clamp-2 text-lg font-semibold leading-snug group-hover:text-primary">{a.name}</h2>
                                        {a.location && <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{a.location}</p>}
                                    </div>
                                </div>
                                {a.description && <p className="mb-4 mt-3 line-clamp-2 text-muted-foreground">{a.description}</p>}
                                <div className="mt-auto flex items-center justify-between border-t pt-3 text-sm">
                                    <span className="flex items-center gap-1">
                                        {a.rating != null ? (<><Star className="h-4 w-4 fill-primary text-primary" /><span className="font-semibold">{a.rating.toFixed(1)}</span><span className="text-muted-foreground">({a.reviewCount})</span></>) : <span className="text-muted-foreground">No reviews yet</span>}
                                    </span>
                                    <span className="text-muted-foreground">{a.tourCount} tour{a.tourCount === 1 ? '' : 's'}</span>
                                </div>
                            </Link>
                        ))}
                    </div>
                    {(data?.totalPages ?? 1) > 1 && (
                        <div className="mt-8 flex items-center justify-center gap-3">
                            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                            <span className="text-sm text-muted-foreground">Page {page} of {data?.totalPages}</span>
                            <Button variant="outline" size="sm" disabled={page >= (data?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
                        </div>
                    )}
                </>
            )}
            </PageBody>
        </>
    );
}
