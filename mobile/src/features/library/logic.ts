import type { CatalogEntry, LinkKey, PlaceHit, PresetKind, Presets, PromoCode, PromoCodeInput } from '@/api/work/library';
import { count, money, plural } from '@/lib/format';

/** "Pokhara, Gandaki, Nepal", without what is missing or repeats the name. */
export const placeOf = (e: Pick<CatalogEntry, 'name' | 'city' | 'region' | 'country'>) =>
  [e.city, e.region, e.country].filter((p, i, all) => !!p && p !== e.name && all.indexOf(p) === i).join(', ');

/** A seller explains a change to something that was already reviewed, because it is reviewed again. */
export const needsReason = (status: string | undefined, admin: boolean) => !admin && (status === 'approved' || status === 'rejected');
export const MIN_REASON = 10;

/** What a found place fills in. The name stays when there is one already. */
export const fromHit = (hit: PlaceHit, name: string) => ({
  name: name.trim() ? name : hit.name, city: hit.city, region: hit.region, country: hit.country, latitude: round(hit.lat), longitude: round(hit.lng),
});
const round = (n: number) => Math.round(n * 1e6) / 1e6;

// The map: positions in "world" pixels of the usual web map (256 px tiles), so it can be drawn with plain images.

const TILE = 256;
const MAX_LAT = 85.0511;
export const toWorld = (lat: number, lng: number, zoom: number) => {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
};
export const toPlace = (x: number, y: number, zoom: number) => {
  const size = TILE * 2 ** zoom;
  const turn = ((x / size) % 1 + 1) % 1;
  return { latitude: round((Math.atan(Math.sinh(Math.PI * (1 - (2 * Math.min(size, Math.max(0, y))) / size))) * 180) / Math.PI), longitude: round(turn * 360 - 180) };
};
/** The tiles that cover a view with this centre, and where each one goes. */
export function tilesFor(center: { x: number; y: number }, zoom: number, width: number, height: number) {
  const left = center.x - width / 2;
  const top = center.y - height / 2;
  const n = 2 ** zoom;
  const tiles: { key: string; url: string; left: number; top: number }[] = [];
  for (let x = Math.floor(left / TILE); x * TILE < left + width; x++) {
    for (let y = Math.max(0, Math.floor(top / TILE)); y < n && y * TILE < top + height; y++) {
      tiles.push({ key: `${zoom}/${x}/${y}`, url: `https://tile.openstreetmap.org/${zoom}/${((x % n) + n) % n}/${y}.png`, left: x * TILE - left, top: y * TILE - top });
    }
  }
  return tiles;
}

// Presets

export const PRESET_KINDS: { value: PresetKind; label: string; one: string; text: string }[] = [
  { value: 'pricing', label: 'Prices', one: 'price preset', text: 'Price options such as adult and child, each with the number of travellers it is for.' },
  { value: 'date', label: 'Dates', one: 'date preset', text: 'Any day, one fixed departure, or several departures.' },
  { value: 'pax', label: 'Group size', one: 'group size preset', text: 'The smallest and largest group, priced per person or per group.' },
  { value: 'discount', label: 'Discounts', one: 'discount preset', text: 'A percentage or an amount off the price.' },
  { value: 'content', label: 'Texts', one: 'text preset', text: 'Descriptions, outlines, and lists of what is and is not included.' },
  { value: 'itinerary', label: 'Itineraries', one: 'itinerary preset', text: 'A programme day by day.' },
  { value: 'tour-template', label: 'Tour templates', one: 'tour template', text: 'Several presets together, to fill in most of a new tour at once.' },
];
export const CONTENT_TYPES = { description: 'Description', include: 'Included', exclude: 'Not included', outline: 'Outline' } as const;
export const DATE_TYPES = { flexible: 'Any day', fixed: 'One fixed departure', multiple: 'Several departures' } as const;
export const CATEGORIES = { adult: 'Adult', child: 'Child', senior: 'Senior', student: 'Student', custom: 'Other' } as const;

/** Which kind of preset a tour template link points to; texts are also split by their type. */
export const LINK_KIND: Record<LinkKey, { kind: Exclude<PresetKind, 'tour-template'>; contentType?: keyof typeof CONTENT_TYPES }> = {
  pricingPresetId: { kind: 'pricing' }, datePresetId: { kind: 'date' }, paxPresetId: { kind: 'pax' }, discountPresetId: { kind: 'discount' }, itineraryPresetId: { kind: 'itinerary' },
  descriptionPresetId: { kind: 'content', contentType: 'description' }, includePresetId: { kind: 'content', contentType: 'include' }, excludePresetId: { kind: 'content', contentType: 'exclude' },
};
const LINK_KEYS = Object.keys(LINK_KIND) as LinkKey[];

/** A form keeps numbers that are being typed as null. */
export type Draft<K extends PresetKind> = K extends PresetKind ? Omit<Presets[K], 'id' | 'usageCount'> : never;

