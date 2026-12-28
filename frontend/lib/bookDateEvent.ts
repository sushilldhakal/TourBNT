/**
 * "Book Now" on a departure sits in the tour's Price & Dates tab, while the booking form is in the sidebar.
 * This passes the chosen day between them.
 */
const EVENT = 'tourbnt:book-date';

export function requestBookDate(date: Date) {
    window.dispatchEvent(new CustomEvent<Date>(EVENT, { detail: date }));
}

export function onBookDateRequest(listener: (date: Date) => void): () => void {
    const handler = (event: Event) => listener((event as CustomEvent<Date>).detail);
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
}
