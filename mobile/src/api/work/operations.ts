import type { EpgProjection, EpgScope, EpgStatusFilter } from '@tourbnt/shared';
import { type Data, type Paged, toPage } from '..';
import { api } from '../client';
import type { Booking, BookingStatus, Invoice, Page, Participants, PaymentStatus, PaymentType } from '../types';
import type { BusinessPartner } from './common';

// Bookings on the tours this person manages (admins: all of them).

export interface ManagedBooking extends Booking {
  isGuestBooking: boolean;
  bookingDate: string;
  travelers?: { type?: string; fullName?: string; nationality?: string | null }[] | null;
  paymentMethod?: string | null;
  transactionId?: string | null;
  promoCode?: string | null;
  commissionRate?: number | null;
  commissionAmount?: number | null;
  sellerEarning?: number | null;
  notes?: string | null;
}
export interface BookingStat {
  _id: BookingStatus;
  count: number;
  totalRevenue: number;
  paidRevenue: number;
}
export interface FullInvoice extends Omit<Invoice, 'seller'> {
  status: BookingStatus;
  paymentType: PaymentType;
  paymentMethod: string | null;
  transactionId: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  participants: Participants;
  seller: (NonNullable<Invoice['seller']> & { registrationNumber: string | null }) | null;
  depositPercentage: number | null;
  amountDueNow: number;
  amountDueLater: number;
}

const only = (value: string) => (value === 'all' ? undefined : value);

export const getBookings = async (page: number, filters: { status: string; paymentStatus: string; q: string }, signal?: AbortSignal): Promise<Page<ManagedBooking>> =>
  toPage(await api.get<Paged<ManagedBooking>>('/bookings', { q: filters.q, status: only(filters.status), paymentStatus: only(filters.paymentStatus), page, limit: 20 }, signal), page);
export const getBookingStats = async () => (await api.get<Data<BookingStat[]>>('/bookings/stats')).data;
export const getManagedBooking = async (id: string) => (await api.get<Data<ManagedBooking>>(`/bookings/${id}`)).data;
export const getFullInvoice = async (id: string) => (await api.get<Data<FullInvoice>>(`/bookings/${id}/invoice`)).data;
export const setBookingStatus = (id: string, status: BookingStatus) => api.patch(`/bookings/${id}/status`, { status });
export const setPaymentStatus = (id: string, paymentStatus: PaymentStatus, paidAmount?: number) => api.patch(`/bookings/${id}/payment`, { paymentStatus, paidAmount });

// The operations board.

export type RequestStatus = 'pending' | 'held' | 'confirmed' | 'countered' | 'declined' | 'expired';
export type RequestRole = 'transport' | 'accommodation' | 'guide' | 'meals' | 'other';

export interface SupplierRequest {
  id: string;
  tourId: string;
  tourTitle: string;
  tourCode: string | null;
  partnerName: string;
  partnerType: string;
  role: RequestRole;
  serviceDate: string;
  serviceTime: string | null;
  headcount: number;
  unitsRequested: number;
  unitType: string | null;
  status: RequestStatus;
  responseNotes: string | null;
  counterUnits: number | null;
  counterDate: string | null;
  counterNotes: string | null;
  holdExpiresAt: string | null;
  respondByAt: string | null;
}
export interface OverviewRequest extends SupplierRequest {
  capacityConfirmed: number | null;
}
export interface AttentionItem extends SupplierRequest {
  tourDestinationId: string | null;
  tourItineraryPartnerId: string;
  businessPartnerId: string;
  partnerPhone: string | null;
  partnerEmail: string | null;
  counterTime: string | null;
  daysUntil: number;
  bookedTravellers: number;
}
export interface UpcomingTrip {
  id: string;
  tourId: string;
  title: string;
  code: string;
  destination: string | null;
  departure: string;
  bookings: number;
  pax: number;
  revenue: number;
  confirmedBookings: number;
  requestsTotal: number;
  requestsConfirmed: number;
  requestsProblem: number;
}
export interface Supplier {
  id: string;
  name: string;
  type: string;
  city: string | null;
  email: string | null;
  phone: string | null;
  totalUnits: number;
  unitLabel: string;
  openRequests: number;
  confirmedRequests: number;
  problemRequests: number;
}
export interface OperationsSummary {
  activeTrips: number;
  partnerCounts: { hotels: number; restaurants: number; guides: number; vehicles: number };
  alerts: { missingConfirmations: number; hotelUnavailable: number; transportMissing: number; guidesCancelled: number; bookingsConfirmed: number };
}
export type Counts = Record<string, number>;

const LIMIT = 20;
export const getAttention = async (page: number, filters: { status: string; tourId: string; q: string }, signal?: AbortSignal) =>
  toPage(await api.get<Paged<AttentionItem>>('/operations/attention', { q: filters.q, status: only(filters.status), tourId: only(filters.tourId), page, limit: LIMIT }, signal), page);
/** What the board's filters show; it doesn't depend on the filters themselves. */
export const getAttentionCounts = () =>
  api.get<{ counts: Counts; within7Days: number; tours: { id: string; title: string; code: string | null }[] }>('/operations/attention', { page: 1, limit: 1 });
