import type { PromoCode, PromoCodeInput } from '@tourbnt/shared';
import { type Data, type Paged, toPage } from '..';
import { api } from '../client';
import type { Page } from '../types';
import type { ApplicationStatus } from './common';
import { SITE_URL } from '@/lib/config';

// Destinations and categories: one shared list for the whole site, from which each seller keeps their own.

export type CatalogKind = 'destinations' | 'categories';

export interface CatalogEntry {
  id: string;
  name: string;
  /** An editor document as JSON, or plain text. */
  description: string | null;
  photo: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  reason?: string | null;
  approvalStatus: ApplicationStatus;
  rejectionReason?: string | null;
  /** A seller's own switch; for an admin whether a destination is on for everyone. Categories have none for admins. */
  isActive?: boolean;
  submittedAt?: string | null;
  createdBy?: { id: string; name?: string; email?: string } | null;
}

type Row = Omit<CatalogEntry, 'photo' | 'createdBy'> & {
  _id?: string; coverImage?: string | null; imageUrl?: string | null; coordinates?: { latitude: number | null; longitude: number | null };
  createdBy?: string | CatalogEntry['createdBy'];
};

const toEntry = ({ _id, coverImage, imageUrl, coordinates, createdBy, ...row }: Row): CatalogEntry => ({
  ...row,
  id: row.id ?? _id!,
  photo: coverImage || imageUrl || null,
  latitude: row.latitude ?? coordinates?.latitude,
  longitude: row.longitude ?? coordinates?.longitude,
  createdBy: typeof createdBy === 'string' ? { id: createdBy } : createdBy,
});

/** Everything for an admin, a seller's own list otherwise. Waiting ones come first. */
export async function getCatalog(kind: CatalogKind, admin: boolean): Promise<CatalogEntry[]> {
  const read = async (page: number) => api.get<Paged<Row>>(`/global/${kind}/${admin ? 'admin/all' : `user-${kind}`}`, admin ? { page, limit: 500 } : undefined);
  const first = await read(1);
  const rows = [...(first.data ?? [])];
  for (let page = 2; admin && page <= (first.pagination?.totalPages ?? 1); page++) rows.push(...((await read(page)).data ?? []));
  const waiting = (e: CatalogEntry) => (e.approvalStatus === 'pending' ? 0 : 1);
  return rows.map(toEntry).sort((a, b) => waiting(a) - waiting(b));
}

export interface CatalogInput {
  name: string;
  description: string;
  photo: string;
  reason: string;
  country?: string;
  region?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  isActive?: boolean;
}
const toBody = (kind: CatalogKind, { photo, ...input }: CatalogInput) => ({ ...input, [kind === 'destinations' ? 'coverImage' : 'imageUrl']: photo });
export const addCatalogEntry = (kind: CatalogKind, input: CatalogInput) => api.post(`/global/${kind}`, toBody(kind, input));
export const updateCatalogEntry = (kind: CatalogKind, id: string, input: CatalogInput) => api.patch(`/global/${kind}/${id}`, toBody(kind, input));
export const approveCatalogEntry = (kind: CatalogKind, id: string) => api.put(`/global/${kind}/admin/${id}/approve`);
export const rejectCatalogEntry = (kind: CatalogKind, id: string, reason: string) => api.put(`/global/${kind}/admin/${id}/reject`, { reason });
export const deleteCatalogEntry = (kind: CatalogKind, id: string) => api.delete(`/global/${kind}/admin/${id}`);
export const removeFromMyCatalog = (kind: CatalogKind, id: string) => api.post(`/global/${kind}/${id}/remove-from-list`);
export const toggleMyCatalogEntry = (kind: CatalogKind, id: string) => api.patch(`/global/${kind}/${id}/toggle-active`);

