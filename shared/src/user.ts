import type { UserRole } from './roles';

/** One of the Postgres `user_role` values, as a plain string. */
export type Role = `${UserRole}`;

export type SellerStatus = 'none' | 'pending' | 'approved' | 'rejected';

/** A JSONB timestamp: a Date when the server writes it, an ISO string once read back or sent over the wire. */
type JsonDate = string | Date;

export interface UploadedDocument {
  public_id: string;
  secure_url: string;
  original_filename: string;
  bytes: number;
  format: string;
  resource_type: string;
}

/** Uploaded seller documents, keyed by form field. */
export interface DocumentUploadResult {
  [field: string]: UploadedDocument[];
}

/** Seller application and profile, stored as JSONB on users.seller_info. */
export interface SellerInfo {
  [key: string]: unknown;
  companyName: string;
  companyRegistrationNumber: string;
  companyType: string;
  registrationDate: string;
  taxId: string;
  website?: string;
  businessAddress: {
    address: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  bankDetails: {
    bankName: string;
    accountNumber: string;
    accountHolderName: string;
    branchCode: string;
  };
  destination?: {
    destinationId: string;
    destinationName: string;
    isActive: boolean;
    isApproved: boolean;
    approvalStatus: string;
    addedAt?: JsonDate;
  }[];
  category?: {
    categoryId: string;
    categoryName: string;
    isActive: boolean;
    isApproved: boolean;
    approvalStatus: string;
    addedAt?: JsonDate;
  }[];
  businessDescription: string;
  sellerType: string;
  isApproved: boolean;
  appliedAt: JsonDate;
  approvedAt?: JsonDate;
  rejectionReason?: string;
  rejectedAt?: JsonDate;
  reapplicationCount?: number;
  documents?: DocumentUploadResult;
  contactPerson?: string;
  phone?: string;
  alternatePhone?: string;
}

/**
 * A user as the API sends one: sign-in, /users/me, and the people attached to
 * reviews, replies and comments. `roles` holds the single role (the name is historical).
 */
export interface User {
  id: string;
  name: string;
  email: string;
  roles: Role;
  avatar?: string | null;
  phone?: string | null;
  verified?: boolean;
  /** /users/me only. */
  sellerStatus?: SellerStatus;
  /** /users/me only. */
  sellerInfo?: SellerInfo | null;
}
