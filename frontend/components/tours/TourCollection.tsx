import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';
import { getTours, type TourListFilters } from '@/lib/api/tours';
import type { Tour } from '@/types/types';
import TourCard from '@/components/tours/TourCard';
import { SectionHeading } from '@/components/common/SectionHeading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

interface TourCollectionProps {
    title: string;
    filters: TourListFilters;
    /** The same tours on the tours page. */
    allHref: string;
    emptyText: string;
    /** Names only, sent with the destination or category; used if the full list can't be loaded. */
    fallback: { id?: string; _id?: string; title?: string }[];
}

/** Server component: the full tour cards (photo, price, rating) for one destination or category. */
export async function TourCollection({ title, filters, allHref, emptyText, fallback }: TourCollectionProps) {
    let tours: Tour[] = [];
    let total = 0;
    try {
        const page = await getTours({ limit: 12, filters });
        tours = page.data;
        total = page.totalTours;
    } catch {
        tours = [];
    }

    return (
        <section aria-labelledby="collection-heading">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <SectionHeading icon={Compass} id="collection-heading">{title}</SectionHeading>
                {total > tours.length && <Button asChild><Link href={allHref}>View all {total}</Link></Button>}
            </div>
            {tours.length > 0 ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {tours.map((tour) => <TourCard key={tour.id} tour={tour} viewMode="grid" />)}
                </div>
            ) : fallback.length > 0 ? (
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {fallback.map((tour) => {
                        const id = tour.id ?? tour._id ?? '';
                        return (
                            <li key={id}>
                                <Link href={`/tours/${id}`} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 font-semibold transition-shadow hover:text-primary hover:shadow-md">
                                    {tour.title ?? 'Tour'}<ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <EmptyState icon={Compass} title={emptyText}>
                    <Button asChild><Link href="/tours">Browse all tours</Link></Button>
                </EmptyState>
            )}
        </section>
    );
}
