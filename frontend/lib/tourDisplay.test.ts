import { formatDay, getTourDuration, getTourLocation, getTourSummary } from './tourDisplay';

describe('tour display helpers', () => {
    it('builds the trip length from the schedule when there is no text', () => {
        expect(getTourDuration({ tourDates: { scheduleType: 'fixed', days: 8, nights: 7 } })).toBe('8 days / 7 nights');
        expect(getTourDuration({ tourDates: { scheduleType: 'fixed', days: 1, nights: 0 } })).toBe('1 day');
        expect(getTourDuration({ duration: 'Half day', tourDates: undefined })).toBe('Half day');
        expect(getTourDuration({ tourDates: undefined })).toBeNull();
    });

    it('prefers the excerpt and drops stray markdown headings', () => {
        expect(getTourSummary({ excerpt: 'Short one', description: 'Long one' })).toBe('Short one');
        expect(getTourSummary({ description: '### Explore the park' })).toBe('Explore the park');
    });

    it('formats days and places safely', () => {
        expect(formatDay('2026-10-03T00:00:00Z')).toBe('3 Oct 2026');
        expect(formatDay('nope')).toBe('');
        expect(getTourLocation({ location: { city: 'Sauraha', country: 'Nepal' } })).toBe('Sauraha, Nepal');
        expect(getTourLocation({})).toBe('');
    });
});