export const getOperationsSummary = async () => (await api.get<Data<OperationsSummary>>('/operations/summary')).data;
export const getRequests = async (page: number, filters: { status: string; role: string; q: string }, signal?: AbortSignal) =>
  toPage(await api.get<Paged<OverviewRequest>>('/operations/requests', { q: filters.q, status: only(filters.status), role: only(filters.role), page, limit: LIMIT }, signal), page);
export const getRequestCounts = async () => (await api.get<{ counts: Counts }>('/operations/requests', { page: 1, limit: 1 })).counts;
export async function getTrips(page: number, q: string, signal?: AbortSignal): Promise<Page<UpcomingTrip>> {
  const result = toPage(await api.get<Paged<Omit<UpcomingTrip, 'id'>>>('/operations/trips', { q, page, limit: LIMIT }, signal), page);
  return { ...result, items: result.items.map((t) => ({ ...t, id: `${t.tourId}-${t.departure}` })) };
}
export const getSuppliers = async (page: number, filters: { type: string; q: string }, signal?: AbortSignal) =>
  toPage(await api.get<Paged<Supplier>>('/operations/suppliers', { q: filters.q, type: only(filters.type), page, limit: LIMIT }, signal), page);
export const getSupplierCounts = async () => (await api.get<{ counts: Counts }>('/operations/suppliers', { page: 1, limit: 1 })).counts;

export const answerCounter = (tourId: string, requestId: string, accept: boolean) => api.patch(`/tours/${tourId}/itinerary-requests/${requestId}/counter-response`, { accept });
export const askAgain = (tourId: string, requestId: string) => api.post(`/tours/${tourId}/itinerary-requests/${requestId}/reopen`);
export const replaceSupplier = (tourId: string, linkId: string, partner: { id: string; name: string }) =>
  api.patch(`/tours/${tourId}/itinerary-partners/${linkId}/replace`, { businessPartnerId: partner.id, name: partner.name });

const TYPES: Record<RequestRole, string> = {
  transport: 'transport', accommodation: 'hotel,guesthouse', guide: 'guide', meals: 'restaurant', other: 'guide,hotel,guesthouse,restaurant,transport,advertiser',
};
export const findSuppliers = async (role: RequestRole, destinationId: string | undefined, q: string) =>
  toPage(await api.get<Paged<BusinessPartner>>('/business-partners', { type: TYPES[role] ?? TYPES.other, destinationId, q, limit: 50 }), 1).items;

// The timeline: departures by calendar day.

export interface TimelineQuery {
  from: string;
  to: string;
  today: string;
  scope: EpgScope;
  status?: EpgStatusFilter;
  q?: string;
  destination?: string;
  guide?: string;
  transport?: string;
}
export const getTimeline = async ({ scope, status, ...rest }: TimelineQuery) =>
  (await api.get<Data<EpgProjection>>('/operations/epg', { ...rest, status: status && only(status), scope: only(scope) })).data;

export type DayRole = 'accommodation' | 'meals' | 'transport' | 'guide';
export interface DaySupplier {
  role: string;
  name: string;
  businessPartnerId: string | null;
  openForAll: boolean;
  /** Upcoming requests that aren't answered for good yet. */
  liveRequests: number;
  /** The supplier must withdraw these before they can be replaced. */
  confirmedRequests: number;
}
export interface ClosedRequest {
  requestId: string;
  role: string;
  status: 'declined' | 'expired';
  businessPartnerId: string;
  partnerName: string;
}
export interface DayDetail {
  title: string;
  place: string;
  destinationId: string | null;
  destinationName: string | null;
  /** `text`: guessed from the place name; `tour`: the tour's own destination. */
  destinationSource: 'day' | 'text' | 'tour' | null;
  partners: DaySupplier[];
  closedRequests: ClosedRequest[];
}
export interface SupplierOption {
  id: string;
  name: string;
  type: string;
  rating: number;
}
export interface DayChange {
  destinationId: string | null;
  place: string;
  partners: { role: DayRole; businessPartnerId: string | null; name?: string; openForAll?: boolean }[];
}

const dayPath = (tourId: string, dayKey: string) => `/operations/tours/${tourId}/days/${encodeURIComponent(dayKey)}`;
export const getDayDetail = async (tourId: string, dayKey: string, date: string) => (await api.get<Data<DayDetail>>(dayPath(tourId, dayKey), { date })).data;
export const saveDay = (tourId: string, dayKey: string, change: DayChange) => api.patch(dayPath(tourId, dayKey), change);
export const getSupplierOptions = async (destinationId: string | null) =>
  (await api.get<Data<{ options: Record<DayRole, SupplierOption[]> }>>('/operations/supplier-options', { destinationId })).data.options;
export const reassignRequest = (requestId: string, businessPartnerId: string) => api.post(`/operations/requests/${requestId}/reassign`, { businessPartnerId });
export const getDestinationOptions = async () => {
  const { data } = await api.get<Data<{ id: string; name: string; isActive?: boolean }[]>>('/global/destinations/approved');
  return data.filter((d) => d.isActive !== false).map((d) => ({ value: d.id, label: d.name })).sort((a, b) => a.label.localeCompare(b.label));
};
