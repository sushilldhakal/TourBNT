import type { Tour, TourPricing } from '@/types/types';
import { calculateBookingPricingPreview, defaultPricingOption } from '@/lib/tourUtils';

/** The price a tour is advertised at: what one adult (or one group) is charged today, sale and running discounts included. */
export function getTourPricing(tour: Tour): TourPricing {
    const option = tour.pricePerPerson !== false && tour.pricingOptionsEnabled ? defaultPricingOption(tour.pricingOptions ?? []) : undefined;
    const originalPrice = option?.price ?? tour.price ?? 0;
    const displayPrice = calculateBookingPricingPreview(
        { ...tour, salePrice: tour.salePrice || undefined } as Parameters<typeof calculateBookingPricingPreview>[0],
        { adults: 1, children: 0 },
        'full_payment',
    ).totalPrice;
    const hasDiscount = displayPrice < originalPrice;
    const discountPercentage = hasDiscount ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100) : 0;
    return { originalPrice, displayPrice, hasDiscount, discountPercentage };
}
