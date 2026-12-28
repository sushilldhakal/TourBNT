import Link from 'next/link';
import type { ReactNode } from 'react';
import { Info, MapPin } from 'lucide-react';
import { getDestinationById } from '@/lib/api/destinations';
import { RelevantAdSlot } from '@/components/ads/RelevantAdSlot';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { EmptyState } from '@/components/common/EmptyState';
import { TourCollection } from '@/components/tours/TourCollection';
import { Button } from '@/components/ui/button';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;
// No pages are built ahead of time; each one is rendered on its first visit and then cached.
export async function generateStaticParams() {
    return [];
}

interface DestinationDetail {
    id?: string;
    _id?: string;
    name?: string;
    title?: string;
    description?: string;
    country?: string;
    region?: string;
    city?: string;
    image?: string;
    coverImage?: string;
    tours?: Array<{ _id?: string; id?: string; title?: string }>;
}

// Server component: the HTML arrives with the data in it, no client-side fetch round trip.
export default async function SingleDestinationPage({ params }: { params: Promise<{ destinationId: string }> }) {
    const { destinationId } = await params;
    let destination: DestinationDetail | null = null;
    try {
        destination = (await getDestinationById(destinationId)) as DestinationDetail;
    } catch {
        destination = null;
    }

    if (!destination) {
        return (
            <PageBody>
                <EmptyState icon={MapPin} title="Destination not found" text="It may have been removed, or the link might be wrong.">
                    <Button asChild><Link href="/destinations">See all destinations</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

    const name = destination.name ?? destination.title ?? 'Destination';
    const facts: [string, string | undefined][] = [['Country', destination.country], ['Region', destination.region], ['City', destination.city]];
    const shownFacts = facts.filter((fact): fact is [string, string] => !!fact[1]);
    const place = [destination.city !== name && destination.city, destination.country].filter(Boolean).join(', ');

    return (
        <>
            <PageBanner
                title={name}
                subtitle={place && <span className="flex items-center gap-1.5"><MapPin className="h-5 w-5" aria-hidden="true" />{place}</span>}
                image={destination.image ?? destination.coverImage}
                align="start"
                size="tall"
                crumbs={[{ label: 'Destinations', href: '/destinations' }, { label: name }]}
            />
            <PageBody className="space-y-12">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    <section className="rounded-xl border bg-card p-5 sm:p-6 lg:col-span-2" aria-labelledby="about-heading">
                        <SectionHeading icon={Info} id="about-heading" className="mb-3">About {name}</SectionHeading>
                        <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{destination.description ?? 'No description available.'}</p>
                    </section>
                    <div className="space-y-6">
                        {shownFacts.length > 0 && (
                            <section className="rounded-xl border bg-secondary/60 p-5 sm:p-6">
                                <h2 className="mb-3 text-lg font-bold">Quick Facts</h2>
                                <dl className="divide-y">
                                    {shownFacts.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
                                </dl>
                            </section>
                        )}
                        <RelevantAdSlot
                            placementSlot="search_results"
                            destinationIds={[destinationId]}
                            limit={3}
                            title={`Local businesses in ${name}`}
                        />
                    </div>
                </div>

                <TourCollection
                    title={`Tours in ${name}`}
                    filters={{ destination: destinationId }}
                    allHref={`/tours?destination=${destinationId}`}
                    emptyText="No tours available for this destination yet"
                    fallback={destination.tours ?? []}
                />
            </PageBody>
        </>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-semibold">{children}</dd>
        </div>
    );
}
