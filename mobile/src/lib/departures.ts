import { addIsoDays, diffIsoDays, parseIsoDate, type TourDates } from '@tourbnt/shared';

export interface Trip {
  /** YYYY-MM-DD, first day. */
  start: string;
  /** YYYY-MM-DD, last day. */
  end: string;
  label?: string;
}

/** What a traveller can book: any first day inside a window, or one of a list of departures. */
export type Schedule = { kind: 'window'; from: string; to: string; days: number } | { kind: 'departures'; trips: Trip[] };

const MAX_REPEATS = 1000;

/** The nth repeat of a day. Months keep the day of the month, or use the last day when the month is shorter. */
function repeatOn(start: string, pattern: string, n: number): string {
  const everyDays = { daily: 1, weekly: 7, biweekly: 14 }[pattern];
  if (everyDays) return addIsoDays(start, n * everyDays);
  const everyMonths = { monthly: 1, quarterly: 3, yearly: 12 }[pattern] ?? 1;
  const [y, m, d] = start.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + n * everyMonths, 0));
  lastDay.setUTCDate(Math.min(d, lastDay.getUTCDate()));
  return lastDay.toISOString().slice(0, 10);
}

interface Repeating {
  isRecurring?: boolean;
  recurrencePattern?: string;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
}

function expand(first: Trip, rule: Repeating, today: string): Trip[] {
  const until = rule.isRecurring && rule.recurrencePattern ? parseIsoDate(rule.recurrenceEndDate) : null;
  if (!until) return first.start >= today ? [first] : [];
  const length = diffIsoDays(first.start, first.end);
  const step = Math.max(1, Math.floor(rule.recurrenceInterval ?? 1));
  const trips: Trip[] = [];
  // Counted only from today on, so a tour that has been repeating for years still shows its next dates.
  for (let n = 0; trips.length < MAX_REPEATS; n += step) {
    const start = repeatOn(first.start, rule.recurrencePattern!, n);
    if (start > until) break;
    if (start >= today) trips.push({ ...first, start, end: addIsoDays(start, length) });
  }
  return trips;
}

/** Every date is a calendar day (YYYY-MM-DD), so the phone's time zone can't move a departure. */
export function getSchedule(dates: TourDates | null | undefined, today: string): Schedule {
  if (!dates) return { kind: 'departures', trips: [] };
  const days = Math.max(1, dates.days ?? 1);
  const range = { from: parseIsoDate(dates.defaultDateRange?.from), to: parseIsoDate(dates.defaultDateRange?.to) };

  if (dates.scheduleType === 'flexible') {
    if (!range.from || !range.to || range.to < today) return { kind: 'departures', trips: [] };
    return { kind: 'window', from: range.from > today ? range.from : today, to: range.to, days };
  }

  const trips: Trip[] = [];
  if (dates.scheduleType === 'fixed' || !dates.departures?.length) {
    if (range.from) trips.push(...expand({ start: range.from, end: range.to ?? addIsoDays(range.from, days - 1) }, dates, today));
  } else {
    for (const departure of dates.departures) {
      const start = parseIsoDate(departure.dateRange?.from);
      if (!start) continue;
      const end = parseIsoDate(departure.dateRange?.to) ?? addIsoDays(start, days - 1);
      trips.push(...expand({ start, end, label: departure.label }, departure, today));
    }
  }
  const seen = new Set<string>();
  return {
    kind: 'departures',
    trips: trips.sort((a, b) => a.start.localeCompare(b.start)).filter((t) => !seen.has(t.start) && seen.add(t.start)),
  };
}

export function canStartOn(schedule: Schedule, day: string): boolean {
  if (schedule.kind === 'window') return day >= schedule.from && day <= schedule.to;
  return schedule.trips.some((t) => t.start === day);
}

export function tripFrom(schedule: Schedule, day: string): Trip {
  if (schedule.kind === 'window') return { start: day, end: addIsoDays(day, schedule.days - 1) };
  return schedule.trips.find((t) => t.start === day) ?? { start: day, end: day };
}

export const firstDay = (schedule: Schedule): string | null =>
  schedule.kind === 'window' ? schedule.from : (schedule.trips[0]?.start ?? null);
export const lastDay = (schedule: Schedule): string | null =>
  schedule.kind === 'window' ? schedule.to : (schedule.trips.at(-1)?.start ?? null);

/** Weeks of a month, Monday first; null pads the first and last week. `month` is YYYY-MM. */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