export const newOption = (): Presets['pricing']['options'][number] => ({ name: '', category: 'adult', discountEnabled: false, paxRange: { min: 1, max: 50 }, isActive: true });
export const NEW_PRESET: { [K in PresetKind]: Draft<K> } = {
  pricing: { name: '', options: [{ ...newOption(), name: 'Adult' }] },
  date: { name: '', type: 'flexible', config: { defaultDays: 1, defaultNights: 0, defaultCapacity: 10 } },
  pax: { name: '', minSize: 1, maxSize: 10, pricePerPerson: true },
  discount: { name: '', type: 'percentage', value: 10 },
  content: { name: '', contentType: 'description', content: '' },
  itinerary: { name: '', days: 1, nights: 0, itinerary: [{ day: 'Day 1', title: '', description: '' }] },
  'tour-template': { name: '' },
};

/** Dates of older presets may lack a number that the form asks for. */
export const startDraft = (kind: PresetKind, preset: Draft<PresetKind>): Draft<PresetKind> =>
  kind === 'date' ? { ...(preset as Draft<'date'>), config: { ...NEW_PRESET.date.config, ...(preset as Draft<'date'>).config } } : preset;

const whole = (n: number | null | undefined, from: number) => n != null && Number.isInteger(n) && n >= from;

/** What is still wrong with a preset, in words, or null. */
export function presetProblem(kind: PresetKind, draft: Draft<PresetKind>): string | null {
  if (!draft.name.trim()) return 'Give it a name.';
  switch (kind) {
    case 'pricing': {
      const { options } = draft as Draft<'pricing'>;
      if (!options.length) return 'Add at least one option.';
      if (options.some((o) => !o.name.trim())) return 'Give every option a name.';
      return options.some((o) => !whole(o.paxRange?.min, 1) || !whole(o.paxRange?.max, o.paxRange.min)) ? 'The most travellers of an option must be at least the fewest.' : null;
    }
    case 'date': {
      const { type, config } = draft as Draft<'date'>;
      if (type === 'flexible') return whole(config.defaultDays, 1) && whole(config.defaultNights, 0) ? null : 'Fill in the days and nights.';
      return type === 'fixed' || whole(config.defaultCapacity, 1) ? null : 'Fill in the places.';
    }
    case 'pax': {
      const { minSize, maxSize, pricePerPerson, groupSize } = draft as Draft<'pax'>;
      if (!whole(minSize, 1) || !whole(maxSize, 1)) return 'Fill in both sizes.';
      if (minSize > maxSize) return 'The largest group must be at least the smallest.';
      return pricePerPerson || groupSize == null || whole(groupSize, 1) ? null : 'A group has at least 1 person.';
    }
    case 'discount': {
      const { type, value } = draft as Draft<'discount'>;
      if (!(value > 0)) return 'The discount must be more than 0.';
      return type === 'percentage' && value > 100 ? 'A percentage can be at most 100.' : null;
    }
    case 'itinerary': {
      const { days, nights, itinerary } = draft as Draft<'itinerary'>;
      if (!whole(days, 1) || !whole(nights, 0)) return 'Fill in the days and nights.';
      return itinerary.some((d) => d.title.trim()) ? null : 'Give at least one day a title.';
    }
    case 'tour-template':
      return LINK_KEYS.some((k) => (draft as Draft<'tour-template'>)[k]) ? null : 'Choose at least one preset.';
    default:
      return null;
  }
}

/** The preset as it is stored. */
export function presetInput(kind: PresetKind, draft: Draft<PresetKind>): object {
  const name = draft.name.trim();
  if (kind === 'itinerary') {
    const d = draft as Draft<'itinerary'>;
    return { name, days: d.days, nights: d.nights, itinerary: d.itinerary.filter((i) => i.title.trim()).map((i, n) => ({ ...i, day: i.day.trim() || `Day ${n + 1}`, title: i.title.trim() })) };
  }
  if (kind === 'pax') {
    const d = draft as Draft<'pax'>;
    return { name, minSize: d.minSize, maxSize: d.maxSize, pricePerPerson: d.pricePerPerson, groupSize: d.pricePerPerson ? null : d.groupSize };
  }
  if (kind === 'date') {
    const { type, config } = draft as Draft<'date'>;
    return { name, type, config };
  }
  if (kind === 'pricing') return { name, options: (draft as Draft<'pricing'>).options.map((o) => ({ ...o, name: o.name.trim(), basePrice: o.basePrice ?? undefined })) };
  if (kind === 'discount') return { name, type: (draft as Draft<'discount'>).type, value: (draft as Draft<'discount'>).value };
  if (kind === 'content') return { name, contentType: (draft as Draft<'content'>).contentType, content: (draft as Draft<'content'>).content };
  const d = draft as Draft<'tour-template'>;
  // null takes a link away; leaving it out would keep the old one.
  return { name, description: d.description?.trim() ?? '', defaultCategoryId: d.defaultCategoryId ?? null, defaultDestinationId: d.defaultDestinationId ?? null, ...Object.fromEntries(LINK_KEYS.map((k) => [k, d[k] ?? null])) };
}