export interface Usage {
  sellerCount: number;
  sellers: { id: string; name: string; email: string }[];
  tourCount: number;
  tours: { id: string; title: string; code: string; sellerNames: string[] }[];
}
export const getUsage = async (kind: CatalogKind, id: string) => (await api.get<Data<Usage>>(`/global/${kind}/admin/${id}/usage`)).data;

/** Approved entries this seller doesn't have yet. */
export async function getAvailable(kind: CatalogKind, search: string, page: number, signal?: AbortSignal): Promise<Page<CatalogEntry>> {
  const found = toPage(await api.get<Paged<Row>>(`/global/${kind}/available`, { search, page, limit: 20 }, signal), page);
  return { ...found, items: found.items.map(toEntry) };
}
export const addToMyCatalog = async (kind: CatalogKind, choice: { ids: string[] } | { all: true; search?: string }) =>
  (await api.post<Data<{ added: number }>>(`/global/${kind}/bulk-add`, choice)).data.added;

export interface PlaceHit {
  label: string;
  name: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
}
/** Looks a place up on OpenStreetMap, through the website. */
export async function searchPlaces(text: string, signal?: AbortSignal): Promise<PlaceHit[]> {
  const response = await fetch(`${SITE_URL}/api/places/search?q=${encodeURIComponent(text)}`, { signal });
  if (!response.ok) throw new Error('The place search is not available right now. Fill in the fields yourself.');
  return response.json();
}

// Facts and questions a seller uses in several tours

export const FACT_TYPES = ['Plain Text', 'Single Select', 'Multi Select'] as const;
export type FactType = (typeof FACT_TYPES)[number];
export interface Fact {
  id: string;
  name: string;
  field_type: FactType;
  value: string[];
  icon?: string | null;
}
export interface Faq {
  id: string;
  question: string;
  answer: string;
}

