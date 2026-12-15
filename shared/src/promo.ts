/** Promo codes as the /promo-codes API returns them (one row of promo_codes). */
export interface PromoCode {
  id: string;
  /** Stored uppercase. */
  code: string;
  description: string | null;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscountAmount: number | null;
  minBookingAmount: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  ownerId: string;
  /** null = every tour the owner may discount; otherwise only these tours. */
  tourIds: string[] | null;
  createdAt: string;
}

/** What a client sends to create or update one. The server validates every field. */
export type PromoCodeInput = Partial<
  Pick<PromoCode, 'code' | 'description' | 'discountType' | 'discountValue' | 'maxDiscountAmount' | 'minBookingAmount' | 'startsAt' | 'expiresAt' | 'maxUses' | 'isActive' | 'tourIds'>
>;
