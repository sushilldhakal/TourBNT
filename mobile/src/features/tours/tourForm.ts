import type { Discount, Itinerary, ItineraryPartner, PricingOption, RecurrencePattern, Tour, TourFact } from '@tourbnt/shared';
import type { PresetOption } from '../../api/work/tours';
import { toPlainText } from '../../lib/richText';

/**
 * The tour editor's form, what it is read from and what it sends. Same rules as the website's editor
 * (frontend/providers/TourProvider.tsx), so both can work on the same tour. Days are 'YYYY-MM-DD', long texts
 * are the stored text.
 */
export interface DayRange {
  from: string;
  to: string;
}
export interface FormDiscount {
  discountEnabled: boolean;
  type: 'percentage' | 'price';
  value: number | null;
  dateRange?: DayRange;
  discountCode?: string;
  description?: string;
}
export type PriceGroup = PricingOption['category'];
export interface FormOption {
  id: string;
  name: string;
  category: PriceGroup;
  customCategory: string;
  price: number | null;
  paxRange: { min: number | null; max: number | null };
  discount: FormDiscount;
}
export interface FormPricing {
  price: number | null;
  pricePerPerson: boolean;
  minSize: number | null;
  maxSize: number | null;
  groupSize?: number;
  pricingOptionsEnabled: boolean;
  pricingOptions: FormOption[];
  discount: FormDiscount;
  priceLockDate: string | null;
  paymentOptions: { fullPaymentEnabled: boolean; depositEnabled: boolean; depositPercentage: number | null; payOnArrivalEnabled: boolean };
}
export interface Repeat {
  isRecurring: boolean;
  recurrencePattern?: RecurrencePattern;
  recurrenceInterval?: number | null;
  recurrenceEndDate?: string;
}
export interface FormDeparture extends Repeat {
  id: string;
  label: string;
  dateRange?: DayRange;
  pricingCategory: string[];
  capacity?: number | null;
}
export type ScheduleType = 'flexible' | 'fixed' | 'multiple';
export interface FormDates extends Repeat {
  scheduleType: ScheduleType;
  days: number | null;
  nights: number | null;
  dateRange?: DayRange;
  pricingCategory: string[];
  departures: FormDeparture[];
}
export type FormPartner = ItineraryPartner & { time?: string; endTime?: string; unitsRequested?: number; unitType?: string; unitTypeId?: string };
export interface FormDay {
  id: string;
  day: string;
  title: string;
  description: string;
  destination: string;
  destinationId?: string;
  date?: string;
  partners: FormPartner[];
}
export interface FormFact {
  factId?: string;
  title: string;
  icon: string;
  field_type: NonNullable<TourFact['field_type']>;
  value: NonNullable<TourFact['value']>;
}
export interface FormFaq {
  faqId?: string;
  question: string;
  answer: string;
}
export interface TourForm {
  title: string;
  code: string;
  excerpt: string;
  tourStatus: Tour['tourStatus'];
  coverImage: string;
  file: string;
  destination: string;
  enquiry: boolean;
  description: string;
  outline: string;
  include: string;
  exclude: string;
  category: { id: string; name: string }[];
  gallery: { image: string; caption?: string }[];
  facts: FormFact[];
  faqs: FormFaq[];
  itinerary: FormDay[];
  dates: FormDates;
  pricing: FormPricing;
}

const DAY = 86_400_000;
const noDiscount = (): FormDiscount => ({ discountEnabled: false, type: 'percentage', value: 0 });
const PAYMENT = { fullPaymentEnabled: true, depositEnabled: false, depositPercentage: 20, payOnArrivalEnabled: false };

export const emptyTour = (): TourForm => ({
  title: '', code: '', excerpt: '', tourStatus: 'Draft', coverImage: '', file: '', destination: '', enquiry: true,
  description: '', outline: '', include: '', exclude: '',
  category: [], gallery: [], facts: [], faqs: [], itinerary: [],
  dates: { scheduleType: 'flexible', days: 0, nights: 0, isRecurring: false, pricingCategory: [], departures: [] },
  pricing: { price: 0, pricePerPerson: true, minSize: 1, maxSize: 10, pricingOptionsEnabled: false, pricingOptions: [], discount: noDiscount(), priceLockDate: null, paymentOptions: { ...PAYMENT } },
});

