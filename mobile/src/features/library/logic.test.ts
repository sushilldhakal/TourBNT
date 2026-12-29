import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PromoCode } from '@/api/work/library';
import { cleanCode, type Draft, fromHit, needsReason, NEW_PRESET, placeOf, presetInput, presetProblem, presetSummary, promoInput, promoProblem, promoStatus, tilesFor, toPlace, toWorld } from './logic';

test('a place is named once', () => {
  assert.equal(placeOf({ name: 'Pokhara', city: 'Pokhara', region: 'Gandaki', country: 'Nepal' }), 'Gandaki, Nepal');
  assert.equal(placeOf({ name: 'X', city: null, region: '', country: 'Nepal' }), 'Nepal');
  assert.equal(fromHit({ label: '', name: 'Bandipur', city: 'B', region: 'G', country: 'Nepal', lat: 27.93333333, lng: 84.4 }, 'Mine').name, 'Mine');
});

test('only a seller explains a change to something reviewed', () => {
  assert.deepEqual([needsReason('approved', false), needsReason('rejected', false), needsReason('pending', false), needsReason('approved', true)], [true, true, false, false]);
});

test('the map finds back the place that was tapped, at every zoom', () => {
  for (const zoom of [2, 6, 13, 18]) {
    for (const [lat, lng] of [[28.2, 84.1], [-33.86, 151.2], [64.1, -21.9]]) {
      const at = toWorld(lat, lng, zoom);
      const back = toPlace(at.x, at.y, zoom);
      assert.ok(Math.abs(back.latitude - lat) < 1e-5 && Math.abs(back.longitude - lng) < 1e-5);
    }
  }
  assert.equal(toPlace(-10, 100, 2).longitude > 170, true);
});

test('the tiles cover the whole view', () => {
  const tiles = tilesFor(toWorld(28.2, 84.1, 6), 6, 360, 280);
  assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0 && Math.max(...tiles.map((t) => t.left + 256)) >= 360);
  assert.ok(Math.min(...tiles.map((t) => t.top)) <= 0 && Math.max(...tiles.map((t) => t.top + 256)) >= 280);
});

test('presets say what is missing', () => {
  const named = <T extends object>(d: T) => ({ ...d, name: 'N' });
  assert.equal(presetProblem('discount', NEW_PRESET.discount), 'Give it a name.');
  for (const kind of ['pricing', 'date', 'pax', 'discount', 'content'] as const) assert.equal(presetProblem(kind, named(NEW_PRESET[kind])), null, kind);
  assert.match(presetProblem('discount', named({ ...NEW_PRESET.discount, value: 101 }))!, /at most 100/);
  assert.equal(presetProblem('discount', named({ ...NEW_PRESET.discount, type: 'price', value: 101 }) as Draft<'discount'>), null);
  assert.match(presetProblem('pax', named({ ...NEW_PRESET.pax, minSize: 12 }))!, /at least the smallest/);
  assert.match(presetProblem('itinerary', named(NEW_PRESET.itinerary))!, /title/);
  assert.match(presetProblem('tour-template', named(NEW_PRESET['tour-template']))!, /at least one/);
});

test('an itinerary drops days without a title and keeps what else a day has', () => {
  assert.deepEqual(presetInput('itinerary', { name: ' A ', days: 2, nights: 1, itinerary: [{ day: '', title: ' Go ', destinationId: 'd' }, { day: 'Day 2', title: ' ' }] } as Draft<'itinerary'>), {
    name: 'A', days: 2, nights: 1, itinerary: [{ day: 'Day 1', title: 'Go', destinationId: 'd' }],
  });
});

test('a link taken out of a template is sent as null', () => {
  const sent = presetInput('tour-template', { name: 'T', pricingPresetId: 'p' } as Draft<'tour-template'>) as Record<string, unknown>;
  assert.deepEqual([sent.pricingPresetId, sent.datePresetId], ['p', null]);
});

test('a preset in one line', () => {
  const none = {} as never;
  assert.equal(presetSummary('pricing', NEW_PRESET.pricing, none), 'Adult (1–50)');
  assert.equal(presetSummary('date', { name: '', type: 'multiple', config: {} } as Draft<'date'>, none), 'Several departures');
  assert.equal(presetSummary('pax', { ...NEW_PRESET.pax, pricePerPerson: false, groupSize: 4 }, none), '1–10 people · price per group of 4');
});

const form = { code: 'DASHAIN25', description: ' ', discountType: 'percentage' as const, discountValue: 10, maxDiscountAmount: null, minBookingAmount: null, maxUses: null, starts: '2027-01-01', ends: '2027-01-01', tourIds: [] };
test('a promo code runs for whole days', () => {
  assert.equal(promoProblem(form), null);
  const sent = promoInput(form);
  assert.equal(Date.parse(sent.expiresAt!) - Date.parse(sent.startsAt!), 86_399_000);
  assert.deepEqual([sent.description, sent.tourIds], [null, null]);
  assert.match(promoProblem({ ...form, ends: '2026-12-31' })!, /last day/);
  assert.match(promoProblem({ ...form, code: 'A' })!, /3 to 32/);
  assert.equal(cleanCode('new year 25'), 'NEWYEAR25');
});

test('the status of a promo code', () => {
  const now = Date.parse('2027-01-10T00:00:00Z');
  const p = (x: Partial<PromoCode>) => promoStatus({ isActive: true, expiresAt: null, startsAt: null, maxUses: null, usedCount: 0, ...x }, now).label;
  assert.deepEqual([p({}), p({ isActive: false, expiresAt: '2026-01-01' }), p({ expiresAt: '2026-01-01' }), p({ startsAt: '2027-02-01' }), p({ maxUses: 2, usedCount: 2 })], ['Live', 'Off', 'Expired', 'Scheduled', 'Used up']);
});
