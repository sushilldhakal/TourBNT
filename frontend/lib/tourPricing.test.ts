import { getTourPricing } from './tourPricing';
import type { Tour } from '@/types/types';

const tour = (fields: object) => fields as unknown as Tour;
const day = 24 * 60 * 60 * 1000;

describe('getTourPricing', () => {
    it('uses the sale price and works out the percentage', () => {
        expect(getTourPricing(tour({ price: 310, saleEnabled: true, salePrice: 279 }))).toEqual({
            originalPrice: 310, displayPrice: 279, hasDiscount: true, discountPercentage: 10,
        });
    });

    it('shows no discount on a full-price tour, or when the sale price is not lower', () => {
        expect(getTourPricing(tour({ price: 420, saleEnabled: false })).hasDiscount).toBe(false);
        expect(getTourPricing(tour({ price: 420, saleEnabled: true, salePrice: 420 })).hasDiscount).toBe(false);
    });

    it('applies an option discount only while its dates are running', () => {
        const option = (from: number, to: number) => tour({
            price: 150,
            pricingOptionsEnabled: true,
            pricingOptions: [{
                price: 150,
                discount: {
                    discountEnabled: true, percentageOrPrice: true, discountPercentage: 10,
                    discountDateRange: { from: new Date(Date.now() + from * day), to: new Date(Date.now() + to * day) },
                },
            }],
        });
        expect(getTourPricing(option(-1, 1))).toMatchObject({ displayPrice: 135, discountPercentage: 10 });
        expect(getTourPricing(option(-3, -0.5)).hasDiscount).toBe(true); // the last day itself
        expect(getTourPricing(option(-3, -1)).hasDiscount).toBe(false);
    });

    it('takes a fixed discount off the price, and runs it always when it has no dates', () => {
        const discount = { discountEnabled: true, percentageOrPrice: false, discountPrice: 40 };
        const options = [{ category: 'child', price: 100 }, { category: 'adult', price: 480, discount }];
        expect(getTourPricing(tour({ price: 500, pricingOptionsEnabled: true, pricingOptions: options }))).toMatchObject({ originalPrice: 480, displayPrice: 440 });
        // Options that are switched off don't price the tour.
        expect(getTourPricing(tour({ price: 500, pricingOptionsEnabled: false, pricingOptions: options })).displayPrice).toBe(500);
        // The tour's own discount counts too: it is what a traveller is charged.
        expect(getTourPricing(tour({ price: 500, discount }))).toMatchObject({ originalPrice: 500, displayPrice: 460 });
    });
});