/** A stored moment as the calendar day that was meant: older tours saved local midnight, a few hours off. */
export function dayOf(value: string | Date | null | undefined): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? undefined : new Date(Math.round(time / DAY) * DAY).toISOString().slice(0, 10);
}
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
/** Both ends count: 10 to 14 January is 5 days and 4 nights. */
export function span({ from, to }: DayRange) {
  const days = Math.abs(Math.round((Date.parse(to) - Date.parse(from)) / DAY)) + 1;
  return { days, nights: days - 1 };
}

const CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const makeCode = () =>
  `BNT-${Date.now().toString(36).toUpperCase().slice(-6)}-${Array.from({ length: 4 }, () => CODE[Math.floor(Math.random() * CODE.length)]).join('')}`;
/** Kept with the item for good: requests to suppliers and prices of departures hang on it. */
export const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

export const newDay = (count: number): FormDay => ({ id: `day_${newId()}`, day: `Day ${count + 1}`, title: '', description: '', destination: '', partners: [] });
export const newOption = (): FormOption => ({ id: newId(), name: '', category: 'adult', customCategory: '', price: 0, paxRange: { min: 1, max: 10 }, discount: noDiscount() });
/** After moving or removing days: "Day 1", "Day 2" follow the new order, unless someone wrote labels of their own. */
export const renumber = (before: FormDay[], after: FormDay[]): FormDay[] =>
  before.every((d, i) => d.day === `Day ${i + 1}`) ? after.map((d, i) => ({ ...d, day: `Day ${i + 1}` })) : after;

export const newDeparture = (today: string): FormDeparture => ({ id: newId(), label: 'New Departure', dateRange: { from: today, to: addDays(today, 7) }, isRecurring: false, pricingCategory: [] });

/* The API's tour as a form. */

function rangeOf(range?: { from?: string | Date; to?: string | Date } | null): DayRange | undefined {
  const from = dayOf(range?.from);
  const to = dayOf(range?.to);
  return from && to ? { from, to } : undefined;
}
const discountOf = (d?: Discount | null, enabled = d?.discountEnabled): FormDiscount => ({
  discountEnabled: !!enabled,
  type: d?.percentageOrPrice ? 'percentage' : 'price',
  value: (d?.percentageOrPrice ? d.discountPercentage : d?.discountPrice) ?? 0,
  dateRange: rangeOf(d?.discountDateRange),
  discountCode: d?.discountCode,
  description: d?.description,
});
/** Long texts come as a document, the JSON text of one, plain text, or in old tours a list of lines (empty when never written). */
const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : Array.isArray(value) ? value.filter((line) => typeof line === 'string').join('\n') : value ? JSON.stringify(value) : '';
const oneOf = <T extends string>(list: readonly T[], value: unknown, otherwise: T): T => (list.includes(value as T) ? (value as T) : otherwise);

