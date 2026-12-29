import type { Data, Paged } from '..';
import { toPage } from '..';
import { api } from '../client';
import type { Page } from '../types';
import type { ApplicationStatus, BusinessPartner } from './common';
import type { BusinessType } from '@/lib/access';

export interface SellerInfo {
  companyName?: string;
  companyRegistrationNumber?: string;
  companyType?: string;
  registrationDate?: string;
  taxId?: string;
  website?: string;
  sellerType?: string;
  businessAddress?: { address?: string; city?: string; state?: string; postalCode?: string; country?: string };
  bankDetails?: { bankName?: string; accountNumber?: string; accountHolderName?: string; branchCode?: string };
  businessDescription?: string;
  contactPerson?: string;
  phone?: string;
  alternatePhone?: string;
  isApproved?: boolean;
  appliedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  reapplicationCount?: number;
  documents?: unknown;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar: string | null;
  phone: string | null;
  verified: boolean;
  createdAt: string;
  businessName?: string | null;
  sellerInfo?: SellerInfo | null;
}

export interface UserFilters {
  roles?: string;
  q?: string;
  sort?: string;
  order?: string;
}

export const getUsers = async (page: number, filters: UserFilters, signal?: AbortSignal): Promise<Page<UserRow>> =>
  toPage(await api.get<Paged<UserRow>>('/users', { ...filters, page, limit: 20 }, signal), page);
export const getRoleCounts = async () => (await api.get<Data<{ counts: Record<string, number>; total: number }>>('/users/role-counts')).data;
export const getUser = async (id: string) => (await api.get<Data<UserRow>>(`/users/${id}`)).data;
export const deleteUser = (id: string) => api.delete(`/users/${id}`);
export function updateUser(id: string, fields: Record<string, string>) {
  // This address reads forms, not JSON.
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return api.patch<UserRow>(`/users/${id}`, form);
}

export interface SellerApplication {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  sellerApplicationStatus: ApplicationStatus;
  sellerInfo?: SellerInfo;
  createdAt: string;
}
export type StatusCounts = Record<ApplicationStatus, number>;

export async function getSellerApplications(status: ApplicationStatus, q: string, page: number, signal?: AbortSignal): Promise<Page<SellerApplication>> {
  return toPage(await api.get<Paged<SellerApplication>>('/users/seller-applications', { status, q, page, limit: 20 }, signal), page);
}
export async function getBusinessApplications(type: BusinessType, status: ApplicationStatus, q: string, page: number, signal?: AbortSignal): Promise<Page<BusinessPartner>> {
  return toPage(await api.get<Paged<BusinessPartner>>('/business-partners/pending', { type, status, q, page, limit: 20 }, signal), page);
}
export async function getApplicationCounts(): Promise<Record<string, StatusCounts>> {
  const [sellers, partners] = await Promise.all([
    api.get<{ counts: StatusCounts }>('/users/seller-applications', { page: 1, limit: 1 }),
    api.get<Data<{ byType: Record<string, StatusCounts> }>>('/business-partners/application-counts'),
  ]);
  return { ...partners.data.byType, seller: sellers.counts };
}
export const getBusiness = async (id: string) => (await api.get<Data<BusinessPartner>>(`/business-partners/${id}`)).data;

export const approveApplication = (kind: string, id: string) =>
  api.patch(kind === 'seller' ? `/users/${id}/approve-seller` : `/business-partners/${id}/approve`);
export const rejectApplication = (kind: string, id: string, reason: string) =>
  api.patch(kind === 'seller' ? `/users/${id}/reject-seller` : `/business-partners/${id}/reject`, { reason });
export const deleteApplication = (kind: string, id: string) =>
  api.delete(kind === 'seller' ? `/users/${id}/delete-seller` : `/business-partners/${id}`);
