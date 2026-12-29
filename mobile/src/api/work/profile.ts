import type { Data } from '..';
import { api } from '../client';
import type { SessionUser } from '../types';
import { appendFile, type LocalFile } from '@/lib/upload';

export interface Bank {
  bankName?: string;
  accountNumber?: string;
  accountHolderName?: string;
  branchCode?: string;
}
type StoredDocument = { secure_url?: string; url?: string; original_filename?: string; type?: string };
export interface Company {
  companyName?: string;
  companyRegistrationNumber?: string;
  companyType?: string;
  registrationDate?: string;
  taxId?: string;
  website?: string;
  sellerType?: string;
  businessDescription?: string;
  contactPerson?: string;
  phone?: string;
  alternatePhone?: string;
  businessAddress?: { address?: string; city?: string; state?: string; postalCode?: string; country?: string };
  documents?: Record<string, StoredDocument[]> | StoredDocument[];
  bankDetails?: Bank;
  isApproved?: boolean;
  rejectionReason?: string;
  appliedAt?: string;
}
export type FullProfile = SessionUser & { sellerInfo?: Company | null };

export interface Passkey {
  id: string;
  name: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export const getProfile = async () => (await api.get<Data<FullProfile>>('/users/me')).data;
export const saveBank = (bank: Bank) => api.patch('/users/me', bank);
export async function setAvatar(file: LocalFile) {
  const form = new FormData();
  await appendFile(form, 'avatar', file);
  await api.post('/users/me/avatar', form);
}
export const getPasskeys = async () => (await api.get<Data<Passkey[]>>('/auth/passkeys')).data;
export const renamePasskey = (id: string, name: string) => api.patch(`/auth/passkeys/${encodeURIComponent(id)}`, { name });
export const removePasskey = (id: string) => api.delete(`/auth/passkeys/${encodeURIComponent(id)}`);