export function tourToForm(tour: Tour): TourForm {
  const start = emptyTour();
  const td = tour.tourDates;
  return {
    title: tour.title ?? '',
    code: tour.code ?? '',
    excerpt: tour.excerpt ?? '',
    tourStatus: tour.tourStatus ?? 'Draft',
    coverImage: tour.coverImage ?? '',
    file: tour.file ?? '',
    destination: tour.destinationId ?? '',
    enquiry: tour.enquiry ?? true,
    description: textOf(tour.description),
    outline: textOf(tour.outline),
    include: textOf(tour.include),
    exclude: textOf(tour.exclude),
    category: (tour.category ?? []).map((c) => ({ id: c.id, name: c.name || c.id })),
    gallery: (tour.gallery ?? []).map(({ image, caption }) => ({ image, caption })),
    facts: (tour.facts ?? []).map((f) => ({
      factId: f.factId, title: f.title || f.name || '', icon: f.icon || 'info',
      field_type: oneOf(['Plain Text', 'Single Select', 'Multi Select'] as const, f.field_type, 'Plain Text'), value: f.value ?? '',
    })),
    faqs: (tour.faqs ?? []).map((f) => ({ faqId: f.faqId, question: f.question || '', answer: f.answer || '' })),
    itinerary: (tour.itinerary ?? []).map((d: Itinerary & { destinationId?: string }) => ({
      id: d.id ?? `day_${newId()}`, day: d.day || '', title: d.title || '', description: d.description || '', destination: d.destination || '',
      ...(d.destinationId ? { destinationId: d.destinationId } : {}), ...(d.date ? { date: String(d.date) } : {}), partners: (d.partners ?? []) as FormPartner[],
    })),
    dates: td ? {
      scheduleType: oneOf(['flexible', 'fixed', 'multiple'] as const, td.scheduleType, 'fixed'),
      days: td.days ?? 0,
      nights: td.nights ?? 0,
      dateRange: rangeOf(td.defaultDateRange),
      isRecurring: !!td.isRecurring,
      recurrencePattern: td.recurrencePattern,
      recurrenceInterval: td.recurrenceInterval,
      recurrenceEndDate: dayOf(td.recurrenceEndDate),
      pricingCategory: td.pricingCategory ?? td.selectedPricingOptions ?? [],
      departures: (td.departures ?? []).map((d) => ({
        id: d.id || newId(), label: d.label || 'Departure', dateRange: rangeOf(d.dateRange), isRecurring: !!d.isRecurring,
        recurrencePattern: d.recurrencePattern, recurrenceInterval: d.recurrenceInterval, recurrenceEndDate: dayOf(d.recurrenceEndDate),
        pricingCategory: d.selectedPricingOptions ?? d.pricingCategory ?? [], capacity: d.capacity,
      })),
    } : start.dates,
    pricing: {
      price: tour.price ?? 0,
      pricePerPerson: tour.pricePerPerson ?? true,
      minSize: tour.minSize ?? 1,
      maxSize: tour.maxSize ?? 10,
      groupSize: tour.groupSize ?? undefined,
      pricingOptionsEnabled: tour.pricingOptionsEnabled ?? false,
      pricingOptions: (tour.pricingOptions ?? []).map((o) => ({
        id: o.id || o._id || newId(), name: o.name || '', category: oneOf(PRICE_GROUPS.map((g) => g[0]), o.category, 'adult'), customCategory: o.customCategory || '',
        price: o.price || 0, paxRange: { min: o.paxRange?.minPax ?? 1, max: o.paxRange?.maxPax ?? 22 }, discount: discountOf(o.discount, o.discount?.discountEnabled ?? o.discountEnabled),
      })),
      discount: discountOf(tour.discount),
      priceLockDate: dayOf(tour.priceLockDate) ?? null,
      paymentOptions: tour.paymentOptions ?? start.pricing.paymentOptions,
    },
  };
}

/* The form as the fields of a request. */

const stored = (day?: string | null) => (day ? `${day}T00:00:00.000Z` : undefined);
const storedRange = (range?: DayRange) => (range ? { from: stored(range.from), to: stored(range.to) } : undefined);
const storedDiscount = (d: FormDiscount) => ({
  discountEnabled: d.discountEnabled,
  percentageOrPrice: d.type === 'percentage',
  discountPercentage: d.type === 'percentage' ? d.value || 0 : 0,
  discountPrice: d.type === 'price' ? d.value || 0 : 0,
  ...(d.dateRange ? { dateRange: storedRange(d.dateRange), discountDateRange: storedRange(d.dateRange) } : {}),
  ...(d.discountCode ? { discountCode: d.discountCode } : {}),
  ...(d.description ? { description: d.description } : {}),
});
const storedRepeat = (r: Repeat) => ({
  isRecurring: r.isRecurring, recurrencePattern: r.recurrencePattern, recurrenceInterval: r.recurrenceInterval || undefined, recurrenceEndDate: stored(r.recurrenceEndDate),
});

