import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Advertisement } from '@tourbnt/shared';
import type { SupplierRequest } from '@/api/work/partners';
import { fileProblem, named } from './files';
import { adDelivery, adPlan, asked, askedUnits, byDeadline, dailySeries, grouped, isFullExplanation, isLink, until } from './logic';

const NOW = Date.parse('2027-01-10T10:00:00Z');
const request = (r: Partial<SupplierRequest>) => ({ id: 'r', status: 'pending', serviceDate: '2027-02-01', headcount: 10, unitsRequested: 5, ...r }) as SupplierRequest;
const ad = (a: Partial<Advertisement>) => ({ approvalStatus: 'approved', isPaid: true, campaignStatus: 'active', billingModel: 'monthly', durationMonths: 1, impressionCount: 0, priceAmount: 5000, currency: 'NPR', ...a }) as Advertisement;

test('prices are grouped the Nepali way', () => {
  assert.deepEqual([0, 999, 1000, 100000, 12345678].map(grouped), ['0', '999', '1,000', '1,00,000', '1,23,45,678']);
  assert.equal(adPlan(ad({ billingModel: 'per_view', viewQuota: 100000, durationMonths: 2 })), '1,00,000 views within 2 months · Rs 5,000');
});

test('the request that runs out first is on top', () => {
  const list = [request({ id: 'late', respondByAt: '2027-01-12T00:00:00Z' }), request({ id: 'none', serviceDate: '2027-01-01' }), request({ id: 'soon', respondByAt: '2027-01-10T12:00:00Z' })];
  assert.deepEqual(byDeadline(list).map((r) => r.id), ['soon', 'late', 'none']);
  assert.equal(until('2027-01-10T15:30:00Z', NOW), 'in 5 h');
  assert.equal(until('2027-01-13T10:00:00Z', NOW), 'in 3 days');
  assert.equal(until('2027-01-10T09:00:00Z', NOW), 'now');
});

test('the number asked for is filled in, or nothing when there is none', () => {
  assert.equal(askedUnits('guide', request({ unitsRequested: 0 })), 10);
  assert.equal(askedUnits('hotel', request({})), 5);
  assert.equal(askedUnits('hotel', request({ unitsRequested: 0 })), null);
  assert.equal(asked('hotel', 'room', request({})), '5 rooms for 10 guests');
  assert.equal(asked('hotel', 'room', request({ unitsRequested: 0 })), '10 guests');
  assert.equal(asked('guide', 'slot', request({ headcount: 1 })), '1 guest');
});

test('an ad runs only when it is approved, paid, started and not used up', () => {
  assert.equal(adDelivery(ad({}), NOW), 'Live');
  assert.equal(adDelivery(ad({ isPaid: false }), NOW), null);
  assert.equal(adDelivery(ad({ startDate: '2027-02-01T00:00:00Z' }), NOW), 'Scheduled');
  assert.equal(adDelivery(ad({ billingModel: 'per_view', viewQuota: 100, impressionCount: 100 }), NOW), 'Ended');
});

test('days without views are zero', () => {
  assert.deepEqual(dailySeries([{ date: '2027-01-09T00:00:00.000Z', impressions: 4, clicks: 1 }], 2, '2027-01-10'), [
    { date: '2027-01-09', views: 4, clicks: 1 }, { date: '2027-01-10', views: 0, clicks: 0 },
  ]);
});

test('explanations and links', () => {
  assert.equal(isFullExplanation('We are full'), false);
  assert.equal(isFullExplanation('word '.repeat(20)), true);
  assert.equal(isFullExplanation('x'.repeat(90)), false);
  assert.equal(isLink('https://shop.example.com/a'), true);
  assert.equal(isLink('javascript:alert(1)'), false);
});

test('chosen files get a name the API accepts', () => {
  const file = (name: string, type: string, size?: number) => ({ uri: 'x', name, type, size });
  assert.equal(named(file('IMG_1.HEIC', 'image/jpeg')).name, 'IMG_1.jpg');
  assert.equal(named(file('scan.JPEG', 'image/jpeg')).name, 'scan.JPEG');
  assert.equal(fileProblem(file('a.pdf', 'application/pdf')), null);
  assert.match(fileProblem(file('a.pdf', 'application/pdf'), ['image/png']) ?? '', /JPG or PNG photo\.$/);
  assert.match(fileProblem(file('big.png', 'image/png', 11 << 20)) ?? '', /10 MB/);
});
