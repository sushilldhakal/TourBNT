import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseAdOrder, priceAdOrder } from './ads';

const pricing = { monthlyPrice: 5000, pricePer100Views: 50 };

test('monthly orders cost months × monthly price', () => {
  const order = normaliseAdOrder({ billingModel: 'monthly', durationMonths: '3' });
  assert.deepEqual(order, { billingModel: 'monthly', durationMonths: 3, viewQuota: null });
  assert.equal(priceAdOrder(order as Exclude<typeof order, string>, pricing), 15000);
});

test('per-view orders round views up to the next 100, and the quote matches before normalising', () => {
  const order = normaliseAdOrder({ billingModel: 'per_view', viewQuota: 250 });
  assert.deepEqual(order, { billingModel: 'per_view', durationMonths: 1, viewQuota: 300 });
  assert.equal(priceAdOrder(order as Exclude<typeof order, string>, pricing), 150);
  assert.equal(priceAdOrder({ billingModel: 'per_view', durationMonths: 1, viewQuota: 250 }, pricing), 150);
});

test('invalid orders return a message', () => {
  assert.equal(typeof normaliseAdOrder({ billingModel: 'weekly' }), 'string');
  assert.equal(typeof normaliseAdOrder({ durationMonths: 13 }), 'string');
  assert.equal(typeof normaliseAdOrder({ billingModel: 'per_view', viewQuota: 50 }), 'string');
});