const WRITERS: { [K in keyof TourForm]: (form: TourForm) => Record<string, string> } = {
  title: (f) => ({ title: f.title }),
  code: (f) => ({ code: f.code }),
  excerpt: (f) => ({ excerpt: f.excerpt }),
  tourStatus: (f) => ({ tourStatus: f.tourStatus }),
  coverImage: (f) => ({ coverImage: f.coverImage }),
  file: (f) => ({ file: f.file }),
  destination: (f) => ({ destination: f.destination }),
  enquiry: (f) => ({ enquiry: String(f.enquiry) }),
  description: (f) => ({ description: f.description }),
  outline: (f) => ({ outline: f.outline }),
  include: (f) => ({ include: f.include }),
  exclude: (f) => ({ exclude: f.exclude }),
  gallery: (f) => ({ gallery: JSON.stringify(f.gallery.map(({ image, caption }) => ({ image, ...(caption ? { caption } : {}) }))) }),
  facts: (f) => ({ facts: JSON.stringify(f.facts.map(({ factId, title, field_type, value, icon }) => ({ factId, title, field_type, value, icon }))) }),
  faqs: (f) => ({ faqs: JSON.stringify(f.faqs) }),
  category: (f) => ({ category: JSON.stringify(f.category.map((c) => ({ categoryId: c.id, categoryName: c.name }))) }),
  itinerary: (f) => ({ itinerary: JSON.stringify(f.itinerary) }),
  dates: ({ dates: d }) => {
    const first = d.departures[0]?.dateRange;
    const length = d.scheduleType === 'fixed' && d.dateRange ? span(d.dateRange) : d.scheduleType === 'multiple' && first ? span(first) : { days: d.days || undefined, nights: d.nights || undefined };
    return {
      dates: JSON.stringify({
        scheduleType: d.scheduleType,
        ...length,
        dateRange: storedRange(d.dateRange),
        ...storedRepeat(d),
        pricingCategory: d.pricingCategory,
        departures: d.departures.map((dep) => ({
          id: dep.id, label: dep.label || 'Departure', dateRange: storedRange(dep.dateRange), ...(dep.dateRange ? span(dep.dateRange) : {}), ...storedRepeat(dep),
          selectedPricingOptions: dep.pricingCategory, pricingCategory: dep.pricingCategory, capacity: dep.capacity || undefined,
        })),
      }),
    };
  },
  pricing: ({ pricing: p }) => ({
    pricing: JSON.stringify({
      pricePerPerson: p.pricePerPerson, pricingOptionsEnabled: p.pricingOptionsEnabled, paymentOptions: { ...p.paymentOptions, depositPercentage: p.paymentOptions.depositPercentage || 1 },
      // null takes the date away.
      discount: storedDiscount(p.discount), priceLockDate: stored(p.priceLockDate) ?? null,
    }),
    price: String(p.price || 0),
    minSize: String(p.minSize || 1),
    maxSize: String(p.maxSize || 10),
    ...(p.pricePerPerson ? {} : { groupSize: String(p.groupSize || 1) }),
    pricingOptions: JSON.stringify(p.pricingOptions.map((o) => ({
      id: o.id, name: o.name, category: o.category, customCategory: o.customCategory, price: o.price || 0,
      paxRange: { minPax: o.paxRange.min || 1, maxPax: o.paxRange.max || 22 }, discount: storedDiscount(o.discount),
    }))),
  }),
};

export const changedParts = (form: TourForm, saved: TourForm) =>
  (Object.keys(WRITERS) as (keyof TourForm)[]).filter((key) => JSON.stringify(form[key]) !== JSON.stringify(saved[key]));

/** Empty, these are not part of a new tour at all. */
const LEFT_OUT = new Set<keyof TourForm>(['file', 'destination', 'description', 'outline', 'include', 'exclude']);
/** The request's fields: for a new tour everything filled in, for an existing one only the parts that changed. */
export function formToFields(form: TourForm, saved: TourForm | null): Record<string, string> {
  const keys = saved ? changedParts(form, saved) : (Object.keys(WRITERS) as (keyof TourForm)[]).filter((key) => form[key] !== '' || !LEFT_OUT.has(key));
  return Object.assign({}, ...keys.map((key) => WRITERS[key](form)));
}

