import type { Tour } from '@tourbnt/shared';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, changedParts, dayOf, emptyTour, formToFields, newDay, partLine, presetDates, presetDays, presetDiscount, presetOption, presetText, problems, renumber, span, takeSuppliers, tourToForm,
} from './tourForm';

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Walk to base camp' }] }] };
const tour = {
  id: 't1', title: 'Base camp', code: 'BC-1', tourStatus: 'Published', description: JSON.stringify(doc), include: doc, outline: 'Plain text', price: 900, pricePerPerson: true, minSize: 2, maxSize: 12,
  destinationId: 'd1', coverImage: 'https://x/c.jpg', enquiry: true, priceLockDate: '2027-02-27T18:15:00.000Z',
  category: [{ id: 'c1', name: 'Trekking' }], gallery: [{ id: 'g1', image: 'https://x/1.jpg', caption: 'Ridge' }],
  facts: [{ factId: 'f1', name: 'Level', icon: 'fa/FaMountain', field_type: 'Single Select', value: ['Hard'] }], faqs: [{ id: 'q', faqId: 'q1', question: 'Cold?', answer: 'Yes' }],
  itinerary: [{ id: 'day1', day: 'Day 1', title: 'Fly', description: '', destination: 'Lukla', destinationId: 'd9', partners: [{ role: 'guide', businessPartnerId: 'b1', name: 'Pasang', time: '08:00', unitsRequested: 2 }, { role: 'other', name: 'Porter' }] }],
  pricingOptionsEnabled: true,
  pricingOptions: [{ id: 'o1', name: 'Child', category: 'child', price: 500, paxRange: { minPax: 1, maxPax: 4 }, discountEnabled: true, discount: { percentageOrPrice: false, discountPrice: 50 } }],
  discount: { discountEnabled: true, percentageOrPrice: true, discountPercentage: 10, discountDateRange: { from: '2027-01-01T00:00:00.000Z', to: '2027-02-01T00:00:00.000Z' } },
  tourDates: {
    scheduleType: 'multiple', days: 12, nights: 11, isRecurring: false, pricingCategory: ['o1'],
    departures: [{ id: 'dep1', label: 'Spring', dateRange: { from: '2027-03-09T18:15:00.000Z', to: '2027-03-20T18:15:00.000Z' }, capacity: 12, selectedPricingOptions: ['o1'] }],
  },
} as unknown as Tour;

test('saving a tour as it was loaded sends nothing', () => {
  assert.deepEqual(formToFields(tourToForm(tour), tourToForm(tour)), {});
});

test('days are the ones that were meant, in any time zone', () => {
  assert.equal(dayOf('2027-03-09T18:15:00.000Z'), '2027-03-10');
  assert.equal(dayOf('2027-03-10T00:00:00.000Z'), '2027-03-10');
  assert.equal(dayOf('2027-03-10'), '2027-03-10');
  assert.equal(dayOf('soon'), undefined);
  assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  assert.deepEqual(span({ from: '2027-01-10', to: '2027-01-14' }), { days: 5, nights: 4 });
});

test('a change sends only its own part, whole', () => {
  const saved = tourToForm(tour);
  const form = { ...saved, title: 'Everest base camp', itinerary: [...saved.itinerary, { ...newDay(1), title: 'Rest' }] };
  assert.deepEqual(changedParts(form, saved), ['title', 'itinerary']);
  const fields = formToFields(form, saved);
  assert.deepEqual(Object.keys(fields), ['title', 'itinerary']);
  const days = JSON.parse(fields.itinerary);
  assert.deepEqual(days[0], (tour.itinerary as unknown[])[0]);
  assert.equal(days[1].day, 'Day 2');
});

