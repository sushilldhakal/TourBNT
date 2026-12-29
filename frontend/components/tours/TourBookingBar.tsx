'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Price } from '@/components/common/Price';
import { ContentContainer } from '@/components/layout/PublicLayoutClient';
import { getTourPricing } from '@/lib/tourPricing';
import type { Tour } from '@/types/types';
import { cn } from '@/lib/utils';

/** Price and "Book now" along the bottom of the screen whenever the booking form isn't on it. Steps aside for the footer. */
export function TourBookingBar({ tour }: { tour: Tour }) {
    const [visible, setVisible] = useState(false);
    const { originalPrice, displayPrice, hasDiscount } = getTourPricing(tour);

    useEffect(() => {
        const form = document.getElementById('booking-widget');
        const footer = document.querySelector('footer');
        if (!form || typeof IntersectionObserver === 'undefined') return;
        const onScreen = new Map<Element, boolean>();
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => onScreen.set(entry.target, entry.isIntersecting));
            // Past the footer is the newsletter drawer, so "below the footer" counts as covered too.
            const pastFooter = !!footer && footer.getBoundingClientRect().top < window.innerHeight;
            setVisible(!onScreen.get(form) && !pastFooter);
        }, { threshold: [0, 0.01] });
        observer.observe(form);
        if (footer) observer.observe(footer);
        return () => observer.disconnect();
    }, []);

    const goToForm = () => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('booking-widget')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    };

    return (
        <div
            inert={!visible}
            className={cn(
                'fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 shadow-[0_-4px_16px_rgba(0,0,0,0.12)] backdrop-blur transition-transform duration-300 motion-reduce:transition-none',
                visible ? 'translate-y-0' : 'translate-y-full',
            )}
        >
            <ContentContainer className="flex items-center justify-between gap-4 px-4 py-3">
                <p className="hidden min-w-0 truncate font-semibold md:block">{tour.title}</p>
                <div className="flex flex-1 items-center justify-between gap-5 md:flex-none">
                    <p className="leading-tight">
                        <span className="block text-sm text-muted-foreground">From {hasDiscount && <s><Price usd={originalPrice} /></s>}</span>
                        <strong className={cn('text-xl', hasDiscount ? 'text-green-700 dark:text-green-400' : 'text-primary')}><Price usd={displayPrice} /></strong>
                        <span className="text-sm text-muted-foreground"> {tour.pricePerPerson === false ? 'per group' : 'per person'}</span>
                    </p>
                    <Button size="lg" onClick={goToForm} className="font-semibold">Book Now</Button>
                </div>
            </ContentContainer>
        </div>
    );
}
