import { format, isValid, parseISO } from 'date-fns';
import { richToPlainText } from '@/lib/seo';
import type { Tour } from '@/types/types';

/** "8 days / 7 nights", from the tour's own text or its schedule. */
export function getTourDuration(tour: Pick<Tour, 'tourDates'> & { duration?: string | number | null }): string | null {
    if (typeof tour.duration === 'string' && tour.duration) return tour.duration;
    const { days = typeof tour.duration === 'number' ? tour.duration : undefined, nights } = tour.tourDates ?? {};
    if (!days || days < 1) return null;
    const label = `${days} day${days === 1 ? '' : 's'}`;
    return nights ? `${label} / ${nights} night${nights === 1 ? '' : 's'}` : label;
}

/** Same calendar text on the server and in the browser; toLocaleDateString() follows the machine and breaks hydration. */
export function formatDay(value?: string | null): string {
    if (!value) return '';
    const date = parseISO(value.slice(0, 10));
    return isValid(date) ? format(date, 'd MMM yyyy') : '';
}

/** Whether a day is over, everywhere in the world. */
export function isPastDay(value?: string | null, now = Date.now()): boolean {
    const time = value ? new Date(value).getTime() : NaN;
    return time < now - 2 * 86_400_000;
}

/** One plain sentence or two for a card: the seller's excerpt, else the start of the description. */
export function getTourSummary(tour: { excerpt?: string | null; description?: unknown }, maxLength = 170): string {
    const clean = (value: unknown) => richToPlainText(value, 2000).replace(/#{2,}\s*/g, '').trim();
    const text = clean(tour.excerpt) || clean(tour.description);
    return richToPlainText(text, maxLength);
}

/** Where the tour is, as "City, Country". */
export function getTourLocation(tour: { location?: unknown }): string {
    const location = tour.location as string | { city?: string; country?: string; name?: string; formatted_address?: string } | null | undefined;
    if (!location) return '';
    if (typeof location === 'string') return location;
    return [location.city, location.country].filter(Boolean).join(', ') || location.name || location.formatted_address || '';
}
