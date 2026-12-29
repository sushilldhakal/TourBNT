import type { ItineraryRole, Tour } from '@tourbnt/shared';
import type { Data, Paged } from '..';
import { toPage } from '..';
import { api } from '../client';
import type { RequestStatus } from './operations';

export interface MyTour {
  id: string;
  title: string;
  code: string | null;
  coverImage: string | null;
  price: number;
  tourStatus: Tour['tourStatus'];
  sellers: string;
  createdAt: string;
  updatedAt: string;
}

type TourRow = Omit<MyTour, 'sellers'> & { author?: { name?: string }[] | { name?: string } | null; pricingOptions?: { price?: number }[] | null };

const get = async <T>(path: string, params?: Record<string, string | number | undefined>, signal?: AbortSignal) => (await api.get<Data<T>>(path, params, signal)).data;

/** The seller's own tours; an admin gets everyone's. Rows are cut down to what the list shows, because lists are kept on the phone. */
export async function getMyTours(page: number, q: string, signal?: AbortSignal) {
  const result = toPage(await api.get<Paged<TourRow>>('/tours/me', { page, limit: 20, q: q || undefined }, signal), page);
  return {
    ...result,
    items: result.items.map((t): MyTour => ({
      id: t.id, title: t.title, code: t.code, coverImage: t.coverImage, price: t.pricingOptions?.[0]?.price || t.price || 0, tourStatus: t.tourStatus,
      sellers: [t.author ?? []].flat().map((a) => a.name).filter(Boolean).join(', '), createdAt: t.createdAt, updatedAt: t.updatedAt,
    })),
  };
}
export const deleteTour = (id: string) => api.delete(`/tours/${id}`);

export const getEditorTour = async (id: string) => (await get<{ tour: Tour }>(`/tours/${id}`)).tour;

function toForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
}
export async function createTour(fields: Record<string, string>): Promise<string> {
  const { data } = await api.post<Data<{ id?: string; tour?: { id: string } }>>('/tours', toForm(fields));
  return (data.tour?.id ?? data.id)!;
}
export const updateTour = (id: string, fields: Record<string, string>) => api.patch(`/tours/${id}`, toForm(fields));

/* What a tour is put together from. */

export interface Named {
  id: string;
  name: string;
  isActive: boolean;
}
export type PlaceChoice = Named & { country?: string | null };
/** A seller's own list carries `_id`, an admin's list `id`. */
type ChoiceRow = { id?: string; _id?: string; name: string; country?: string | null; isActive?: boolean; isApproved?: boolean };
const toChoice = (r: ChoiceRow): PlaceChoice => ({ id: (r.id ?? r._id)!, name: r.name, country: r.country, isActive: r.isActive !== false });

/** An admin chooses from all of them, as with destinations; a seller from their own list. */
export const getCategoryChoices = async (admin: boolean): Promise<Named[]> =>
  (await get<ChoiceRow[]>(admin ? '/global/categories/admin/all' : '/global/categories/user-categories')).filter((r) => !admin || r.isApproved !== false).map(toChoice);
export const getDestinationChoices = async (admin: boolean) =>
  (await get<ChoiceRow[]>(admin ? '/global/destinations/admin/all' : '/global/destinations/user-destinations')).map(toChoice);
export const getDestinationName = async (id: string) => toChoice(await get<ChoiceRow>(`/global/destinations/public/${id}`));

export interface FactChoice {
  id: string;
  name: string;
  field_type: string;
  icon?: string | null;
  value?: unknown;
}
export const getFactChoices = async (userId: string) =>
  (await get<FactChoice[]>(`/facts/user/${userId}`)).map(({ id, name, field_type, icon, value }): FactChoice => ({ id, name, field_type, icon, value }));
export interface FaqChoice {
  id: string;
  question: string;
  answer: string;
}
export const getFaqChoices = async (userId: string) => (await get<FaqChoice[]>(`/faqs/user/${userId}`)).map(({ id, question, answer }): FaqChoice => ({ id, question, answer }));

