import type { AdPlacementPreview, AdPricing, AdStats, Advertisement, SellerInfo, SellerStatus } from '@tourbnt/shared';
import { type Data, type Paged, toPage } from '..';
import { api } from '../client';
import type { Page, SessionUser } from '../types';
import type { BusinessPartner } from './common';

// Requests from tour operators

export type RequestStatus = 'pending' | 'held' | 'confirmed' | 'countered' | 'declined' | 'expired';
export interface SupplierRequest {
  id: string;
  role: 'transport' | 'accommodation' | 'guide' | 'meals' | 'other';
  serviceDate: string;
  serviceTime?: string | null;
  serviceEndTime?: string | null;
  headcount: number;
  unitsRequested: number;
  unitTypeId?: string | null;
  status: RequestStatus;
  capacityConfirmed?: number | null;
  responseNotes?: string | null;
  holdExpiresAt?: string | null;
  respondByAt?: string | null;
  counterUnits?: number | null;
  counterDate?: string | null;
  counterTime?: string | null;
  counterNotes?: string | null;
  tour: { id: string; title: string };
}
export type Answer = 'hold' | 'confirm' | 'decline' | 'counter';
export interface AnswerDetails {
  units?: number;
  notes?: string;
  counterUnits?: number;
  counterDate?: string;
  counterTime?: string;
}

const at = (business: string) => `/business-partners/${business}`;

export const getRequests = async (business: string, status: RequestStatus, page: number, limit: number, signal?: AbortSignal) =>
  toPage(await api.get<Paged<SupplierRequest>>(`${at(business)}/requests`, { status, page, limit }, signal), page);
export const answerRequest = (business: string, id: string, action: Answer, details: AnswerDetails) =>
  api.patch(`${at(business)}/requests/${id}`, { action, ...details });
export const getAvailable = async (business: string, date: string, unitTypeId?: string | null) =>
  (await api.get<Data<{ available: number }>>(`${at(business)}/capacity/available`, { date, unitTypeId })).data.available;

export interface Withdrawal {
  accountPending: boolean;
  warning: string;
}
export const withdraw = async (business: string, id: string, explanation: string) =>
  (await api.post<Data<Withdrawal>>(`${at(business)}/requests/${id}/withdraw`, { explanation })).data;
export const getWithdrawalStatus = async (business: string) =>
  (await api.get<Data<{ holdReason: string | null; warning: string | null }>>(`${at(business)}/withdrawal-status`)).data;
export const explainWithdrawal = async (business: string, explanation: string) =>
  (await api.post<Data<{ restored: boolean; warning: string }>>(`${at(business)}/withdrawal-evidence`, { explanation })).data;

export interface OpenDate {
  linkId: string;
  tourId: string;
  tourTitle: string;
  role: string;
  dayLabel: string;
  serviceDate: string;
  unitsRequested: number | null;
  unitType: string | null;
  serviceTime: string | null;
  serviceEndTime: string | null;
}
export const getOpenDates = async (business: string) => (await api.get<Data<OpenDate[]>>(`${at(business)}/open-slots`)).data;
export const applyForDate = (business: string, date: OpenDate, message: string) =>
  api.post(`${at(business)}/open-slots/${date.linkId}/apply`, { serviceDate: date.serviceDate, message: message.trim() || undefined });

// Rooms, meals, vehicles and free time

export interface UnitType {
  id: string;
  name: string;
  totalUnits: number;
  /** "19:00": when a restaurant serves this meal. */
  defaultTime?: string | null;
}
export type Channel = 'direct' | 'private' | 'other' | 'maintenance';
export interface InventoryDay {
  date: string;
  total: number;
  blockedByChannel: Partial<Record<Channel, number>>;
  reservedByTourBnt: number;
  occupied: number;
  available: number;
}
export type UnitInput = Pick<UnitType, 'name' | 'totalUnits'> & { defaultTime?: string };

export const getUnits = async (business: string) => (await api.get<Data<UnitType[]>>(`${at(business)}/unit-types`)).data;
export const saveUnit = (business: string, id: string | undefined, input: UnitInput) =>
  id ? api.patch(`${at(business)}/unit-types/${id}`, input) : api.post(`${at(business)}/unit-types`, input);
export const deleteUnit = (business: string, id: string) => api.delete(`${at(business)}/unit-types/${id}`);
export const getInventory = async (business: string, unit: string, from: string, to: string) =>
  (await api.get<Data<InventoryDay[]>>(`${at(business)}/unit-types/${unit}/inventory`, { from, to })).data;
export const setBlock = (business: string, unit: string, date: string, channel: Channel, blockedCount: number) =>
  api.put(`${at(business)}/unit-types/${unit}/blocks/${date}`, { channel, blockedCount });

