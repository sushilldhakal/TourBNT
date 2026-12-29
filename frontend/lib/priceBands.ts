import { PRICE_MAX } from '@/lib/tourSearchUrl';

const STEPS = [0, 250, 500, 1000, 2000, 5000, PRICE_MAX];

export interface PriceBand {
    /** "min-max", the form the price filter uses. */
    value: string;
    label: string;
}

export const priceLabel = (min: number, max: number): string => {
    const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
    if (min <= 0) return `Up to ${usd(max)}`;
    if (max >= PRICE_MAX) return `Over ${usd(Math.floor(min))}`;
    return `${usd(Math.floor(min))} – ${usd(max)}`;
};

/** Round-number price bands that have at least one tour in them. */
export function getPriceBands(prices: number[]): PriceBand[] {
    return STEPS.slice(1).flatMap((max, i) => {
        const min = i === 0 ? 0 : STEPS[i] + 0.01;
        return prices.some((p) => p > 0 && p >= min && p <= max) ? [{ value: `${min}-${max}`, label: priceLabel(min, max) }] : [];
    });
}