test('prices, discounts and dates in the form the API keeps them', () => {
  const saved = tourToForm(tour);
  const sent = formToFields({ ...saved, pricing: { ...saved.pricing, price: 950, priceLockDate: null }, dates: { ...saved.dates, pricingCategory: [] } }, saved);
  assert.deepEqual(Object.keys(sent), ['dates', 'pricing', 'price', 'minSize', 'maxSize', 'pricingOptions']);
  assert.equal(sent.price, '950');
  const pricing = JSON.parse(sent.pricing);
  assert.equal(pricing.priceLockDate, null);
  assert.deepEqual(pricing.discount.discountDateRange, { from: '2027-01-01T00:00:00.000Z', to: '2027-02-01T00:00:00.000Z' });
  assert.deepEqual(JSON.parse(sent.pricingOptions)[0], {
    id: 'o1', name: 'Child', category: 'child', customCategory: '', price: 500, paxRange: { minPax: 1, maxPax: 4 },
    discount: { discountEnabled: true, percentageOrPrice: false, discountPercentage: 0, discountPrice: 50 },
  });
  const dates = JSON.parse(sent.dates);
  assert.equal(dates.days, 12);
  assert.deepEqual(dates.departures[0], {
    id: 'dep1', label: 'Spring', dateRange: { from: '2027-03-10T00:00:00.000Z', to: '2027-03-21T00:00:00.000Z' }, days: 12, nights: 11, isRecurring: false,
    selectedPricingOptions: ['o1'], pricingCategory: ['o1'], capacity: 12,
  });
});

test('a new tour sends everything the website sends', () => {
  const fields = formToFields({ ...emptyTour(), title: 'New', description: JSON.stringify(doc) }, null);
  assert.deepEqual(Object.keys(fields).sort(), [
    'category', 'code', 'coverImage', 'dates', 'description', 'enquiry', 'excerpt', 'facts', 'faqs', 'gallery', 'itinerary', 'maxSize', 'minSize', 'price', 'pricing', 'pricingOptions', 'title', 'tourStatus',
  ]);
  assert.equal(formToFields({ ...emptyTour(), pricing: { ...emptyTour().pricing, pricePerPerson: false } }, null).groupSize, '1');
});

test('says what is missing before the API does', () => {
  assert.deepEqual(problems(emptyTour()).map((p) => p.part), ['basics', 'texts']);
  assert.deepEqual(problems(tourToForm(tour)), []);
});

test('presets become parts of the form', () => {
  assert.equal(presetText('Guide\nMeals'), JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Guide' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Meals' }] }] }));
  assert.equal(presetText(doc), JSON.stringify(doc));
  assert.equal(presetOption({ name: 'Adult', basePrice: 80 }).price, 80);
  assert.deepEqual(presetOption({ name: 'Adult' }).paxRange, { min: 1, max: 22 });
  assert.equal(presetDiscount(emptyTour().pricing.discount, { type: 'price', value: 20 }).value, 20);
  const dates = presetDates(emptyTour().dates, { type: 'multiple', departures: [{ from: '2027-01-28', to: '2027-02-07' }], recurrence: { enabled: true, pattern: 'weekly' } });
  assert.deepEqual(dates.departures[0].dateRange, { from: '2027-01-28', to: '2027-02-07' });
  assert.equal(dates.recurrencePattern, 'weekly');
  assert.equal(presetDays([{ title: 'Arrival' }, { day: 'Last', title: 'Home' }])[1].day, 'Last');
});

test('a supplier replaced on the server is taken over, own plans stay', () => {
  const saved = tourToForm(tour).itinerary;
  const now = [{ ...saved[0], partners: [{ role: 'guide' as const, businessPartnerId: 'b2', name: 'Dawa' }, saved[0].partners[1]] }];
  assert.equal(takeSuppliers(saved, saved, now)[0].partners[0].name, 'Dawa');
  const planned = [{ ...saved[0], partners: [{ role: 'guide' as const, name: 'My own guide' }] }];
  assert.equal(takeSuppliers(planned, saved, now)[0].partners[0].name, 'My own guide');
});

test('the overview says what each part holds', () => {
  const form = tourToForm(tour);
  assert.equal(partLine('basics', form, 'Khumbu'), 'Published · Khumbu · Trekking');
  assert.equal(partLine('pricing', form), '$900 per person · 2 to 12 people · 10% off · 1 price option');
  assert.equal(partLine('dates', form), '1 departure');
  assert.equal(partLine('itinerary', form), '1 day · 2 suppliers');
  assert.equal(partLine('texts', emptyTour()), 'Not written yet');
});

test('day labels follow the order, but own labels stay', () => {
  const [a, b] = [newDay(0), newDay(1)];
  assert.deepEqual(renumber([a, b], [b, a]).map((d) => [d.id, d.day]), [[b.id, 'Day 1'], [a.id, 'Day 2']]);
  const own = { ...a, day: 'Arrival' };
  assert.deepEqual(renumber([own, b], [b]), [b]);
});