/** One line about a preset, for its row. */
export function presetSummary(kind: PresetKind, preset: Draft<PresetKind>, links: Record<LinkKey, string>): string {
  switch (kind) {
    case 'pricing':
      return ((preset as Draft<'pricing'>).options ?? []).map((o) => `${o.name || CATEGORIES[o.category]}${o.paxRange ? ` (${o.paxRange.min}–${o.paxRange.max})` : ''}`).join(', ');
    case 'date': {
      const { type, config } = preset as Draft<'date'>;
      if (type === 'flexible') return config?.defaultDays ? `${DATE_TYPES.flexible} · ${plural(config.defaultDays, 'day')}` : DATE_TYPES.flexible;
      return type === 'multiple' && config?.defaultCapacity ? `${DATE_TYPES[type]} · ${plural(config.defaultCapacity, 'place')} each` : type === 'fixed' && config?.defaultCapacity ? `${DATE_TYPES[type]} · ${plural(config.defaultCapacity, 'place')}` : DATE_TYPES[type];
    }
    case 'pax': {
      const d = preset as Draft<'pax'>;
      return `${d.minSize}–${d.maxSize} people · price per ${d.pricePerPerson ? 'person' : d.groupSize ? `group of ${d.groupSize}` : 'group'}`;
    }
    case 'discount': {
      const d = preset as Draft<'discount'>;
      return d.type === 'percentage' ? `${d.value}% off` : `${money(d.value)} off`;
    }
    case 'content':
      return CONTENT_TYPES[(preset as Draft<'content'>).contentType];
    case 'itinerary': {
      const d = preset as Draft<'itinerary'>;
      return `${plural(d.days, 'day')}, ${plural(d.nights, 'night')} · ${plural(d.itinerary?.length ?? 0, 'entry', 'entries')}`;
    }
    default:
      return LINK_KEYS.filter((k) => (preset as Draft<'tour-template'>)[k]).map((k) => links[k]).join(', ');
  }
}

// Promo codes

export function promoStatus(p: Pick<PromoCode, 'isActive' | 'expiresAt' | 'startsAt' | 'maxUses' | 'usedCount'>, now = Date.now()): { label: string; tone: 'good' | 'warn' | 'bad' | 'calm' } {
  if (!p.isActive) return { label: 'Off', tone: 'calm' };
  if (p.expiresAt && Date.parse(p.expiresAt) < now) return { label: 'Expired', tone: 'bad' };
  if (p.startsAt && Date.parse(p.startsAt) > now) return { label: 'Scheduled', tone: 'warn' };
  if (p.maxUses != null && p.usedCount >= p.maxUses) return { label: 'Used up', tone: 'bad' };
  return { label: 'Live', tone: 'good' };
}
export const promoDiscount = (p: PromoCode) =>
  p.discountType === 'percentage' ? `${p.discountValue}% off${p.maxDiscountAmount != null ? ` (at most ${money(p.maxDiscountAmount)})` : ''}` : `${money(p.discountValue)} off`;
export const promoUses = (p: PromoCode) => `${count(p.usedCount)}${p.maxUses != null ? ` of ${count(p.maxUses)}` : ''}`;

export interface PromoForm {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number | null;
  maxDiscountAmount: number | null;
  minBookingAmount: number | null;
  maxUses: number | null;
  /** Calendar days where the seller is. */
  starts: string | null;
  ends: string | null;
  tourIds: string[];
}
export const cleanCode = (text: string) => text.toUpperCase().replace(/\s+/g, '').slice(0, 32);

export function promoProblem(f: PromoForm): string | null {
  if (!/^[A-Z0-9_-]{3,32}$/.test(f.code)) return 'A code has 3 to 32 letters, digits, dashes or underscores.';
  if (!f.discountValue) return 'The discount must be more than 0.';
  if (f.discountType === 'percentage' && f.discountValue > 100) return 'A percentage can be at most 100.';
  return f.starts && f.ends && f.ends < f.starts ? 'The last day must be on or after the first.' : null;
}

/** Whole days in the seller's own time zone, as on the website. */
export const promoInput = (f: PromoForm): PromoCodeInput => ({
  code: f.code, description: f.description.trim() || null, discountType: f.discountType, discountValue: f.discountValue ?? 0,
  maxDiscountAmount: f.discountType === 'percentage' ? f.maxDiscountAmount : null, minBookingAmount: f.minBookingAmount, maxUses: f.maxUses,
  startsAt: f.starts ? new Date(`${f.starts}T00:00:00`).toISOString() : null, expiresAt: f.ends ? new Date(`${f.ends}T23:59:59`).toISOString() : null,
  tourIds: f.tourIds.length ? f.tourIds : null,
});
