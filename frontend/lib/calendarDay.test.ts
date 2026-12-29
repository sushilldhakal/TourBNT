import { calendarDay, formatCalendarDay, toStoredDay } from './calendarDay';
import { generateDepartureInstances, getBookableDays } from './tourUtils';
import type { TourDates } from '@/types/types';

const text = (value?: string | Date) => formatCalendarDay(value, 'yyyy-MM-dd');

describe('calendar days', () => {
    it('reads a stored day as that day, in any time zone', () => {
        expect(text('2027-01-10T00:00:00.000Z')).toBe('2027-01-10');
        expect(text('2027-01-10')).toBe('2027-01-10');
        // Saved as local midnight in Kathmandu and in Los Angeles.
        expect(text('2027-01-09T18:15:00.000Z')).toBe('2027-01-10');
        expect(text('2027-01-10T08:00:00.000Z')).toBe('2027-01-10');
    });

    it('handles missing and bad values', () => {
        expect(calendarDay(undefined)).toBeUndefined();
        expect(formatCalendarDay('nope', 'yyyy')).toBe('');
    });

    it('stores a picked day as UTC midnight', () => {
        expect(toStoredDay(new Date(2027, 0, 10))).toBe('2027-01-10T00:00:00.000Z');
    });
});

describe('generateDepartureInstances', () => {
    const from = '2027-02-10T00:00:00.000Z';
    const starts = (dates: object) => generateDepartureInstances(dates as TourDates).map((d) => text(d.dateRange.from));

    it('repeats weekly on the same weekday across a clock change, honouring the interval', () => {
        const weekly = { scheduleType: 'multiple', days: 5, departures: [{ dateRange: { from, to: '2027-02-14T00:00:00.000Z' }, isRecurring: true, recurrencePattern: 'weekly', recurrenceEndDate: '2027-04-14T00:00:00.000Z' }] };
        expect(starts(weekly)).toEqual(['2027-02-10', '2027-02-17', '2027-02-24', '2027-03-03', '2027-03-10', '2027-03-17', '2027-03-24', '2027-03-31', '2027-04-07', '2027-04-14']);
        weekly.departures[0] = { ...weekly.departures[0], recurrenceInterval: 4 } as never;
        expect(starts(weekly)).toEqual(['2027-02-10', '2027-03-10', '2027-04-07']);
        expect(text(generateDepartureInstances(weekly as unknown as TourDates)[1].dateRange.to)).toBe('2027-03-14');
    });

    it('still offers the first departure of a repeating tour with no end date', () => {
        expect(starts({ scheduleType: 'fixed', days: 5, isRecurring: true, recurrencePattern: 'weekly', defaultDateRange: { from, to: from } })).toEqual(['2027-02-10']);
    });
});

describe('getBookableDays', () => {
    const today = new Date(2027, 1, 12);

    it('offers every remaining day of a flexible season', () => {
        const season = { scheduleType: 'flexible', defaultDateRange: { from: '2027-02-01T00:00:00.000Z', to: '2027-02-14T00:00:00.000Z' } };
        expect(getBookableDays(season as TourDates, today).map(({ day }) => day.getDate())).toEqual([12, 13, 14]);
        expect(getBookableDays({ scheduleType: 'flexible' } as TourDates, today).length).toBeGreaterThan(365);
        expect(getBookableDays({ scheduleType: 'flexible', defaultDateRange: { from: '2027-01-01', to: '2027-02-01' } } as TourDates, today)).toEqual([]);
    });

    it('drops departures that have left', () => {
        const departures = ['2027-02-11', '2027-02-12', '2027-03-01'].map((from) => ({ dateRange: { from, to: from } }));
        expect(getBookableDays({ scheduleType: 'multiple', departures } as unknown as TourDates, today).map(({ day }) => day.getDate())).toEqual([12, 1]);
    });
});
