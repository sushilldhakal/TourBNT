import { presetDates, presetDays, presetOption, presetTexts } from './tourPresets';

const now = { scheduleType: 'flexible' as const, days: 0, nights: 0, isRecurring: false, pricingCategory: [], departures: [] };

describe('applying presets to a tour', () => {
    it('fills only the text a preset was written for', () => {
        expect(presetTexts({ include: 'Meals', content: 'Meals', contentType: 'include' })).toEqual([['include', 'Meals']]);
        expect(presetTexts({ content: 'Meals' })).toEqual([]);
    });
    it('keeps the place of each day', () => {
        expect(presetDays([{ title: 'Arrive', destinationId: 'ktm' }, { day: 'Rest day' }])).toEqual([
            { day: 'Day 1', title: 'Arrive', description: '', destination: '', destinationId: 'ktm', partners: [] },
            { day: 'Rest day', title: '', description: '', destination: '', partners: [] },
        ]);
    });
    it('reads the price of a tier', () => {
        expect(presetOption({ name: 'Child', category: 'child', basePrice: 40, paxRange: { min: 1, max: 6 } }))
            .toMatchObject({ name: 'Child', category: 'child', price: 40, paxRange: { min: 1, max: 6 }, discount: { discountEnabled: false } });
    });
    it('reads departures stored as plain days', () => {
        const { scheduleType, departures } = presetDates(now, { type: 'multiple', capacity: 8, departures: [{ from: '2027-01-28', to: '2027-02-07' }] });
        expect(scheduleType).toBe('multiple');
        expect(departures[0]).toMatchObject({ label: 'Departure 1', capacity: 8, isRecurring: false });
        expect(departures[0].dateRange?.from.getDate()).toBe(28);
    });
});