/** Options are stored as text or as { label, value }, older ones as a JSON string of either. */
function options(value: unknown): string[] {
  if (typeof value === 'string') {
    try {
      return options(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.map((v) => (v && typeof v === 'object' ? (v.label ?? v.value) : v)).filter((v) => v != null && v !== '').map(String) : [];
}
export const getFacts = async (userId: string) =>
  (await api.get<Data<(Omit<Fact, 'value'> & { value: unknown })[]>>(`/facts/user/${userId}`)).data.map((f): Fact => ({ ...f, value: options(f.value) }));
export type FactInput = { name: string; field_type: FactType; value?: string[]; icon?: string };
export const saveFact = (id: string | null, input: FactInput) => (id ? api.patch(`/facts/${id}`, input) : api.post('/facts', input));
export const deleteFacts = (ids: string[]) => api.delete('/facts', { ids });

export const getFaqs = async (userId: string) => (await api.get<Data<Faq[]>>(`/faqs/user/${userId}`)).data;
export const saveFaq = (id: string | null, input: Omit<Faq, 'id'>) => (id ? api.patch(`/faqs/${id}`, input) : api.post('/faqs', input));
export const deleteFaqs = (ids: string[]) => api.delete('/faqs', { ids });

// Presets

export type PresetKind = 'pricing' | 'date' | 'pax' | 'discount' | 'content' | 'itinerary' | 'tour-template';
export interface PresetOption {
  name: string;
  category: 'adult' | 'child' | 'senior' | 'student' | 'custom';
  basePrice?: number;
  discountEnabled: boolean;
  paxRange: { min: number; max: number };
  isActive: boolean;
}
interface PresetBase {
  id: string;
  name: string;
  usageCount?: number;
}
export const LINKS = {
  pricingPresetId: 'Prices', datePresetId: 'Dates', paxPresetId: 'Group size', discountPresetId: 'Discount', itineraryPresetId: 'Itinerary',
  descriptionPresetId: 'Description', includePresetId: 'Included', excludePresetId: 'Not included',
} as const;
export type LinkKey = keyof typeof LINKS;
export interface Presets {
  pricing: PresetBase & { options: PresetOption[] };
  date: PresetBase & { type: 'flexible' | 'fixed' | 'multiple'; config: { defaultDays?: number; defaultNights?: number; defaultCapacity?: number } };
  pax: PresetBase & { minSize: number; maxSize: number; pricePerPerson: boolean; groupSize?: number | null };
  discount: PresetBase & { type: 'percentage' | 'price'; value: number };
  content: PresetBase & { contentType: 'description' | 'include' | 'exclude' | 'outline'; content: unknown };
  itinerary: PresetBase & { days: number; nights: number; itinerary: { day: string; title: string; description?: string; destinationId?: string }[] };
  'tour-template': PresetBase & { description?: string | null; defaultCategoryId?: string | null; defaultDestinationId?: string | null } & { [K in LinkKey]?: string | null };
}
export type Preset = Presets[PresetKind];

const presetPath = (userId: string, kind: PresetKind, id?: string) => `/users/${userId}/tour-settings/${kind}-presets${id ? `/${id}` : ''}`;
export const getPresets = async <K extends PresetKind>(userId: string, kind: K) => (await api.get<Data<Presets[K][]>>(presetPath(userId, kind))).data ?? [];
export const savePreset = (userId: string, kind: PresetKind, id: string | null, input: object) =>
  id ? api.put(presetPath(userId, kind, id), input) : api.post(presetPath(userId, kind), input);
export const copyPreset = (userId: string, kind: PresetKind, id: string) => api.post(`${presetPath(userId, kind, id)}/duplicate`);
export const deletePreset = (userId: string, kind: PresetKind, id: string) => api.delete(presetPath(userId, kind, id));

/** What this seller has switched on, for choosing one. */
export const getMyActive = async (kind: CatalogKind) => {
  const one = kind === 'destinations' ? 'destination' : 'category';
  return (await api.get<Data<{ [key: string]: { id: string; name: string } | undefined }[]>>(`/global/${kind}/seller/enabled`)).data.map((r) => r[one]).filter((e) => !!e);
};

// Reviews

export type ReviewFilter = 'all' | ApplicationStatus;
export interface ManagedReview {
  id: string;
  tourId: string;
  tourTitle?: string;
  tourCode?: string;
  rating: number;
  comment: string;
  status: ApplicationStatus;
  likes: number;
  createdAt: string;
  user?: { id: string; name: string; avatar?: string | null } | null;
  replies: { id: string; comment: string; createdAt: string; user?: { name: string } | null }[];
}
type ReviewList = Paged<ManagedReview> & { counts: Record<ApplicationStatus, number> };
export const getManagedReviews = async (status: ReviewFilter, q: string, page: number, signal?: AbortSignal) =>
  toPage(await api.get<ReviewList>('/reviews/manage', { status, q, page, limit: 10 }, signal), page);
export const getReviewCounts = async (q: string) => (await api.get<ReviewList>('/reviews/manage', { status: 'all', q, page: 1, limit: 1 })).counts;
export const setReviewStatus = (id: string, status: 'approved' | 'rejected') => api.patch(`/reviews/${id}/status`, { status });
export const replyToReview = (id: string, comment: string) => api.post(`/reviews/${id}/replies`, { comment });

// Promo codes

export type { PromoCode, PromoCodeInput };
export const getPromoCodes = async () => (await api.get<Data<PromoCode[]>>('/promo-codes')).data;
export const addPromoCode = async (input: PromoCodeInput) => (await api.post<Data<PromoCode>>('/promo-codes', input)).data;
export const switchPromoCode = (id: string, isActive: boolean) => api.patch(`/promo-codes/${id}`, { isActive });
export const deletePromoCode = (id: string) => api.delete(`/promo-codes/${id}`);
/** The tours a code can be limited to: a seller's own, every tour for an admin. */
export const getPromoTours = async () => toPage(await api.get<Paged<{ id: string; title: string; code?: string | null }>>('/tours/me', { page: 1, limit: 100 }), 1).items;
