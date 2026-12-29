import { addIsoDays, type AdStats, type Advertisement, parseIsoDate } from '@tourbnt/shared';
import type { SupplierRequest } from '@/api/work/partners';
import type { BusinessType } from '@/lib/access';
import { plural } from '@/lib/format';

interface Kind {
  label: string;
  /** What the capacity part of the workspace is called. */
  tab: string;
  /** Rooms, meals or vehicles that tour operators pick from. */
  units?: { one: string; many: string; total: string; example: string; timed?: boolean };
}
const ROOMS = { one: 'room type', many: 'Room types', total: 'Rooms of this type', example: 'Deluxe' };
export const KINDS: Record<BusinessType, Kind> = {
  hotel: { label: 'Hotel', tab: 'Rooms', units: ROOMS },
  guesthouse: { label: 'Guesthouse', tab: 'Rooms', units: ROOMS },
  restaurant: { label: 'Restaurant', tab: 'Meals', units: { one: 'meal', many: 'Meals', total: 'Seats', example: 'Dinner', timed: true } },
  guide: { label: 'Guide', tab: 'Free time' },
  transport: { label: 'Transport', tab: 'Vehicles', units: { one: 'vehicle type', many: 'Vehicle types', total: 'How many you have', example: 'Toyota Hiace' } },
  advertiser: { label: 'Advertiser', tab: '' },
};

/** 100000 as "1,00,000", the way prices are written in Nepal. */
export const grouped = (n: number) => String(Math.round(n)).replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');
export const price = (amount: number, currency = 'NPR') => `${currency === 'NPR' ? 'Rs' : currency} ${grouped(amount)}`;

/** "in 5 h", or "now" when the moment has passed. */
export function until(value: string, now = Date.now()): string {
  const minutes = Math.ceil((new Date(value).getTime() - now) / 60_000);
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `in ${hours} h` : `in ${plural(Math.floor(hours / 24), 'day')}`;
}
export const isSoon = (value: string, now = Date.now()) => new Date(value).getTime() - now < 12 * 60 * 60_000;

/** The moment a request runs out: an answer is due, or a hold ends. */
export const dueAt = (r: Pick<SupplierRequest, 'status' | 'respondByAt' | 'holdExpiresAt'>) =>
  (r.status === 'pending' ? r.respondByAt : r.status === 'held' ? r.holdExpiresAt : null) ?? null;
/** What runs out first comes first. */
export const byDeadline = <T extends SupplierRequest>(list: T[]): T[] =>
  [...list].sort((a, b) => (dueAt(a) ?? '9').localeCompare(dueAt(b) ?? '9') || a.serviceDate.localeCompare(b.serviceDate));

/** How many to commit when the request is accepted as it is. Null when the operator gave no number of rooms. */
export const askedUnits = (type: BusinessType, r: SupplierRequest) => r.unitsRequested || (type === 'guide' ? r.headcount : 0) || null;
export function asked(type: BusinessType, unit: string, r: SupplierRequest): string {
  const guests = r.headcount ? plural(r.headcount, 'guest') : '';
  return type === 'guide' || !r.unitsRequested ? guests : [plural(r.unitsRequested, unit), guests].filter(Boolean).join(' for ');
}
export const timeRange = (from?: string | null, to?: string | null) => (from ? `${from}${to ? ` – ${to}` : ''}` : '');

/** The same minimum the API uses before a cancelled deal puts the account on hold. */
export const isFullExplanation = (text: string) => text.trim().replace(/\s+/g, ' ').length >= 80 && text.trim().split(/\s+/).length >= 8;

type Plan = Pick<Advertisement, 'billingModel' | 'durationMonths' | 'viewQuota' | 'priceAmount' | 'currency'>;
export const adPlan = (ad: Plan) => {
  const months = plural(ad.durationMonths, 'month');
  return `${ad.billingModel === 'per_view' ? `${grouped(ad.viewQuota ?? 0)} views within ${months}` : `Monthly, ${months}`} · ${price(ad.priceAmount, ad.currency)}`;
};

/** Whether a reviewed and paid ad is running. Null before that. */
export function adDelivery(ad: Advertisement, now = Date.now()): 'Ended' | 'Paused' | 'Scheduled' | 'Live' | 'Draft' | null {
  if (ad.approvalStatus !== 'approved' || !ad.isPaid) return null;
  if (ad.campaignStatus === 'ended' || (ad.billingModel === 'per_view' && ad.viewQuota != null && ad.impressionCount >= ad.viewQuota)) return 'Ended';
  if (ad.campaignStatus === 'paused') return 'Paused';
  if (ad.campaignStatus !== 'active') return 'Draft';
  return ad.startDate && new Date(ad.startDate).getTime() > now ? 'Scheduled' : 'Live';
}

/** One entry per day, oldest first; days without views count as zero. The API counts in UTC days. */
export function dailySeries(daily: AdStats['daily'], days: number, last = new Date().toISOString().slice(0, 10)) {
  const known = new Map(daily.map((d) => [parseIsoDate(d.date), d]));
  return Array.from({ length: days }, (_, i) => {
    const date = addIsoDays(last, i - days + 1);
    return { date, views: known.get(date)?.impressions ?? 0, clicks: known.get(date)?.clicks ?? 0 };
  });
}

export const isLink = (text: string) => /^https?:\/\/[^\s.]+\.\S+$/i.test(text.trim());
/** "WiFi, Pool" as a list. */
export const splitList = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);
