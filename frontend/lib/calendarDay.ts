import { format } from 'date-fns';

const DAY = 86_400_000;

/**
 * Tour and departure dates are calendar days, stored as UTC midnight ("2027-01-10T00:00:00.000Z").
 * `new Date(value)` shows such a day as the 9th anywhere west of Greenwich, so read it with this instead: midnight
 * of that day in the visitor's own time zone. Days saved by the older editor as the seller's local midnight
 * (Kathmandu: 18:15Z the day before) round to the day the seller picked.
 */
export function calendarDay(value?: string | Date | null): Date | undefined {
    const time = value ? new Date(value).getTime() : NaN;
    if (Number.isNaN(time)) return undefined;
    const utc = new Date(Math.round(time / DAY) * DAY);
    return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

/** The moment a stored last day is over: the day itself still counts. */
export const dayEnd = (value: string | Date): Date => new Date(new Date(value).getTime() + DAY);

/** A day picked on a calendar (local midnight) in the stored form. */
export const toStoredDay = (day: Date): string => `${format(day, 'yyyy-MM-dd')}T00:00:00.000Z`;

/** A stored day as text, e.g. formatCalendarDay(booking.departureDate, 'd MMM yyyy'). */
export function formatCalendarDay(value: string | Date | null | undefined, pattern: string): string {
    const day = calendarDay(value);
    return day ? format(day, pattern) : '';
}
