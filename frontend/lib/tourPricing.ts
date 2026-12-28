import type { Tour, TourPricing } from '@/types/types';

/** The price a tour card shows: the sale price, or the first pricing option's discount while its dates are running. */
export function getTourPricing(tour: Tour): TourPricing {
    let originalPrice = tour.price || 0;
    let displayPrice = originalPrice;
    let hasDiscount = false;
    let discountPercentage = 0;

    if (tour.saleEnabled && tour.salePrice) {
        displayPrice = tour.salePrice;
        hasDiscount = displayPrice < originalPrice;
    } else if (tour.pricingOptions?.[0]?.price) {
        const option = tour.pricingOptions[0];
        originalPrice = option.price;
        displayPrice = option.price;
        const discount = option.discount;
        const range = discount?.discountDateRange;
        if (discount?.discountEnabled && range?.from && range.to) {
            const now = new Date();
            if (now >= new Date(range.from) && now <= new Date(range.to)) {
                displayPrice = discount.percentageOrPrice
                    ? originalPrice - (originalPrice * (discount.discountPercentage || 0)) / 100
                    : discount.discountPrice || originalPrice;
                hasDiscount = displayPrice < originalPrice;
            }
        }
    }

    if (hasDiscount) {
        discountPercentage = Math.round(((originalPrice - displayPrice) / originalPrice) * 100);
    }
    return { originalPrice, displayPrice, hasDiscount, discountPercentage };
}
