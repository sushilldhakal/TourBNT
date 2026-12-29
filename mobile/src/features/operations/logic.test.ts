import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EpgDay, EpgDeparture } from '@tourbnt/shared';
import { agenda, askLabel, counterLabel, dayChange, dayMarks, dayTone, issueText, readMoment, serviceDetail, supplierRows, timeLeft, whenLabel, windowFor } from './logic';

const epgDay = (date: string, extra: Partial<EpgDay> = {}): EpgDay => ({
  index: 0, dayNumber: 1, date, title: '', destination: '', accommodation: null, guide: null, transport: null, vehicle: null, activity: null, transportKind: null, ...extra,
});
const service = { requestId: 'r', partnerId: 'p', partnerName: 'Inn', role: 'accommodation', status: 'confirmed', serviceTime: null, serviceEndTime: null, headcount: 1, unitsRequested: 2, capacityConfirmed: null, unitType: null, counterDate: null };
const trip = (id: string, days: EpgDay[], cancelled = false) => ({ id, days, cancelled }) as EpgDeparture;

test('Postgres moments become readable', () => {
  assert.equal(readMoment('2026-12-29 09:20:36.58+00'), '2026-12-29T09:20:36.58+00:00');
  assert.equal(readMoment('2026-12-29T09:20:36.580Z'), '2026-12-29T09:20:36.580Z');
  const now = Date.parse('2026-12-29T09:00:00Z');
  assert.equal(timeLeft('2026-12-29 09:20:00+00', now), '20 min');
  assert.equal(timeLeft('2026-12-31 09:00:00+00', now), '2 days');
  assert.equal(timeLeft('2026-12-29 08:00:00+00', now), null);
  assert.equal(timeLeft(null, now), null);
});

test('what a supplier is asked for, and offers instead', () => {
  assert.equal(whenLabel(0), 'Today');
  assert.equal(whenLabel(3), 'In 3 days');
  assert.equal(askLabel({ unitsRequested: 7, unitType: 'Twin Room', headcount: 14, serviceTime: null }), '7 Twin Room, 14 people');
  assert.equal(counterLabel({ counterUnits: 5, unitType: null, counterDate: '2027-01-12', counterTime: '07:00', counterNotes: 'Full' }), '5 units on Tue, 12 Jan at 07:00. “Full”');
  assert.equal(serviceDetail(service), '1 guest, 2 rooms');
  assert.equal(serviceDetail({ ...service, role: 'guide', serviceTime: '07:00', serviceEndTime: '17:00' }), '1 guest, 07:00–17:00');
  assert.equal(issueText({ role: 'accommodation', partnerName: 'Inn', status: 'declined' }), 'Hotel Inn declined');
});

test('the window starts just before today', () => {
  assert.deepEqual(windowFor(14, '2027-01-01'), { from: '2026-12-31', to: '2027-01-13' });
  assert.deepEqual(windowFor(28, '2027-01-04'), { from: '2027-01-01', to: '2027-01-28' });
});

test('days are marked with their worst problem', () => {
  const lost = epgDay('2027-01-01', { issues: [{ role: 'guide', partnerName: '', status: 'expired' }] });
  const waiting = epgDay('2027-01-01', { issues: [{ role: 'guide', partnerName: '', status: 'pending' }] });
  assert.equal(dayTone(lost), 'bad');
  assert.equal(dayTone(epgDay('2027-01-01')), null);
  const rows = [trip('a', [waiting]), trip('b', [lost]), trip('c', [epgDay('2027-01-01')]), trip('d', [lost], true)];
  assert.deepEqual(dayMarks(rows, false).get('2027-01-01'), { count: 3, tone: 'bad' });
  assert.equal(dayMarks(rows, true).size, 0);
  const needed = trip('e', [epgDay('2027-01-01', { services: [service] })]);
  assert.deepEqual(agenda([...rows, needed], '2027-01-01').map((x) => x.row.id), ['e', 'a', 'b', 'c', 'd']);
});

test('a saved day keeps unlinked suppliers and drops empty rows', () => {
  const rows = supplierRows([
    { role: 'accommodation', name: 'Inn', businessPartnerId: 'p1', openForAll: false, liveRequests: 0, confirmedRequests: 0 },
    { role: 'guide', name: 'My cousin', businessPartnerId: null, openForAll: false, liveRequests: 0, confirmedRequests: 0 },
    { role: 'other', name: 'Raft', businessPartnerId: 'p2', openForAll: false, liveRequests: 0, confirmedRequests: 0 },
  ]);
  assert.equal(rows.length, 2);
  const empty = { ...rows[0], key: 'new', businessPartnerId: null, name: '' };
  assert.deepEqual(dayChange('d', 'Pokhara', [...rows, empty]), {
    destinationId: 'd', place: 'Pokhara',
    partners: [{ role: 'accommodation', businessPartnerId: 'p1' }, { role: 'guide', businessPartnerId: null, name: 'My cousin', openForAll: false }],
  });
});
