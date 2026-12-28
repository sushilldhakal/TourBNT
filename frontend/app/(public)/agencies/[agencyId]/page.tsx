import Link from 'next/link';
import { Building2, Compass, Globe, Mail, MapPin, Phone, Star } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import TourCard from '@/components/tours/TourCard';
import { getAgencyById } from '@/lib/api/tours';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;
// No pages are built ahead of time; each one is rendered on its first visit and then cached.
export async function generateStaticParams() {
    return [];
}

// Server component: the HTML arrives with the agency and its tours in it.
export default async function SingleAgencyPage({ params }: { params: Promise<{ agencyId: string }> }) {
    const { agencyId } = await params;
    let data: Awaited<ReturnType<typeof getAgencyById>> | null = null;
    try {
        data = await getAgencyById(agencyId);
    } catch {
        data = null;
    }

    if (!data) {
        return (
            <PageBody>
                <EmptyState icon={Building2} title="Agency not found" text="It may have been removed, or the link might be wrong.">
                    <Button asChild><Link href="/agencies">See all agencies</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

    const { agency, tours } = data;

    return (
        <>
            <PageBanner title={agency.name} align="start" crumbs={[{ label: 'Tour Agencies', href: '/agencies' }, { label: agency.name }]}>
                <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-white/95">
                    {agency.location && <span className="flex items-center gap-1.5"><MapPin className="h-5 w-5" aria-hidden="true" />{agency.location}</span>}
                    {agency.rating != null ? (
                        <span className="flex items-center gap-1.5"><Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" /><strong>{agency.rating.toFixed(1)}</strong> from {agency.reviewCount} review{agency.reviewCount === 1 ? '' : 's'}</span>
                    ) : <span>No reviews yet</span>}
                    <span>{agency.tourCount} tour{agency.tourCount === 1 ? '' : 's'}</span>
                </p>
            </PageBanner>
            <PageBody className="space-y-12">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    {agency.description && (
                        <section className="rounded-xl border bg-card p-5 sm:p-6 lg:col-span-2">
                            <SectionHeading icon={Building2} className="mb-3">About {agency.name}</SectionHeading>
                            <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{agency.description}</p>
                        </section>
                    )}
                    <section className="rounded-xl border bg-secondary/60 p-5 sm:p-6">
                        <h2 className="mb-4 text-lg font-bold">Contact</h2>
                        <div className="flex flex-col gap-2.5">
                            {agency.phone && <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={`tel:${agency.phone.replace(/\s+/g, '')}`}><Phone className="mr-2 h-4 w-4" />{agency.phone}</a></Button>}
                            <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={`mailto:${agency.email}`}><Mail className="mr-2 h-4 w-4" /><span className="truncate">{agency.email}</span></a></Button>
                            {agency.website && <Button asChild variant="outline" className="h-11 justify-start rounded-lg"><a href={agency.website} target="_blank" rel="noopener noreferrer"><Globe className="mr-2 h-4 w-4" />Website</a></Button>}
                        </div>
                    </section>
                </div>

                <section>
                    <SectionHeading icon={Compass} className="mb-6">Active Tours ({tours.length})</SectionHeading>
                    {tours.length === 0 ? (
                        <EmptyState icon={Compass} title="This agency has no active tours right now">
                            <Button asChild><Link href="/tours">Browse all tours</Link></Button>
                        </EmptyState>
                    ) : (
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                            {tours.map((tour) => <TourCard key={tour.id} tour={tour} viewMode="grid" />)}
                        </div>
                    )}
                </section>
            </PageBody>
        </>
    );
}
