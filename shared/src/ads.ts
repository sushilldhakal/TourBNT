/** Ad campaigns: wire shapes of the /ads API and the one pricing rule every client quotes with. */

export type AdPlacementSlot = 'tour_detail' | 'tour_sidebar' | 'hotel_page' | 'search_results' | 'homepage';
export type AdCampaignStatus = 'draft' | 'active' | 'paused' | 'ended';
export type AdBillingModel = 'monthly' | 'per_view';

export interface AdTargets {
  categories: { id: string; name: string }[];
  destinations: { id: string; name: string }[];
}

export interface AdPricing {
  monthlyPrice: number;
  pricePer100Views: number;
  currency: string;
  updatedAt?: string | null;
}

export interface AdStats {
  totalImpressions: number;
  totalClicks: number;
  ctr: number;
  billingModel: AdBillingModel;
  viewQuota: number | null;
  viewsRemaining: number | null;
  startDate: string | null;
  endDate: string | null;
  daysRemaining: number | null;
  priceAmount: number;
  currency: string;
  isPaid: boolean;
  daily: Array<{ date: string; impressions: number; clicks: number }>;
}

export interface Advertisement {
  id: string;
  businessPartnerId: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl: string;
  placementSlot: AdPlacementSlot;
  campaignStatus: AdCampaignStatus;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  impressionCount: number;
  clickCount: number;
  isPaid: boolean;
  paidAt?: string | null;
  billingModel: AdBillingModel;
  durationMonths: number;
  viewQuota?: number | null;
  priceAmount: number;
  currency: string;
  business?: { id: string; name: string; slug?: string; type?: string; destinationId?: string | null };
  targets?: AdTargets;
  createdAt: string;
  updatedAt: string;
}

/** Where an ad appears right now, or why it doesn't (GET /ads/:id/where). */
export interface AdPlacementPreview {
  serving: boolean;
  /** Why it is not on the site right now (empty when serving). */
  blockers: string[];
  places: { id: string; name: string; source: 'business location' | 'business listing' | 'ad targeting' }[];
  tourTypes: { id: string; name: string }[];
  /** Published tours whose pages show this ad (first 50). */
  tours: { id: string; title: string }[];
  tourCount: number;
  /** Other surfaces, in plain words. */
  surfaces: string[];
}

export const MAX_DURATION_MONTHS = 12;
export const MIN_VIEWS = 100;
export const MAX_VIEWS = 10_000_000;

export interface AdOrder {
  billingModel: AdBillingModel;
  durationMonths: number;
  viewQuota: number | null;
}

/**
 * Validates what a business is buying and normalises it:
 *   monthly  — 1..12 months, price = months × monthly price
 *   per_view — views rounded up to the next 100, price = (views / 100) × price per 100 views,
 *              delivered within `durationMonths` (default 1).
 * Returns an error message instead when the order is invalid.
 */
export function normaliseAdOrder(raw: { billingModel?: unknown; durationMonths?: unknown; viewQuota?: unknown }): AdOrder | string {
  const billingModel = (raw.billingModel ?? 'monthly') as string;
  if (billingModel !== 'monthly' && billingModel !== 'per_view') return 'billingModel must be "monthly" or "per_view"';

  const durationMonths = raw.durationMonths === undefined || raw.durationMonths === '' ? 1 : Number(raw.durationMonths);
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > MAX_DURATION_MONTHS) {
    return `durationMonths must be a whole number from 1 to ${MAX_DURATION_MONTHS}`;
  }

  if (billingModel === 'monthly') return { billingModel, durationMonths, viewQuota: null };

  const views = Number(raw.viewQuota);
  if (!Number.isFinite(views) || views < MIN_VIEWS || views > MAX_VIEWS) {
    return `viewQuota must be between ${MIN_VIEWS} and ${MAX_VIEWS} views`;
  }
  return { billingModel, durationMonths, viewQuota: Math.ceil(views / 100) * 100 };
}

/** The price of an order. Views are billed per started 100, so a form can quote before normalising. */
export function priceAdOrder(order: AdOrder, pricing: Pick<AdPricing, 'monthlyPrice' | 'pricePer100Views'>): number {
  return order.billingModel === 'monthly'
    ? order.durationMonths * pricing.monthlyPrice
    : Math.ceil(Math.max(order.viewQuota ?? 0, 0) / 100) * pricing.pricePer100Views;
}
