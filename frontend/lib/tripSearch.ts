import { addMonths, endOfMonth, format, isSameDay, parseISO, startOfMonth } from 'date-fns';
import type { TourListFilters } from '@/lib/api/tours';

/** What the phone search asks: where, when, how long and who. */
export interface Trip {
    destinationId: string;
    keyword: string;
    /** YYYY-MM-DD, or empty. */
    startDate: string;
    endDate: string;
    length: TripLength;
    adults: number;
    children: number;
}

export type TripLength = 'any' | 'short' | 'week' | 'long';

export const TRIP_LENGTHS: { value: TripLength; label: string; minDays?: number; maxDays?: number }[] = [
    { value: 'any', label: 'Any' },
    { value: 'short', label: '1–3 days', maxDays: 3 },
    { value: 'week', label: '4–7 days', minDays: 4, maxDays: 7 },
    { value: 'long', label: '8+ days', minDays: 8 },
];

export const ANY_TRIP: Trip = { destinationId: '', keyword: '', startDate: '', endDate: '', length: 'any', adults: 0, children: 0 };

export const MAX_GUESTS = 30;

const day = (date: Date) => format(date, 'yyyy-MM-dd');

/** The coming months. This one starts today, and is left out in its last days, too late to join most trips. */
export function tripMonths(today: Date, count: number) {
    const first = addMonths(startOfMonth(today), today.getDate() > 24 ? 1 : 0);
    return Array.from({ length: count }, (_, i) => {
        const month = addMonths(first, i);
        return { name: format(month, 'MMMM'), year: format(month, 'yyyy'), startDate: day(month < today ? today : month), endDate: day(endOfMonth(month)) };
    });
}

/** "March 2027" for a whole month, else "10 Feb – 14 Feb". */
export function datesLabel(startDate: string, endDate: string): string {
    if (!startDate && !endDate) return '';
    const [start, end] = [startDate, endDate].map((value) => (value ? parseISO(value) : null));
    const short = (date: Date) => format(date, 'd MMM');
    if (!start) return `Until ${short(end!)}`;
    if (!end) return `From ${short(start)}`;
    const wholeMonth = isSameDay(end, endOfMonth(end)) && format(start, 'yyyy-MM') === format(end, 'yyyy-MM')
        && (start.getDate() === 1 || isSameDay(start, new Date()));
    if (wholeMonth) return format(end, 'MMMM yyyy');
    return isSameDay(start, end) ? short(start) : `${short(start)} – ${short(end)}`;
}

export const whenLabel = (trip: Trip): string =>
    [datesLabel(trip.startDate, trip.endDate), TRIP_LENGTHS.find((l) => l.value === trip.length && l.value !== 'any')?.label].filter(Boolean).join(' · ');

export function whoLabel(guests: number): string {
    return guests ? `${guests} traveller${guests === 1 ? '' : 's'}` : '';
}

export function lengthOf(minDays?: number, maxDays?: number): TripLength {
    return TRIP_LENGTHS.find((l) => l.minDays === minDays && l.maxDays === maxDays)?.value ?? 'any';
}

/** The filters the server applies for this trip. */
export function tripFilters(trip: Trip): TourListFilters {
    const { minDays, maxDays } = TRIP_LENGTHS.find((l) => l.value === trip.length) ?? {};
    return {
        destination: trip.destinationId || undefined,
        keyword: trip.keyword.trim() || undefined,
        startDate: trip.startDate || undefined,
        endDate: trip.endDate || undefined,
        minDays,
        maxDays,
        guests: trip.adults + trip.children || undefined,
    };
}