export interface BusyTime {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  reason?: string | null;
}
export const getBusyTimes = async (business: string) => (await api.get<Data<BusyTime[]>>(`${at(business)}/availability-blocks`)).data;
export const addBusyTime = (business: string, time: Omit<BusyTime, 'id'>) => api.post(`${at(business)}/availability-blocks`, time);
export const deleteBusyTime = (business: string, id: string) => api.delete(`${at(business)}/availability-blocks/${id}`);

export interface Capacity {
  unitLabel: string;
  defaultDailyCapacity: number;
}
export const getCapacity = async (business: string) => (await api.get<Data<Capacity>>(`${at(business)}/capacity`)).data;
export const saveCapacity = (business: string, capacity: Capacity) => api.patch(`${at(business)}/capacity`, capacity);
export const getExceptions = async (business: string) =>
  (await api.get<Data<{ id: string; date: string; capacity: number }[]>>(`${at(business)}/capacity/overrides`)).data;
export const setException = (business: string, date: string, capacity: number) => api.put(`${at(business)}/capacity/overrides/${date}`, { capacity });

// Listing and reviews

export const getBusiness = async (id: string) => (await api.get<Data<BusinessPartner>>(at(id))).data;
export const updateBusiness = async (id: string, form: FormData) => (await api.patch<Data<BusinessPartner>>(at(id), form)).data;
export const applyAsBusiness = (form: FormData) => api.post('/business-partners', form);
interface Named {
  id: string;
  name: string;
}
/** Leave something out to keep it as it is. */
export const setTargeting = async (business: string, change: { categoryIds?: string[]; destinationIds?: string[] }) =>
  (await api.patch<Data<{ categories: Named[]; destinations: Named[] }>>(`${at(business)}/targeting`, change)).data;

export interface BusinessReview {
  id: string;
  rating: number;
  comment: string;
  createdAt?: string;
  user?: { name?: string | null } | null;
  replies?: { id: string; comment: string; user?: { name?: string | null } | null }[];
}
export async function getReviews(business: string, page: number): Promise<Page<BusinessReview>> {
  const { data } = await api.get<Data<{ reviews: BusinessReview[]; pagination: { totalPages: number; totalItems: number } }>>(
    `${at(business)}/reviews`,
    { status: 'approved', page, limit: 10 },
  );
  return { items: data.reviews, page, totalPages: data.pagination.totalPages, totalItems: data.pagination.totalItems };
}
export const replyToReview = (id: string, comment: string) => api.post(`/business-reviews/${id}/replies`, { comment });

export const getPlaces = async () => (await api.get<Data<Named[]>>('/global/destinations/approved')).data;
export const getTourTypes = async () => (await api.get<Data<Named[]>>('/global/categories/approved')).data;
export const suggestPlace = async (place: { name: string; country: string; region: string; city: string; description: string; reason: string; latitude: number; longitude: number }) =>
  (await api.post<Data<Named>>('/global/destinations/submit', place)).data;

// Becoming a tour operator

export type Account = SessionUser & { sellerStatus?: SellerStatus; sellerInfo?: Partial<SellerInfo> | null };
export const getAccount = async () => (await api.get<Data<Account>>('/users/me')).data;
export const applyAsSeller = (form: FormData) => api.patch('/users/me', form);

// Ads

export type AdFilter = 'all' | 'pending' | 'unpaid' | 'active' | 'ended' | 'rejected';
export const getAllAds = async (status: AdFilter, page: number, signal?: AbortSignal) =>
  toPage(await api.get<Paged<Advertisement>>('/ads/admin', { status, page, limit: 20 }, signal), page);
export const getMyAds = async () => (await api.get<Data<Advertisement[]>>('/ads/me')).data;
export const getAd = async (id: string) => (await api.get<Data<Advertisement>>(`/ads/${id}`)).data;
export const createAd = (form: FormData) => api.post('/ads', form);
export const targetAd = (id: string, categoryIds: string[], destinationIds: string[]) => api.patch(`/ads/${id}/targeting`, { categoryIds, destinationIds });
export const switchAd = (id: string, campaignStatus: 'active' | 'paused') => api.patch(`/ads/${id}`, { campaignStatus });
export const getAdStats = async (id: string) => (await api.get<Data<AdStats>>(`/ads/${id}/stats`, { days: 30 })).data;
export const getAdWhere = async (id: string) => (await api.get<Data<AdPlacementPreview>>(`/ads/${id}/where`)).data;
export const approveAd = (id: string) => api.patch(`/ads/${id}/approve`);
export const rejectAd = (id: string, reason: string) => api.patch(`/ads/${id}/reject`, { reason });
export const markAdPaid = (id: string) => api.patch(`/ads/${id}/mark-paid`);
export const getAdPricing = async () => (await api.get<Data<AdPricing>>('/ads/pricing')).data;
export const setAdPricing = (prices: { monthlyPrice: number; pricePer100Views: number }) => api.put('/ads/pricing', prices);
