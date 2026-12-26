import assert from 'node:assert/strict';
import { it } from 'node:test';
import { forTraveller } from './travellerView';

it('hides commission and seller notes from the traveller, keeps the rest', () => {
  const booking = { id: 'b1', status: 'pending', pricing: { totalPrice: 100 }, commissionRate: 10, commissionAmount: 10, sellerEarning: 90, notes: 'difficult guest' };
  assert.deepEqual(forTraveller(booking), { id: 'b1', status: 'pending', pricing: { totalPrice: 100 } });
});
