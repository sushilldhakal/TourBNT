import { itineraryLabels, joinStopLabels } from './tourUtils';

const labels = (...days: (string | null)[]) => itineraryLabels(days.map((day) => ({ day })));

describe('itinerary numbering', () => {
    it('letters entries that share a day', () => {
        expect(labels('Day 1', 'Day 1 - evening', 'Day 2', 'day 3')).toEqual(['1A', '1B', '2', '3']);
    });

    it('counts on when a label has no usable number', () => {
        expect(labels('', 'Arrival', 'Day 1', 'Day 7')).toEqual(['1', '2', '3', '7']);
        expect(labels('Day 0', 'Day 1', null)).toEqual(['0', '1', '2']);
    });

    it('joins the labels of stops at one spot', () => {
        expect(joinStopLabels(['2', '6'])).toBe('2, 6');
        expect(joinStopLabels(['5', '6'])).toBe('5, 6');
        expect(joinStopLabels(['1', '2', '3', '9'])).toBe('1–3, 9');
        expect(joinStopLabels(['1A', '1B'])).toBe('1A, 1B');
    });
});
