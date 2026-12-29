import { addIsoDays, type EpgDay, type EpgDayIssue, type EpgDeparture, type EpgPartnerService, longDate } from '@tourbnt/shared';
import type { DayChange, DayRole, DaySupplier, SupplierRequest } from '@/api/work/operations';
import { day, plural, today as isoDay } from '@/lib/format';

/** "Mon, 12 Jan 2027" */
export const weekday = (iso: string) => longDate(iso.slice(0, 10)).split(',')[0];
export const dayWithWeekday = (iso: string, withYear = true) => `${weekday(iso).slice(0, 3)}, ${day(iso, withYear)}`;

/** "Monday, 12 Jan 2027" */
export const fullDay = (iso: string) => `${weekday(iso)}, ${day(iso)}`;

/** Some lists send moments the way Postgres writes them ("2026-12-29 09:20:36.58+00"), which phones can't read. */
export function readMoment(value: string | null | undefined): string | null {
  return value ? value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00') : null;
}

/** The calendar day of a moment, in the phone's own time zone. */
export const dayOf = (value: string | null | undefined) => {
  const date = new Date(readMoment(value) ?? NaN);
  return Number.isNaN(date.getTime()) ? '' : day(isoDay(date));
};

/** "3 hours", "2 days": how long until a moment, or null when it has passed. */
export function timeLeft(value: string | null | undefined, now = Date.now()): string | null {
  const minutes = Math.round((new Date(readMoment(value) ?? NaN).getTime() - now) / 60_000);
  if (!(minutes > 0)) return null;
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return plural(Math.round(minutes / 60), 'hour');
  return plural(Math.round(minutes / 60 / 24), 'day');
}

export function whenLabel(daysUntil: number): string {
  if (daysUntil <= 0) return 'Today';
  return daysUntil === 1 ? 'Tomorrow' : `In ${daysUntil} days`;
}

/** "7 Twin Room, 14 people, 07:00": what a supplier is asked for. */
export const askLabel = (r: Pick<SupplierRequest, 'unitsRequested' | 'unitType' | 'headcount' | 'serviceTime'>) =>
  [r.unitsRequested > 0 && `${r.unitsRequested} ${r.unitType || (r.unitsRequested === 1 ? 'unit' : 'units')}`, r.headcount > 0 && plural(r.headcount, 'person', 'people'), r.serviceTime]
    .filter(Boolean).join(', ');

export function counterLabel(r: Pick<SupplierRequest, 'counterUnits' | 'unitType' | 'counterDate' | 'counterNotes'> & { counterTime?: string | null }): string {
  const offer = [
    r.counterUnits != null && `${r.counterUnits} ${r.unitType || (r.counterUnits === 1 ? 'unit' : 'units')}`,
    r.counterDate && `on ${dayWithWeekday(r.counterDate, false)}`,
    r.counterTime && `at ${r.counterTime}`,
  ].filter(Boolean).join(' ');
  return [offer, r.counterNotes && `“${r.counterNotes}”`].filter(Boolean).join('. ');
}

// The timeline

export type Range = 14 | 28 | 42;
/** Today stays near the start, with a little of what just happened. */
export function windowFor(range: Range, today: string) {
  const from = addIsoDays(today, range === 14 ? -1 : -3);
  return { from, to: addIsoDays(from, range - 1) };
}

const ISSUE_ROLE: Record<string, string> = { accommodation: 'Hotel', meals: 'Meals', guide: 'Guide', transport: 'Transport', other: 'Activity' };
const ISSUE_WORD: Record<EpgDayIssue['status'], string> = { declined: 'declined', expired: "didn't reply in time", countered: 'proposed a change', pending: "hasn't replied yet" };
export const issueText = (issue: EpgDayIssue) => [ISSUE_ROLE[issue.role] ?? issue.role, issue.partnerName, ISSUE_WORD[issue.status]].filter(Boolean).join(' ');

