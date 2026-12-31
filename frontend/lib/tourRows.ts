import type { HomeTour } from '@/lib/api/home';

export interface TourRow {
    title: string;
    /** The trip type the row shows; none for the last, mixed row. */
    typeId?: string;
    tours: HomeTour[];
}

const MOST_ROWS = 5;

/**
 * The phone home page's rows: one for each trip type with two tours or more, unless most of them are already shown.
 * Tours in none of those rows go in a last one, so every tour is on the page.
 */
export function tourRows(tours: HomeTour[], types: { id: string; name: string }[]): TourRow[] {
    const shown = new Set<string>();
    const rows: TourRow[] = [];
    for (const type of types) {
        const own = tours.filter((tour) => tour.categoryIds?.includes(type.id));
        const fresh = own.filter((tour) => !shown.has(tour.id));
        if (rows.length === MOST_ROWS || own.length < 2 || fresh.length * 2 < own.length) continue;
        rows.push({ title: type.name, typeId: type.id, tours: own });
        own.forEach((tour) => shown.add(tour.id));
    }
    const rest = tours.filter((tour) => !shown.has(tour.id));
    if (rest.length) rows.push({ title: rows.length ? 'More trips' : 'Trips to book now', tours: rest });
    return rows;
}
