'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Calendar, Clock } from 'lucide-react';
import type { Category, Tour } from '@/types/types';
import { Price } from '@/components/common/Price';
import { RatingStars } from '@/components/home/RatingStars';
import { getTourPricing } from '@/lib/tourPricing';
import { getTourDuration, getTourSummary, isPastDay } from '@/lib/tourDisplay';
import { formatCalendarDay } from '@/lib/calendarDay';
import { cn } from '@/lib/utils';

interface TourCardProps {
    tour: Tour;
    viewMode: 'grid' | 'list';
}

/** One tour in a grid or list. The whole card is the link. */
export default function TourCard({ tour, viewMode }: TourCardProps) {
    const list = viewMode === 'list';
    const { originalPrice, displayPrice, hasDiscount, discountPercentage } = getTourPricing(tour);
    const duration = getTourDuration(tour);
    const range = tour.tourDates?.defaultDateRange;
    const from = formatCalendarDay(range?.from, 'd MMM yyyy');
    const to = formatCalendarDay(range?.to, 'd MMM yyyy');
    // Dates that have already passed would only put people off; the tour page has the current departures.
    const datesPassed = isPastDay(range?.to);
    const summary = getTourSummary(tour as { excerpt?: string; description?: unknown });
    const categories = (Array.isArray(tour.category) ? tour.category : [])
        .map((c) => (typeof c === 'string' ? c : (c as Category).name))
        .filter(Boolean);
    const reviewCount = (tour as { approvedReviewCount?: number }).approvedReviewCount ?? tour.reviewCount;

    return (
        <article
            className={cn(
                'group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-lg',
                list && 'md:flex-row',
            )}
        >
            <div className={cn('relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-muted', list && 'md:aspect-auto md:min-h-[230px] md:w-72')}>
                {tour.coverImage && (
                    <Image
                        src={tour.coverImage}
                        alt=""
                        fill
                        sizes={list ? '(max-width: 768px) 100vw, 288px' : '(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 400px'}
                        className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                    />
                )}
                {hasDiscount && (
                    <span className="absolute left-3 top-3 rounded-full bg-green-700 px-2.5 py-1 text-xs font-semibold text-white">-{discountPercentage}% OFF</span>
                )}
                {duration && (
                    <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />{duration}
                    </span>
                )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-4">
                <h3 className="line-clamp-2 text-lg font-semibold leading-snug">
                    <Link href={`/tours/${tour.id}`} className="outline-none transition-colors after:absolute after:inset-0 group-hover:text-primary">{tour.title}</Link>
                </h3>
                {from && to && !datesPassed && (
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{from} – {to}
                    </p>
                )}
                {summary && <p className={cn('text-sm leading-relaxed text-muted-foreground', list ? 'line-clamp-3' : 'line-clamp-2')}>{summary}</p>}
                {categories.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5" aria-label="Tour types">
                        {categories.slice(0, 2).map((name) => (
                            <li key={name} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">{name}</li>
                        ))}
                        {categories.length > 2 && <li className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">+{categories.length - 2}</li>}
                    </ul>
                )}
                <div className="mt-auto pt-1"><RatingStars rating={tour.averageRating} count={reviewCount} /></div>
                {!list && (
                    <div className="flex min-h-16 items-end justify-between gap-2 border-t pt-3">
                        <CardPrice {...{ originalPrice, displayPrice, hasDiscount }} />
                        <MoreInfo />
                    </div>
                )}
            </div>

            {list && (
                <div className="flex shrink-0 items-end justify-between gap-3 border-t p-4 md:w-48 md:flex-col md:items-center md:justify-center md:border-l md:border-t-0 md:text-center">
                    <CardPrice {...{ originalPrice, displayPrice, hasDiscount }} />
                    <MoreInfo />
                </div>
            )}
        </article>
    );
}

function CardPrice({ originalPrice, displayPrice, hasDiscount }: { originalPrice: number; displayPrice: number; hasDiscount: boolean }) {
    return (
        <div className="leading-tight">
            <span className="block text-sm text-muted-foreground">
                From {hasDiscount && <s><Price usd={originalPrice} /></s>}
            </span>
            <strong className={cn('text-xl', hasDiscount ? 'text-green-700 dark:text-green-400' : 'text-primary')}><Price usd={displayPrice} /></strong>
        </div>
    );
}

/** Looks like a button; the card's title link covers it, so there is one link per card. */
function MoreInfo() {
    return (
        <span aria-hidden="true" className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors group-hover:bg-primary/90">
            More info <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </span>
    );
}

/** Placeholder of the same shape while tours load. */
export function TourCardSkeleton() {
    return (
        <div className="overflow-hidden rounded-xl border bg-card" aria-hidden="true">
            <div className="aspect-[16/10] animate-pulse bg-muted" />
            <div className="space-y-3 p-4">
                <div className="h-5 w-3/4 animate-pulse rounded bg-muted" />
                <div className="h-4 w-full animate-pulse rounded bg-muted" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-10 w-full animate-pulse rounded bg-muted" />
            </div>
        </div>
    );
}
