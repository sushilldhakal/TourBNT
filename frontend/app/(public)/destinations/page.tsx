import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { getAllDestinations } from '@/lib/api/destinations';
import { listFrom } from '@/lib/api/apiClient';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { PhotoCard } from '@/components/common/PhotoCard';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;

interface DestinationItem {
    id?: string;
    _id?: string;
    name?: string;
    title?: string;
    description?: string;
    country?: string;
    city?: string;
    image?: string;
    coverImage?: string;
}

// Server component: the HTML arrives with the data in it, no client-side fetch round trip.
export default async function DestinationsPage() {
    let destinations: DestinationItem[] = [];
    try {
        destinations = listFrom<DestinationItem>(await getAllDestinations(), 'data', 'items');
    } catch {
        destinations = [];
    }

    return (
        <>
            <PageBanner title="Explore Destinations" subtitle="Pick a place and see every tour that goes there" crumbs={[{ label: 'Destinations' }]} />
            <PageBody>
                {destinations.length === 0 ? (
                    <EmptyState icon={MapPin} title="No destinations available at the moment">
                        <Button asChild><Link href="/tours">Browse all tours</Link></Button>
                    </EmptyState>
                ) : (
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {destinations.map((dest) => {
                            const id = dest.id ?? dest._id ?? '';
                            const name = dest.name ?? dest.title ?? 'Destination';
                            return (
                                <PhotoCard
                                    key={id}
                                    href={`/destinations/${id}`}
                                    title={name}
                                    image={dest.image ?? dest.coverImage}
                                    meta={[dest.city !== name && dest.city, dest.country].filter(Boolean).join(', ')}
                                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 410px"
                                />
                            );
                        })}
                    </div>
                )}
            </PageBody>
        </>
    );
}