/** What a day needs: 'bad' when a supplier is lost, 'warn' while one still has to answer. */
export function dayTone(d: EpgDay): 'bad' | 'warn' | null {
  const statuses: string[] = [...(d.issues ?? []), ...(d.services ?? [])].map((x) => x.status);
  if (statuses.some((s) => s === 'declined' || s === 'expired')) return 'bad';
  return statuses.some((s) => s === 'pending' || s === 'countered') ? 'warn' : null;
}

const UNIT: Record<string, string> = { accommodation: 'room', transport: 'seat' };
/** One line about a request to a business: guests, units, time. */
export function serviceDetail(s: EpgPartnerService): string {
  const units = s.capacityConfirmed ?? s.unitsRequested;
  return [
    s.headcount > 0 && plural(s.headcount, 'guest'),
    units > 0 && s.role !== 'guide' && (s.unitType ? `${units} ${s.unitType}` : plural(units, UNIT[s.role] ?? 'unit')),
    s.serviceTime && (s.serviceEndTime ? `${s.serviceTime}–${s.serviceEndTime}` : s.serviceTime),
    s.counterDate && `offered ${day(s.counterDate, false)}`,
  ].filter(Boolean).join(', ');
}

export function progress(row: Pick<EpgDeparture, 'currentDay' | 'totalDays' | 'startDate' | 'endDate'>, today: string): string {
  if (row.currentDay != null) return `Day ${row.currentDay} of ${row.totalDays}`;
  return row.startDate > today ? `Starts ${day(row.startDate, false)}` : `Finished ${day(row.endDate, false)}`;
}

export interface OnDay {
  row: EpgDeparture;
  day: EpgDay;
}
/** Who is on the road on one date. A business sees the trips that need it first. */
export function agenda(rows: EpgDeparture[], date: string): OnDay[] {
  return rows
    .flatMap((row) => row.days.filter((d) => d.date === date).map((d) => ({ row, day: d })))
    .sort((a, b) => Number(!!b.day.services?.length) - Number(!!a.day.services?.length));
}
/** Per date, how many trips are on the road and the worst thing about them. For a business only the days it is needed count. */
export function dayMarks(rows: EpgDeparture[], partner: boolean) {
  const marks = new Map<string, { count: number; tone: 'bad' | 'warn' | null }>();
  for (const d of rows.flatMap((row) => (row.cancelled ? [] : row.days))) {
    if (partner && !d.services?.length) continue;
    const mark = marks.get(d.date) ?? { count: 0, tone: null };
    const tone = dayTone(d);
    marks.set(d.date, { count: mark.count + 1, tone: mark.tone === 'bad' || tone === 'bad' ? 'bad' : mark.tone ?? tone });
  }
  return marks;
}

// Editing a day

/** The API finds a day by its id, or by its position when it has none. */
export const dayKeyOf = (d: Pick<EpgDay, 'dayId' | 'index'>) => d.dayId ?? `idx:${d.index}`;

export interface SupplierRow extends Omit<DaySupplier, 'role'> {
  key: string;
  role: DayRole;
}
const ROLES: string[] = ['accommodation', 'meals', 'transport', 'guide'] satisfies DayRole[];
export const supplierRows = (partners: DaySupplier[]): SupplierRow[] =>
  partners.filter((p) => ROLES.includes(p.role)).map((p, i) => ({ ...p, role: p.role as DayRole, key: `saved-${i}` }));

/** Added rows where nobody was chosen are left out. */
export const dayChange = (destinationId: string | null, place: string, rows: SupplierRow[]): DayChange => ({
  destinationId,
  place,
  partners: rows.filter((r) => r.businessPartnerId || r.openForAll || r.name).map((r) =>
    r.businessPartnerId ? { role: r.role, businessPartnerId: r.businessPartnerId } : { role: r.role, businessPartnerId: null, name: r.name, openForAll: r.openForAll }),
});
