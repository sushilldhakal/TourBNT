import { Clock, MapPin } from 'lucide-react';
import type { Tour } from '@/types/types';
import { PageBanner } from '@/components/layout/PageBanner';
import { getTourDuration, getTourLocation } from '@/lib/tourDisplay';

/** Tour photo with its name, place and length, and the Home > Tours > [tour] breadcrumb. */
export default function TourBanner({ tour }: { tour: Tour }) {
    const location = getTourLocation(tour);
    const duration = getTourDuration(tour);

    return (
        <PageBanner
            title={<span className="block lg:max-w-[600px] xl:max-w-none">{tour.title}</span>}
            image={tour.coverImage}
            align="start"
            size="tall"
            crumbs={[{ label: 'Tours', href: '/tours' }, { label: tour.title }]}
        >
            {(location || duration) && (
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base text-white/95 md:text-lg">
                    {location && <span className="flex items-center gap-1.5"><MapPin className="h-5 w-5" aria-hidden="true" />{location}</span>}
                    {duration && <span className="flex items-center gap-1.5"><Clock className="h-5 w-5" aria-hidden="true" />{duration}</span>}
                </p>
            )}
        </PageBanner>
    );
}
