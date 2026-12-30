import type { Data } from '..';
import { api } from '../client';
import type { BookingStatus, PaymentStatus } from '../types';
import type { BusinessType } from '@/lib/access';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface BookingBrief {
  id: string;
  reference: string;
  tourTitle: string;
  contactName: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  departureDate: string;
  total: number;
}

export interface PartnerSummary {
  id: string;
  name: string;
  type: 'guide' | 'hotel' | 'guesthouse' | 'restaurant' | 'transport' | 'advertiser';
  approvalStatus: ApplicationStatus;
  rejectionReason: string | null;
  isActive: boolean;
  averageRating: number;
  reviewCount: number;
  views: number;
  logo: string | null;
  requests: { pending: number; held: number; countered: number; confirmed: number; declined: number; expired: number; upcomingConfirmed: number };
  inventory: { totalUnits: number; types: number; unitLabel: string };
  nextRequests: { id: string; tourTitle: string; role: string; serviceDate: string; serviceTime: string | null; unitsRequested: number; status: string; respondByAt: string | null; holdExpiresAt: string | null }[];
  pendingReviews: number;
  ads: { total: number; active: number; pending: number; impressions: number; clicks: number; ctr: number };
}

export interface AdminHomeSummary {
  kind: 'admin';
  users: { total: number; sellers: number; customers: number; partners: number };
  pendingApplications: { sellers: number; partners: number; total: number };
  tours: { total: number; published: number; draft: number };
  bookings: { total: number; pending: number; confirmed: number; upcoming: number; revenue: number; collected: number };
  pendingReviews: number;
  payoutsDue?: number;
  ads: { pending: number; active: number };
  supplierRequests: { open: number; problems: number };
  subscribers: number;
  recentBookings: BookingBrief[];
  latestApplications: { id: string; name: string; type: string; submittedAt: string }[];
}

export interface SellerHomeSummary {
  kind: 'seller';
  tours: { total: number; published: number; draft: number; archived: number; views: number };
  bookings: { total: number; pending: number; confirmed: number; upcoming: number; revenue: number; collected: number };
  reviews: { pending: number; approved: number; average: number };
  openEnquiries: number;
  upcomingDepartures: { tourId: string; title: string; departure: string; bookings: number; pax: number }[];
  recentBookings: BookingBrief[];
  partners: PartnerSummary[];
}

export interface PartnerHomeSummary {
  kind: 'partner';
  partners: PartnerSummary[];
}

export type DashboardHomeSummary = AdminHomeSummary | SellerHomeSummary | PartnerHomeSummary;

export interface BusinessPartner {
  id: string;
  ownerId: string;
  type: BusinessType;
  name: string;
  slug: string;
  description?: string | null;
  logo?: string | null;
  coverImage?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: { address?: string; city?: string; state?: string; postalCode?: string; country?: string } | null;
  destinationId?: string | null;
  /** Extra destinations served besides the home `destinationId` (chains, guides, transport). */
  serviceDestinationIds?: string[];
  details?: Record<string, unknown> | null;
  isApproved: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  approvalHoldReason?: string | null;
  rejectionReason?: string | null;
  isActive: boolean;
  averageRating: number;
  reviewCount: number;
  approvedReviewCount: number;
  views: number;
  documents?: { id: string; docType: string; url: string; originalFilename?: string }[];
  createdAt: string;
  updatedAt: string;
}

/** The businesses this person owns. */
export const getMyBusinesses = async () => (await api.get<Data<BusinessPartner[]>>('/business-partners/me')).data ?? [];
export const getSummary = async () => (await api.get<Data<DashboardHomeSummary>>('/dashboard/summary')).data;
