'use client';

import React, { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { Tour } from '@/types/types';
import { FrontBooking } from './FrontBooking';
import { mockCompanyInfo } from '@/lib/api/companyApi';
import { onBookDateRequest } from '@/lib/bookDateEvent';
import { cn } from '@/lib/utils';

interface BookingWidgetProps {
    tour: Tour;
    prefilledDate?: Date;
    className?: string;
}

/**
 * Sidebar card with the call-centre number and the booking / enquiry form. The form is taller than most screens, so
 * it sticks by its bottom edge; on narrow screens it follows the content and TourBookingBar takes over out of view.
 * A departure picked in the Price & Dates tab fills in its date here.
 */
export function BookingWidget({ tour, prefilledDate, className }: BookingWidgetProps) {
    const [pickedDate, setPickedDate] = useState<Date | undefined>(prefilledDate);
    useEffect(() => onBookDateRequest(setPickedDate), []);
    const phone = mockCompanyInfo.contactPhone;

    return (
        <aside
            id="booking-widget"
            className={cn(
                // Pulled up over the banner on wide layouts only; on narrower screens it follows the content.
                'relative z-10 scroll-mt-24 lg:sticky lg:bottom-4 lg:-mt-[190px]',
                className
            )}
            aria-label="Tour booking"
        >
            <div className="overflow-hidden rounded-xl border bg-card shadow-lg">
                <a href={`tel:${phone.replace(/\s+/g, '')}`} className="flex items-center justify-center gap-2 bg-primary p-4 font-bold text-primary-foreground hover:underline">
                    <Phone className="h-5 w-5" aria-hidden="true" />Call Center: {phone}
                </a>
                <div className="p-4 sm:p-6">
                    <FrontBooking tourData={tour} prefilledDate={pickedDate} />
                </div>
            </div>
        </aside>
    );
}
