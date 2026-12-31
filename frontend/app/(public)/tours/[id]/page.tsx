import { Metadata } from 'next';
import { cache } from 'react';
import { getTourById, getLatestTours } from '@/lib/api/tours';
import type { Tour } from '@/types/types';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, idsOf, pageData } from '@/lib/staticPages';
import { richToPlainText } from '@/lib/seo';
import { TourView } from './TourView';

// generateMetadata and the page both need the tour: cache() makes that one API call instead of two.
const getTourOnce = cache((id: string) => getTourById(id));

interface PageProps {
    params: Promise<{ id: string }>;
}

export async function generateStaticParams() {
    return (await idsOf('/tours')).map((id) => ({ id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    try {
        const { id } = await params;
        if (id === SHELL_ID) return { title: 'Tour details | TourBnT' };
        const response = await getTourOnce(id);
        const tour: Tour = response?.tour;

        if (!tour) {
            return {
                title: 'Tour Not Found',
                description: 'The requested tour could not be found.',
            };
        }

        // Extract location string for description
        let locationString = '';
        if (tour.location) {
            if (typeof tour.location === 'string') {
                locationString = tour.location;
            } else {
                const parts: string[] = [];
                if (tour.location.city) parts.push(tour.location.city);
                if (tour.location.country) parts.push(tour.location.country);
                locationString = parts.join(', ');
            }
        }

        // The description is stored as editor JSON, so build a plain-text summary: the seller's excerpt first,
        // then the start of the description. (Stripping HTML tags used to leave raw JSON in link previews.)
        const description =
            richToPlainText((tour as { excerpt?: string }).excerpt, 160) ||
            richToPlainText(tour.description, 160) ||
            `Explore ${tour.title}${locationString ? ` in ${locationString}` : ''}. Book your adventure today!`;

        return {
            title: `${tour.title} | TourBnT`,
            description,
            alternates: { canonical: `/tours/${tour.id}` },
            openGraph: {
                title: tour.title,
                description,
                url: `/tours/${tour.id}`,
                images: tour.coverImage ? [tour.coverImage] : [],
                type: 'website',
            },
            twitter: {
                card: 'summary_large_image',
                title: tour.title,
                description,
                images: tour.coverImage ? [tour.coverImage] : [],
            },
        };
    } catch (error) {
        return {
            title: 'Tour Details',
            description: 'View tour details and book your next adventure.',
        };
    }
}

export default async function SingleTourPage({ params }: PageProps) {
    const { id } = await params;
    const state = id === SHELL_ID ? undefined : await pageData((client) => Promise.all([
        client.fetchQuery({ queryKey: ['public-tour', id], queryFn: () => getTourOnce(id) }),
        client.fetchQuery({ queryKey: ['public-latest-tours'], queryFn: getLatestTours }),
    ]));
    return <LivePage state={state}><TourView id={id} /></LivePage>;
}
