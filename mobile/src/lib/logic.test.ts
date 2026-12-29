import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canStartOn, getSchedule, monthGrid, shiftMonth, tripFrom } from './departures';
import { ago, day, dayRange, money, people } from './format';
import { adultOptions, cardPrice, defaultOption, paymentChoices } from './pricing';
import { safeLink, toBlocks, toPlainText } from './richText';

const at = (d: string) => `${d}T00:00:00.000Z`;

test('a flexible tour can start on any day left in its window', () => {
  const s = getSchedule({ scheduleType: 'flexible', days: 4, defaultDateRange: { from: at('2026-11-01'), to: at('2027-02-01') } }, '2027-01-10');
  assert.deepEqual(s, { kind: 'window', from: '2027-01-10', to: '2027-02-01', days: 4 });
  assert.equal(canStartOn(s, '2027-01-09'), false);
  assert.equal(canStartOn(s, '2027-02-01'), true);
  assert.deepEqual(tripFrom(s, '2027-01-30'), { start: '2027-01-30', end: '2027-02-02' });
});

test('a flexible window that has passed has nothing to book', () => {
  const s = getSchedule({ scheduleType: 'flexible', defaultDateRange: { from: at('2025-01-01'), to: at('2025-02-01') } }, '2027-01-10');
  assert.deepEqual(s, { kind: 'departures', trips: [] });
});

test('past departures are dropped and the rest are in order without doubles', () => {
  const dep = (from: string, to: string) => ({ label: 'x', dateRange: { from: at(from), to: at(to) } });
  const s = getSchedule(
    { scheduleType: 'multiple', departures: [dep('2027-03-01', '2027-03-04'), dep('2026-01-01', '2026-01-04'), dep('2027-02-01', '2027-02-04'), dep('2027-02-01', '2027-02-04')] },
    '2027-01-10',
  );
  assert.deepEqual(s.kind === 'departures' && s.trips.map((t) => t.start), ['2027-02-01', '2027-03-01']);
});

test('a tour that has repeated for years still shows its next dates', () => {
  const s = getSchedule(
    { scheduleType: 'fixed', isRecurring: true, recurrencePattern: 'daily', recurrenceEndDate: at('2027-01-12'), defaultDateRange: { from: at('2020-01-01'), to: at('2020-01-02') } },
    '2027-01-10',
  );
  assert.deepEqual(s.kind === 'departures' && s.trips.map((t) => [t.start, t.end]), [
    ['2027-01-10', '2027-01-11'], ['2027-01-11', '2027-01-12'], ['2027-01-12', '2027-01-13'],
  ]);
});

test('monthly repeats from the 31st use the last day of short months', () => {
  const s = getSchedule(
    { scheduleType: 'fixed', isRecurring: true, recurrencePattern: 'monthly', recurrenceEndDate: at('2027-05-31'), defaultDateRange: { from: at('2027-01-31'), to: at('2027-01-31') } },
    '2027-01-01',
  );
  assert.deepEqual(s.kind === 'departures' && s.trips.map((t) => t.start), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
});

test('month grid starts on Monday', () => {
  const grid = monthGrid('2027-02');
  assert.equal(grid[0][0], '2027-02-01');
  assert.equal(grid.length, 4);
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

const none = { discountEnabled: false };
const option = (id: string, category: 'adult' | 'child' | 'student' | 'custom', price: number, discount: object = none) => ({ id, name: id, category, price, discount });
const base = { price: 300, saleEnabled: false, salePrice: undefined, pricingOptionsEnabled: false, pricingOptions: [], discount: none };
const now = new Date('2027-01-10');

test('card price follows the rules the API charges by', () => {
  assert.deepEqual(cardPrice(base, now), { price: 300, was: null });
  assert.deepEqual(cardPrice({ ...base, saleEnabled: true, salePrice: 250 }, now), { price: 250, was: 300 });
  // Options win over the sale price.
  const options = { ...base, saleEnabled: true, salePrice: 250, pricingOptionsEnabled: true, pricingOptions: [option('c', 'child', 100), option('a', 'adult', 390)] };
  assert.deepEqual(cardPrice(options, now), { price: 390, was: null });
  const running = { discountEnabled: true, percentageOrPrice: false, discountPrice: 30, discountDateRange: { from: at('2027-01-01'), to: at('2027-02-01') } };
  assert.deepEqual(cardPrice({ ...base, discount: running }, now), { price: 270, was: 300 });
  assert.deepEqual(cardPrice({ ...base, discount: running }, new Date('2027-02-01T20:00:00Z')), { price: 270, was: 300 }); // the last day counts
  assert.deepEqual(cardPrice({ ...base, discount: running }, new Date('2027-03-01')), { price: 300, was: null });
});

test('a tour without an adult option still has one to book, never the child one', () => {
  const tour = { pricingOptionsEnabled: true, pricingOptions: [option('kid', 'child', 1), option('shared', 'custom', 500), option('s', 'student', 400)] };
  assert.equal(defaultOption(adultOptions(tour))?.id, 'shared');
});

test('payment choices', () => {
  assert.deepEqual(paymentChoices({}).map((c) => c.value), ['full_payment']);
  const paymentOptions = { fullPaymentEnabled: false, depositEnabled: true, depositPercentage: 25, payOnArrivalEnabled: true };
  assert.deepEqual(paymentChoices({ paymentOptions }).map((c) => c.value), ['deposit_percentage', 'pay_on_arrival']);
});

test('formatting', () => {
  assert.equal(money(1234567), '$1,234,567');
  assert.equal(money(1250.5), '$1,250.50');
  assert.equal(money(0.999), '$1');
  assert.equal(money(undefined), '–');
  assert.equal(day('2027-01-05T00:00:00.000Z'), '5 Jan 2027');
  assert.equal(dayRange('2027-01-12', '2027-01-21'), '12 – 21 Jan 2027');
  assert.equal(dayRange('2026-12-30', '2027-01-02'), '30 Dec 2026 – 2 Jan 2027');
  assert.equal(people({ adults: 1, children: 2 }), '1 adult, 2 children');
  assert.equal(ago(new Date(0).toISOString(), 3 * 3_600_000), '3 h');
});

test('rich text: document, HTML, list, broken', () => {
  const doc = JSON.stringify({ type: 'doc', content: [
    { type: 'heading', content: [{ type: 'text', text: 'Hi' }] },
    { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] }] },
  ] });
  assert.deepEqual(toBlocks(doc).map((b) => b.type), ['heading', 'item']);
  assert.equal((toBlocks(doc)[1] as { spans: { href?: string }[] }).spans[0].href, undefined);
  assert.equal(toPlainText('<p>Fish &amp; chips</p><script>bad()</script><ul><li>a</li></ul>'), 'Fish & chips a');
  assert.equal(toBlocks(['a', '', 'b']).length, 2);
  assert.deepEqual(toBlocks('{not json'), []);
  assert.equal(safeLink('https://x.y'), 'https://x.y');
});
