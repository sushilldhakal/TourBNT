'use client';

import { Badge } from '@/components/ui/badge';
import { AlertCircle, CircleDollarSign } from 'lucide-react';
import { SectionHeading } from '@/components/common/SectionHeading';
import { Price } from '@/components/common/Price';

interface BasePricingProps {
    basePrice: number;
    saleEnabled?: boolean;
    salePrice?: number;
    pricePerPerson?: boolean;
    priceLockDate?: string;
}

export function BasePricing({
    basePrice,
    saleEnabled,
    salePrice,
    pricePerPerson = true,
    priceLockDate,
}: BasePricingProps) {
    const displayPrice = saleEnabled && salePrice ? salePrice : basePrice;
    const hasDiscount = saleEnabled && salePrice && salePrice < basePrice;
    const discountPercentage = hasDiscount
        ? Math.round(((basePrice - salePrice!) / basePrice) * 100)
        : 0;

    const isPriceLocked = priceLockDate && new Date(priceLockDate) > new Date();

    return (
        <section className="rounded-xl border bg-card p-4 sm:p-6 space-y-3 sm:space-y-4" aria-labelledby="pricing-heading">
            <SectionHeading as="h3" icon={CircleDollarSign} id="pricing-heading">Pricing</SectionHeading>

            <div className="space-y-2 sm:space-y-3">
                {/* Price display */}
                <div className="flex items-baseline gap-2 sm:gap-3 flex-wrap">
                    <div className="text-3xl sm:text-4xl font-bold text-primary">
                        <Price usd={displayPrice} decimals={2} />
                    </div>
                    {hasDiscount && (
                        <>
                            <div className="text-xl sm:text-2xl text-muted-foreground line-through">
                                <Price usd={basePrice} decimals={2} />
                            </div>
                            <Badge className="bg-green-700 text-sm text-white hover:bg-green-700">
                                Save {discountPercentage}%
                            </Badge>
                        </>
                    )}
                </div>

                {/* Pricing type */}
                <div className="text-sm text-muted-foreground">
                    {pricePerPerson ? 'Per Person' : 'Per Group'}
                </div>

                {/* Price lock alert */}
                {isPriceLocked && (
                    <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-md" role="status" aria-live="polite">
                        <AlertCircle className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="text-sm">
                            <p className="font-medium text-blue-900 dark:text-blue-100">
                                Price Lock Available
                            </p>
                            <p className="text-blue-700 dark:text-blue-300 mt-1">
                                Lock in this price until {new Date(priceLockDate).toLocaleDateString('en-US', {
                                    month: 'long',
                                    day: 'numeric',
                                    year: 'numeric',
                                })}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
