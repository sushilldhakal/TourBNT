import type { Data } from '..';
import { api } from '../client';

export interface EarningsSummary {
  commissionRate: number;
  currency: string;
  payable: { amount: number; bookings: number };
  upcoming: { amount: number; bookings: number };
  inPendingPayouts: number;
  paidOut: number;
}

export interface BankDetails { bankName?: string; accountHolderName?: string; accountNumber?: string; branchCode?: string }

export interface Payout {
  id: string;
  sellerId: string;
  sellerName?: string;
  sellerEmail?: string;
  bankDetails?: BankDetails | null;
  amount: number;
  currency: string;
  bookingCount: number;
  status: 'pending' | 'paid';
  reference: string | null;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PayoutStatement extends Payout {
  items: {
    id: string;
    bookingReference: string;
    tourTitle: string;
    departureDate: string;
    contactName: string;
    total: number;
    commissionRate: number | null;
    commissionAmount: number;
    sellerEarning: number;
  }[];
}

export interface SellerBalance {
  sellerId: string;
  name: string;
  email: string;
  commissionRate: number | null;
  amount: number;
  bookings: number;
  /** When the oldest of these trips was over. */
  dueSince?: string;
  bankDetails?: BankDetails | null;
}

const get = async <T>(path: string) => (await api.get<Data<T>>(path)).data;

export const getEarnings = () => get<EarningsSummary>('/payouts/me/summary');
export const getMyPayouts = () => get<Payout[]>('/payouts/me');
export const getStatement = (id: string) => get<PayoutStatement>(`/payouts/${id}`);

export const getBalances = () => get<SellerBalance[]>('/payouts/admin/balances');
export const getAllPayouts = () => get<Payout[]>('/payouts/admin/all');
export const getCommission = async () => (await get<{ defaultRate: number }>('/payouts/admin/commission')).defaultRate;
export const setCommission = (defaultRate: number) => api.put('/payouts/admin/commission', { defaultRate });
export const setSellerCommission = (sellerId: string, rate: number | null) => api.put(`/payouts/admin/sellers/${sellerId}/commission`, { rate });
export const createPayout = async (sellerId: string) => (await api.post<Data<Payout>>('/payouts', { sellerId })).data;
export const markPayoutPaid = (id: string, reference: string) => api.patch(`/payouts/${id}/pay`, { reference });
export const deletePayout = (id: string) => api.delete(`/payouts/${id}`);
