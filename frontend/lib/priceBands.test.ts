import { getPriceBands, priceLabel } from './priceBands';

describe('getPriceBands', () => {
    it('only offers bands that contain a tour', () => {
        expect(getPriceBands([150, 250, 780, 2150])).toEqual([
            { value: '0-250', label: 'Up to $250' },
            { value: '500.01-1000', label: '$500 – $1,000' },
            { value: '2000.01-5000', label: '$2,000 – $5,000' },
        ]);
        expect(getPriceBands([])).toEqual([]);
    });

    it('labels a range that came from the search form', () => {
        expect(priceLabel(0, 600)).toBe('Up to $600');
        expect(priceLabel(5000.01, 10000)).toBe('Over $5,000');
    });
});
