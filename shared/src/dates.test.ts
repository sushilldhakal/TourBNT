import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addIsoDays, diffIsoDays, eachIsoDate, localIsoDate, longDate, parseIsoDate } from './dates';

test('longDate names the weekday without depending on the machine timezone', () => {
  assert.equal(longDate('2026-10-07'), 'Wednesday, Oct 7, 2026');
  assert.equal(longDate('2027-01-01'), 'Friday, Jan 1, 2027');
  assert.equal(longDate('2028-02-29'), 'Tuesday, Feb 29, 2028');
});

test('addIsoDays and diffIsoDays cross month, year and leap-day edges', () => {
  assert.equal(addIsoDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addIsoDays('2028-03-01', -1), '2028-02-29');
  assert.equal(diffIsoDays('2026-10-05', '2026-10-07'), 2);
  assert.deepEqual(eachIsoDate('2026-10-30', '2026-11-01'), ['2026-10-30', '2026-10-31', '2026-11-01']);
});

test('parseIsoDate keeps the calendar day and rejects impossible dates', () => {
  assert.equal(parseIsoDate('2026-10-07T23:30:00+05:45'), '2026-10-07');
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate(42), null);
});

test('localIsoDate uses the local calendar day', () => {
  assert.equal(localIsoDate(new Date(2026, 0, 5, 1, 0)), '2026-01-05');
});
