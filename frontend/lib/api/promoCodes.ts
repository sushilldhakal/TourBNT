import { api, apiErrorMessage } from './apiClient';

import type { PromoCode, PromoCodeInput as PromoInput } from '@tourbnt/shared';

export type { PromoCode } from '@tourbnt/shared';

const message = (e: unknown, fallback: string) => new Error(apiErrorMessage(e, fallback));

export const listPromoCodes = async (): Promise<PromoCode[]> => {
    try { return (await api.get('/promo-codes')).data.data; } catch (e) { throw message(e, 'Could not load promo codes.'); }
};
export const createPromoCode = async (input: PromoInput): Promise<PromoCode> => {
    try { return (await api.post('/promo-codes', input)).data.data; } catch (e) { throw message(e, 'Could not create the promo code.'); }
};
export const updatePromoCode = async (id: string, input: PromoInput): Promise<PromoCode> => {
    try { return (await api.patch(`/promo-codes/${id}`, input)).data.data; } catch (e) { throw message(e, 'Could not update the promo code.'); }
};
export const deletePromoCode = async (id: string): Promise<void> => {
    try { await api.delete(`/promo-codes/${id}`); } catch (e) { throw message(e, 'Could not delete the promo code.'); }
};
