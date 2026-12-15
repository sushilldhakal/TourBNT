import { db, adPricingSettings } from '../../db';
import { eq } from 'drizzle-orm';
import type { AdPricing } from '@tourbnt/shared';

export { normaliseAdOrder, priceAdOrder, MAX_DURATION_MONTHS, MIN_VIEWS, MAX_VIEWS } from '@tourbnt/shared';
export type { AdBillingModel, AdOrder, AdPricing } from '@tourbnt/shared';

const DEFAULT_PRICING: AdPricing = { monthlyPrice: 5000, pricePer100Views: 50, currency: 'NPR' };
const PRICING_ID = 'default';

export async function getAdPricing(): Promise<AdPricing> {
  const [row] = await db.select().from(adPricingSettings).where(eq(adPricingSettings.id, PRICING_ID)).limit(1);
  if (!row) return DEFAULT_PRICING;
  return { monthlyPrice: row.monthlyPrice, pricePer100Views: row.pricePer100Views, currency: row.currency, updatedAt: row.updatedAt?.toISOString() ?? null };
}

export async function updateAdPricing(input: { monthlyPrice: number; pricePer100Views: number }, updatedBy: string): Promise<AdPricing> {
  const values = { ...input, updatedBy, updatedAt: new Date() };
  const [row] = await db.insert(adPricingSettings)
    .values({ id: PRICING_ID, currency: DEFAULT_PRICING.currency, ...values })
    .onConflictDoUpdate({ target: adPricingSettings.id, set: values })
    .returning();
  return { monthlyPrice: row.monthlyPrice, pricePer100Views: row.pricePer100Views, currency: row.currency, updatedAt: row.updatedAt?.toISOString() ?? null };
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}
