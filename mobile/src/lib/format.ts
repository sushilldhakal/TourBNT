import { parseIsoDate, type Tour, type TourFact } from '@tourbnt/shared';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "$1,250" or "$1,250.50". Written by hand because not every phone ships full Intl data. */
export function money(amount: number | null | undefined, currency = 'USD'): string {
  if (amount == null || !Number.isFinite(amount)) return '–';
  const cents = Math.round(Math.abs(amount) * 100);
  const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const text = cents % 100 ? `${whole}.${String(cents % 100).padStart(2, '0')}` : whole;
  return `${amount < 0 && cents ? '-' : ''}${currency === 'USD' ? '$' : `${currency} `}${text}`;
}

/** "12 Jan 2027" for a calendar date. */
export function day(value: string | null | undefined, withYear = true): string {
  const iso = parseIsoDate(value);
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}

/** "12 – 21 Jan 2027", repeating only what differs. */
export function dayRange(from: string, to: string): string {
  if (from === to) return day(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8, 10))} – ${day(to)}`;
  return `${day(from, from.slice(0, 4) !== to.slice(0, 4))} – ${day(to)}`;
}

export const monthName = (month: string) => `${LONG_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** How long ago a moment was; older than a week shows the date in the phone's own time zone. */
export function ago(value: string | null | undefined, now = Date.now()): string {
  const time = value ? new Date(value).getTime() : NaN;
  if (Number.isNaN(time)) return '';
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))} d`;
  const date = new Date(time);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const people = (p: { adults?: number; children?: number }) =>
  [plural(p.adults ?? 0, 'adult'), p.children ? plural(p.children, 'child', 'children') : ''].filter(Boolean).join(', ');

export function tourLength(tour: { tourDates?: Tour['tourDates'] | null }): string {
  const { days, nights } = tour.tourDates ?? {};
  if (!days || days < 1) return '';
  return nights ? `${plural(days, 'day')}, ${plural(nights, 'night')}` : plural(days, 'day');
}

export function placeName(location: unknown): string {
  if (!location) return '';
  if (typeof location === 'string') return location;
  const l = location as { city?: string; country?: string; name?: string; formatted_address?: string };
  return [l.city, l.country].filter(Boolean).join(', ') || l.name || l.formatted_address || '';
}

export function factValue(fact: TourFact): string {
  const text = (v: unknown): string => {
    if (v && typeof v === 'object') return String((v as { label?: string }).label ?? (v as { value?: string }).value ?? '');
    return v == null ? '' : String(v);
  };
  return Array.isArray(fact.value) ? fact.value.map(text).filter(Boolean).join(', ') : text(fact.value);
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const pad = (n: number) => String(n).padStart(2, '0');
/** Today on this phone's calendar, "2027-01-31". */
export const today = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** "31 Jan 2027, 14:05" for a moment, in the phone's own time zone. */
export function moment(value: string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
/** 12345 as "12,345". */
export const count = (n: number | null | undefined) => String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+$)/g, ',');
/** "seller_application" as "Seller application". */
export const words = (value: string | null | undefined) => {
  const text = (value ?? '').replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
