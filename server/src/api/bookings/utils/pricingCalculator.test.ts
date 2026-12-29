import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateBookingPricing } from './pricingCalculator';

type Tour = Parameters<typeof calculateBookingPricing>[0];
const tour = (fields: Partial<Tour>) => ({ pricePerPerson: true, ...fields }) as Tour;
const people = { adults: 2, children: 1, infants: 0 };

describe('calculateBookingPricing', () => {
  it('charges whole cents, and the lines add up to the total', () => {
    const t = tour({ price: 33.33, discount: { discountEnabled: true, percentageOrPrice: true, discountPercentage: 7 } });
    const { adultPrice, childPrice, totalPrice } = calculateBookingPricing(t, people, 'full_payment');
    assert.deepEqual([adultPrice, childPrice, totalPrice], [61.99, 21.7, 83.69]);

    const promo = calculateBookingPricing(t, people, 'full_payment', null, { code: 'TEN', amount: 10.004 });
    assert.deepEqual([promo.totalPrice, promo.promo?.amount, promo.amountDueNow], [73.69, 10, 73.69]);
    assert.equal(Math.round((promo.adultPrice + promo.childPrice) * 100), 7369);
  });

  it('never goes below zero', () => {
    assert.equal(calculateBookingPricing(tour({ price: -50 }), people, 'full_payment').totalPrice, 0);
    const huge = calculateBookingPricing(tour({ price: 10 }), people, 'full_payment', null, { code: 'BIG', amount: 999 });
    assert.deepEqual([huge.totalPrice, huge.amountDueNow, huge.promo?.amount], [0, 0, 27]);
  });

  it('splits a deposit without losing a cent', () => {
    const t = tour({
      price: 100,
      discount: { discountEnabled: true, percentageOrPrice: true, discountPercentage: 10 },
      paymentOptions: { fullPaymentEnabled: false, depositEnabled: true, depositPercentage: 25, payOnArrivalEnabled: false },
    });
    assert.equal(calculateBookingPricing(t, people, 'deposit_percentage').totalPrice, 243);
    const p = calculateBookingPricing(t, people, 'deposit_percentage', null, { code: 'X', amount: 43 });
    assert.deepEqual([p.totalPrice, p.amountDueNow, p.amountDueLater], [200, 50, 150]);
  });

  it('prices a group once and refuses a payment type the tour does not offer', () => {
    const t = tour({ pricePerPerson: false, price: 500, saleEnabled: true, salePrice: 400 });
    assert.equal(calculateBookingPricing(t, people, 'full_payment').totalPrice, 400);
    assert.throws(() => calculateBookingPricing(t, people, 'pay_on_arrival'), { status: 400 });
  });

  it('keeps a discount through its last day', () => {
    const ending = (hoursAgo: number) => tour({
      price: 100,
      discount: { discountEnabled: true, percentageOrPrice: true, discountPercentage: 10, discountDateRange: { to: new Date(Date.now() - hoursAgo * 3_600_000) } },
    });
    const one = { adults: 1, children: 0, infants: 0 };
    assert.equal(calculateBookingPricing(ending(12), one, 'full_payment').totalPrice, 90);
    assert.equal(calculateBookingPricing(ending(25), one, 'full_payment').totalPrice, 100);
  });

  it('takes a fixed discount off each person, and off a group once', () => {
    const discount = { discountEnabled: true, percentageOrPrice: false, discountPrice: 40 };
    const total = (fields: Partial<Tour>) => calculateBookingPricing(tour(fields), people, 'full_payment').totalPrice;
    assert.equal(total({ price: 300, discount }), 702); // 2 x 260, and a child at 70%
    assert.equal(total({ price: 300, discount, pricePerPerson: false }), 260);
    const option = (id: string, category: string, price: number, d?: object) => ({ id, category, price, discount: d });
    assert.equal(total({ pricingOptionsEnabled: true, pricingOptions: [option('a', 'adult', 300, discount)] as Tour['pricingOptions'] }), 780);
    assert.equal(total({ pricingOptionsEnabled: true, pricingOptions: [option('a', 'adult', 300, discount), option('c', 'child', 100)] as Tour['pricingOptions'] }), 620);
  });
});
