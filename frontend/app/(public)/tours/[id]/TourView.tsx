'use client';

import { getTourById, getLatestTours } from '@/lib/api/tours';
import type { Tour } from '@/types/types';
import TourBanner from '@/components/tours/TourBanner';
import { TourHeader } from '@/components/tours/TourHeader';
import { TourFacts } from '@/components/tours/TourFacts';
import { TourDetailClient, BookingWidgetClient } from '@/components/tours/TourDetailClient';
import TourCard from '@/components/tours/TourCard';
import { TourPageLayout } from '@/components/tours/TourPageLayout';
import { TourBookingBar } from '@/components/tours/TourBookingBar';
import { SectionHeading } from '@/components/common/SectionHeading';
import { Compass } from 'lucide-react';
import { RelevantAdSlot } from '@/components/ads/RelevantAdSlot';
import { jsonLdString, tourJsonLd, breadcrumbJsonLd } from '@/lib/seo';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiErrorStatus, listFrom } from '@/lib/api/apiClient';
import { RecordStatus } from '@/components/RecordStatus';

/** The browser's request carries the sign-in cookie, so an admin or the tour's seller can also open a draft here. */
export function TourView({ id }: { id: string }) {
    const { data, error } = useQuery({ queryKey: ['public-tour', id], queryFn: () => getTourById(id) });
    const { data: latest } = useQuery({ queryKey: ['public-latest-tours'], queryFn: getLatestTours });
    const tour: Tour | undefined = data?.tour;
    const relatedTours = listFrom<Tour>(latest, 'data', 'tours').filter((t) => t.id !== tour?.id).slice(0, 3);

    // A tour newer than the last build is served by the shared empty page, whose title is generic.
    useEffect(() => {
        if (tour) document.title = `${tour.title} | TourBNT`;
    }, [tour]);

    // Also when it was built into the page but has been removed since.
    if (!tour?.id || apiErrorStatus(error) === 404) return <RecordStatus error={error} name="Tour" back="/tours" backLabel="Back to Tours" />;

    return (
        <div className="min-h-screen">
            {/* Structured data: price and rating can show directly in search results. */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: jsonLdString([
                        tourJsonLd(tour as Parameters<typeof tourJsonLd>[0]),
                        breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Tours', path: '/tours' }, { name: tour.title, path: `/tours/${tour.id}` }]),
                    ]),
                }}
            />
            {/* Full-width banner */}
            <TourBanner tour={tour} />

            {/* Main content container with layout toggle */}
            <TourPageLayout>
                {/* Two-column layout: 2/3 for content, 1/3 for booking */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
                    {/* Main Content Column (2/3 width on desktop) */}
                    <div className="lg:col-span-2 space-y-4 sm:space-y-6">
                        {/* Rating, tour types, code and Save (the title is in the banner) */}
                        <TourHeader
                            code={tour.code}
                            tourId={tour.id}
                            rating={tour.averageRating}
                            reviewCount={(tour as { approvedReviewCount?: number }).approvedReviewCount ?? tour.reviewCount}
                            categories={tour.category}
                        />

                        {/* Tour Facts */}
                        {tour.facts && tour.facts.length > 0 && (
                            <TourFacts facts={tour.facts} />
                        )}

                        {/* Tour Detail Client Components (dynamically loaded) */}
                        <TourDetailClient tour={tour} />
                    </div>

                    {/* Sidebar Column (1/3 width on desktop). On a phone it follows the content; the booking bar jumps to it. */}
                    <div className="lg:col-span-1 lg:flex lg:flex-col lg:justify-end">
                        <BookingWidgetClient tour={tour} />
                        {/* The server works out every place this tour touches (main destination,
                            itinerary stops, linked businesses' towns) and its tour types. */}
                        <RelevantAdSlot placementSlot="tour_sidebar" tourId={tour.id} limit={3} />
                    </div>
                </div>

                {/* Related Tours Section */}
                {relatedTours.length > 0 && (
                    <div className="mt-8 sm:mt-12 lg:mt-16">
                        <SectionHeading icon={Compass} className="mb-4 sm:mb-6">You May Also Like</SectionHeading>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                            {relatedTours.map((relatedTour) => (
                                <TourCard
                                    key={relatedTour.id}
                                    tour={relatedTour}
                                    viewMode="grid"
                                />
                            ))}
                        </div>
                    </div>
                )}
            </TourPageLayout>
            <TourBookingBar tour={tour} />
        </div>
    );
}
