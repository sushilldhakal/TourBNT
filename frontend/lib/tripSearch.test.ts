import { ANY_TRIP, datesLabel, lengthOf, tripFilters, tripMonths } from './tripSearch';
import { buildTourSearchUrl } from './tourSearchUrl';

describe('phone trip search', () => {
    it('offers this month from today, then whole months', () => {
        expect(tripMonths(new Date(2026, 11, 31), 1)[0].name).toBe('January');
        const [first, second] = tripMonths(new Date(2026, 11, 10), 2);
        expect(first).toEqual({ name: 'December', year: '2026', startDate: '2026-12-10', endDate: '2026-12-31' });
        expect(second).toEqual({ name: 'January', year: '2027', startDate: '2027-01-01', endDate: '2027-01-31' });
    });

    it('names a whole month, and spells out other dates', () => {
        expect(datesLabel('2027-03-01', '2027-03-31')).toBe('March 2027');
        expect(datesLabel('2027-02-10', '2027-02-14')).toBe('10 Feb – 14 Feb');
        expect(datesLabel('2027-02-10', '2027-02-10')).toBe('10 Feb');
        expect(datesLabel('', '')).toBe('');
    });

    it('sends only what was chosen', () => {
        expect(Object.values(tripFilters(ANY_TRIP)).every((value) => value === undefined)).toBe(true);
        expect(tripFilters({ ...ANY_TRIP, length: 'week', adults: 2, children: 1 })).toMatchObject({ minDays: 4, maxDays: 7, guests: 3 });
    });

    it('survives the trip through the address', () => {
        const url = buildTourSearchUrl({ minDays: 8, guests: 2 });
        expect(url).toBe('/tours?minDays=8&guests=2');
        expect(lengthOf(8, undefined)).toBe('long');
    });
});
