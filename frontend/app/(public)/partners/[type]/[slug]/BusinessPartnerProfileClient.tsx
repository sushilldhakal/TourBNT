'use client';

import Link from 'next/link';
import { useParams, notFound } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Building2, Compass, Globe, Mail, Phone, Star } from 'lucide-react';
import { LoadingState } from '@/components/common/LoadingState';
import { SectionHeading } from '@/components/common/SectionHeading';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';
import { getBusinessPartnerBySlug, getToursFeaturingBusinessPartner } from '@/lib/api/businessPartners';
import { BusinessReviewSystem } from '@/components/business/BusinessReviewSystem';
import { PARTNER_TYPE_LABELS } from '../PartnerDirectoryClient';
import { RelevantAdSlot } from '@/components/ads/RelevantAdSlot';

export function BusinessPartnerProfileClient() {
    const { slug, type } = useParams<{ slug: string; type: string }>();

    const { data: business, isLoading, isError } = useQuery({
        queryKey: ['business-partner', slug],
        queryFn: () => getBusinessPartnerBySlug(slug),
        retry: false,
    });

    const { data: tours } = useQuery({
        queryKey: ['business-partner-tours', business?.id],
        queryFn: () => getToursFeaturingBusinessPartner(business!.id),
        enabled: !!business?.id,
    });

    if (isLoading) return <LoadingState>Loading this business…</LoadingState>;
    if (isError || !business) notFound();

    const contact = !!(business.website || business.email || business.phone);

    return (
        <>
            <PageBanner title={business.name} image={business.coverImage || undefined} align="start" crumbs={[{ label: PARTNER_TYPE_LABELS[type] ?? 'Partners', href: `/partners/${type}` }, { label: business.name }]}>
                <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-white/95">
                    <span className="flex items-center gap-1.5 capitalize"><Building2 className="h-5 w-5" aria-hidden="true" />{business.type}</span>
                    {business.approvedReviewCount > 0 ? (
                        <span className="flex items-center gap-1.5"><Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" /><strong>{business.averageRating.toFixed(1)}</strong> from {business.approvedReviewCount} review{business.approvedReviewCount === 1 ? '' : 's'}</span>
                    ) : <span>No reviews yet</span>}
                </p>
            </PageBanner>
            <PageBody>
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
                    <div className="space-y-6 lg:col-span-2">
                        {business.description && (
                            <section className="rounded-xl border bg-card p-5 sm:p-6">
                                <div className="mb-3 flex items-center gap-3">
                                    {business.logo && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={business.logo} alt="" className="h-14 w-14 shrink-0 rounded-lg border object-cover" />
                                    )}
                                    <SectionHeading icon={Building2}>About {business.name}</SectionHeading>
                                </div>
                                <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{business.description}</p>
                            </section>
                        )}
                        <BusinessReviewSystem businessPartnerId={business.id} />
                    </div>

                    <aside className="space-y-6">
                        {contact && (
                            <section className="rounded-xl border bg-secondary/60 p-5 sm:p-6">
                                <h2 className="mb-4 text-lg font-bold">Contact</h2>
                                <div className="flex flex-col gap-2.5">
                                    {business.phone && <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={`tel:${business.phone.replace(/\s+/g, '')}`}><Phone className="mr-2 h-4 w-4" />{business.phone}</a></Button>}
                                    {business.email && <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={`mailto:${business.email}`}><Mail className="mr-2 h-4 w-4" /><span className="truncate">{business.email}</span></a></Button>}
                                    {business.website && <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={business.website} target="_blank" rel="noopener noreferrer"><Globe className="mr-2 h-4 w-4" />Website</a></Button>}
                                </div>
                            </section>
                        )}

                        <section className="rounded-xl border bg-card p-5 sm:p-6">
                            <SectionHeading icon={Compass} as="h3" className="mb-4">Tours that use {business.name}</SectionHeading>
                            {!tours?.length ? <p className="text-muted-foreground">Not part of a published tour yet.</p> : (
                                <ul className="divide-y">
                                    {tours.map((tour) => (
                                        <li key={tour.id}>
                                            <Link href={`/tours/${tour.id}`} className="group flex items-center gap-3 py-3">
                                                {tour.coverImage && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img src={tour.coverImage} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" />
                                                )}
                                                <span className="min-w-0">
                                                    <span className="block font-semibold leading-snug group-hover:text-primary">{tour.title}</span>
                                                    {tour.averageRating > 0 && <span className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"><Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />{tour.averageRating.toFixed(1)}</span>}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        {(business.type === 'hotel' || business.type === 'guesthouse') && (
                            <RelevantAdSlot placementSlot="hotel_page" destinationId={business.destinationId || undefined} title="Nearby places to eat" />
                        )}
                    </aside>
                </div>
            </PageBody>
        </>
    );
}