/** The newest PDFs in the gallery. */
export async function getPdfChoices() {
  const { items } = await api.get<Paged<{ id: string; url: string; secureUrl?: string | null; displayName?: string | null; originalFilename?: string | null }>>('/gallery', { mediaType: 'pdfs', page: 1, limit: 100 });
  return (items ?? []).map((m) => ({ url: m.secureUrl || m.url, name: m.displayName || m.originalFilename || 'PDF' }));
}

/* Businesses for a day of the trip. */

export interface UnitType {
  id: string;
  name: string;
  totalUnits: number;
  defaultTime?: string | null;
}
export const getUnitTypes = (businessId: string) => get<UnitType[]>(`/business-partners/${businessId}/unit-types`);

export interface SupplierRequest {
  /** null while nothing was asked yet. */
  id: string | null;
  tourItineraryPartnerId: string;
  businessPartnerId: string | null;
  partnerName: string;
  role: ItineraryRole;
  serviceDate: string | null;
  serviceTime: string | null;
  headcount: number;
  unitsRequested: number;
  unitType: string | null;
  status: RequestStatus | null;
  counterUnits: number | null;
  counterDate: string | null;
  counterTime?: string | null;
  counterNotes: string | null;
  events: { id: string; fromStatus: string | null; toStatus: string; notes?: string | null; createdAt: string }[];
  withdrewAfterConfirm?: boolean;
}
export const getSupplierRequests = (tourId: string) => get<SupplierRequest[]>(`/tours/${tourId}/logistics-status`);
export const askSupplier = (tourId: string, linkId: string, serviceDate: string) => api.post(`/tours/${tourId}/itinerary-partners/${linkId}/request`, { serviceDate });

export interface OpenSlot {
  linkId: string;
  role: ItineraryRole;
  dayLabel: string;
  unitsRequested: number | null;
  unitType: string | null;
  serviceDate: string | null;
  filled: boolean;
  selectedPartnerName: string | null;
  applications: { id: string; businessName: string; businessType: string; message: string | null; unitsOffered: number | null; status: string }[];
}
export const getOpenSlots = (tourId: string) => get<OpenSlot[]>(`/tours/${tourId}/open-slots`);
export const chooseApplication = (tourId: string, applicationId: string) => api.post(`/tours/${tourId}/open-applications/${applicationId}/select`, {});

/* Presets: saved parts of a tour. */

export type PresetKind = 'tour-template' | 'content' | 'itinerary' | 'pricing' | 'date' | 'pax' | 'discount';
export interface Preset {
  id: string;
  name: string;
  contentType?: string;
  minSize?: number;
  maxSize?: number;
  pricePerPerson?: boolean;
  type?: string;
  value?: number;
  dateRange?: { from?: string; to?: string } | null;
  options?: PresetOption[];
}
export interface PresetOption {
  name?: string;
  category?: string;
  customCategory?: string;
  basePrice?: number;
  paxRange?: { min?: number; max?: number };
  discountEnabled?: boolean;
  discount?: { discountEnabled?: boolean; type?: string; value?: number; dateRange?: { from?: string; to?: string } } | null;
}
const presetPath = (userId: string, kind: PresetKind) => `/users/${userId}/tour-settings/${kind}-presets`;
export const getPresets = async (userId: string, kind: PresetKind) =>
  (await get<Preset[]>(presetPath(userId, kind))).map(({ id, name, contentType, minSize, maxSize, pricePerPerson, type, value, dateRange, options }): Preset =>
    ({ id, name, contentType, minSize, maxSize, pricePerPerson, type, value, dateRange, options }));
export const createPreset = async (userId: string, kind: PresetKind, input: Omit<Preset, 'id'>) => (await api.post<Data<Preset>>(presetPath(userId, kind), input)).data;
/** The preset's content, counted as used. */
export const applyPreset = async <T>(userId: string, kind: PresetKind, id: string) => (await api.post<Data<T>>(`${presetPath(userId, kind)}/${id}/apply`, {})).data;