export interface Problem {
  part: PartName;
  text: string;
}
/** What the API would refuse, in words that say what to do. */
export function problems(form: TourForm): Problem[] {
  const list: Problem[] = [];
  if (form.title.trim().length < 3) list.push({ part: 'basics', text: 'Give the tour a title of at least 3 letters.' });
  if (toPlainText(form.description).trim().length < 10) list.push({ part: 'texts', text: 'Write a description of at least 10 letters.' });
  return list;
}

/* Presets into the form. */

export const textDoc = (text: string) => JSON.stringify({
  type: 'doc',
  content: text.split('\n').map((line) => ({ type: 'paragraph', ...(line.trim() ? { content: [{ type: 'text', text: line }] } : {}) })),
});
/** A preset's text: a document as it is, plain lines as paragraphs. */
export function presetText(value: unknown): string {
  const text = textOf(value);
  return !text || /^\s*\{/.test(text) ? text : textDoc(text);
}
const amount = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Presets keep a tier's price as basePrice. */
export const presetOption = (o: PresetOption): FormOption => ({
  ...newOption(),
  name: o.name || '', category: oneOf(PRICE_GROUPS.map((g) => g[0]), o.category, 'adult'), customCategory: o.customCategory || '', price: o.basePrice ?? 0,
  paxRange: { min: o.paxRange?.min || 1, max: o.paxRange?.max || 22 },
  discount: { discountEnabled: !!(o.discountEnabled ?? o.discount?.discountEnabled), type: o.discount?.type === 'price' ? 'price' : 'percentage', value: o.discount?.value || 0, dateRange: rangeOf(o.discount?.dateRange) },
});
export const presetDiscount = (now: FormDiscount, p: { type?: string; value?: number; dateRange?: { from?: string; to?: string } | null }): FormDiscount =>
  ({ ...now, discountEnabled: true, type: p.type === 'price' ? 'price' : 'percentage', value: amount(p.value), dateRange: rangeOf(p.dateRange) });

export interface PresetDates {
  type?: string;
  days?: number;
  nights?: number;
  capacity?: number;
  dateRange?: { from?: string; to?: string };
  departures?: { from?: string; to?: string; label?: string; capacity?: number; dateRange?: { from?: string; to?: string } }[];
  recurrence?: { enabled?: boolean; pattern?: string; interval?: number; endDate?: string };
}
export function presetDates(now: FormDates, p: PresetDates): FormDates {
  const repeats = p.recurrence?.enabled;
  return {
    ...now,
    scheduleType: oneOf(['flexible', 'fixed', 'multiple'] as const, p.type, now.scheduleType),
    days: p.days ?? now.days,
    nights: p.nights ?? now.nights,
    dateRange: rangeOf(p.dateRange) ?? now.dateRange,
    departures: p.departures?.map((d, i) => ({
      id: newId(), label: d.label || `Departure ${i + 1}`, dateRange: rangeOf(d.dateRange ?? d), isRecurring: false, pricingCategory: [], capacity: d.capacity ?? p.capacity,
    })) ?? now.departures,
    ...(repeats ? {
      isRecurring: true, recurrencePattern: oneOf(REPEATS.map((r) => r[0]), p.recurrence?.pattern, 'daily'), recurrenceInterval: p.recurrence?.interval ?? 1, recurrenceEndDate: dayOf(p.recurrence?.endDate),
    } : {}),
  };
}
export const presetDays = (days: { day?: string; title?: string; description?: string; destination?: string; destinationId?: string }[]): FormDay[] =>
  days.map((d, i) => ({ ...newDay(i), ...(d.day ? { day: d.day } : {}), title: d.title ?? '', description: d.description ?? '', destination: d.destination ?? '', ...(d.destinationId ? { destinationId: d.destinationId } : {}) }));

/**
 * Suppliers can be replaced on the server while the form is open. Takes the new ones over, except where this form
 * already plans something else, so the next save doesn't bring the old supplier back.
 */
export const takeSuppliers = (form: FormDay[], saved: FormDay[], now: FormDay[]): FormDay[] =>
  form.map((day) => {
    const before = saved.find((d) => d.id === day.id)?.partners ?? [];
    const after = now.find((d) => d.id === day.id)?.partners ?? [];
    return { ...day, partners: day.partners.map((p) => after[before.findIndex((b) => JSON.stringify(b) === JSON.stringify(p))] ?? p) };
  });

/* Words for the overview. */

export const PRICE_GROUPS: [PriceGroup, string][] = [['adult', 'Adult'], ['child', 'Child'], ['senior', 'Senior'], ['student', 'Student'], ['custom', 'Custom']];
export const REPEATS: [RecurrencePattern, string][] = [['daily', 'Daily'], ['weekly', 'Weekly'], ['biweekly', 'Every two weeks'], ['monthly', 'Monthly'], ['quarterly', 'Every three months'], ['yearly', 'Yearly']];
export type PartName = 'basics' | 'texts' | 'media' | 'pricing' | 'dates' | 'itinerary' | 'included' | 'facts' | 'faqs' | 'suppliers';

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dollars = (n: number | null) => `$${(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: (n ?? 0) % 1 ? 2 : 0 })}`;
export function noPayment({ paymentOptions: p }: FormPricing) {
  return !p.fullPaymentEnabled && !p.depositEnabled && !p.payOnArrivalEnabled;
}

/** One short line per part, so the overview shows what is still missing. */
export function partLine(part: Exclude<PartName, 'suppliers'>, form: TourForm, placeName?: string): string {
  const { pricing: p, dates: d } = form;
  switch (part) {
    case 'basics':
      return [form.tourStatus, placeName || (form.destination ? '' : 'no destination'), form.category.length ? form.category.map((c) => c.name).join(', ') : 'no category'].filter(Boolean).join(' · ');
    case 'texts':
      return toPlainText(form.description).trim() || 'Not written yet';
    case 'media':
      return [form.coverImage ? 'Cover photo' : 'No cover photo', many(form.gallery.length, 'photo'), form.file ? 'PDF' : ''].filter(Boolean).join(' · ');
    case 'pricing':
      return [
        `${dollars(p.price)} per ${p.pricePerPerson ? 'person' : 'group'}`, `${p.minSize ?? 1} to ${p.maxSize ?? 10} people`,
        p.discount.discountEnabled ? (p.discount.type === 'percentage' ? `${p.discount.value ?? 0}% off` : `${dollars(p.discount.value)} off`) : '',
        p.pricingOptionsEnabled ? many(p.pricingOptions.length, 'price option') : '', noPayment(p) ? "can't be booked: no way to pay" : '',
      ].filter(Boolean).join(' · ');
    case 'dates': {
      const repeats = d.isRecurring ? ' · repeats' : '';
      if (d.scheduleType === 'multiple') return many(d.departures.length, 'departure') + repeats;
      if (d.scheduleType === 'fixed') return (d.dateRange ? `Fixed dates · ${many(span(d.dateRange).days, 'day')}` : 'Fixed dates · not chosen yet') + repeats;
      return (d.days ? `Any day · ${many(d.days, 'day')}, ${many(d.nights ?? 0, 'night')}` : 'Any day · length not set') + repeats;
    }
    case 'itinerary': {
      const partners = form.itinerary.reduce((n, day) => n + day.partners.length, 0);
      return form.itinerary.length ? [many(form.itinerary.length, 'day'), partners ? many(partners, 'supplier') : 'no suppliers'].join(' · ') : 'No days yet';
    }
    case 'included':
      return `${toPlainText(form.include).trim() ? 'Included written' : 'Included is empty'} · ${toPlainText(form.exclude).trim() ? 'not included written' : 'not included is empty'}`;
    case 'facts':
      return form.facts.length ? form.facts.map((f) => f.title || 'Untitled').join(', ') : 'No facts yet';
    case 'faqs':
      return form.faqs.length ? many(form.faqs.length, 'question') : 'No questions yet';
  }
}
