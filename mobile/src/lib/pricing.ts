import type { Discount, PricingOption, Tour } from '@tourbnt/shared';
import type { PaymentType } from '@/api/types';

function isRunning(discount: Discount | undefined, now: Date): discount is Discount {
  if (!discount?.discountEnabled) return false;
  // `to` is the start of the last day, and that day still counts.
  const { from, to } = discount.discountDateRange ?? {};
  return !(from && now < new Date(from)) && !(to && now.getTime() >= new Date(to).getTime() + 86_400_000);
}

function discounted(price: number, discount: Discount | undefined, now: Date): number {
  if (!isRunning(discount, now)) return price;
  const next = discount.percentageOrPrice ? price * (1 - (discount.discountPercentage ?? 0) / 100) : price - (discount.discountPrice ?? 0);
  return Math.max(0, Math.round(next * 100) / 100);
}

/** Options an adult can book. The API refuses the child option for adults and prices children itself. */
export const adultOptions = (tour: Pick<Tour, 'pricingOptionsEnabled' | 'pricingOptions'>): PricingOption[] =>
  tour.pricingOptionsEnabled ? (tour.pricingOptions ?? []).filter((o) => o.category !== 'child') : [];

/** The option chosen before the traveller picks one. */
export const defaultOption = (options: PricingOption[]) => options.find((o) => o.category === 'adult') ?? options[0];

/**
 * The "from" price on cards: what one adult pays today, by the API's own rules (pricing options win over the sale
 * price, which wins over the tour's discount). What is charged always comes from POST /bookings/quote.
 */
export function cardPrice(
  tour: Pick<Tour, 'price' | 'pricePerPerson' | 'saleEnabled' | 'salePrice' | 'discount' | 'pricingOptions' | 'pricingOptionsEnabled'>,
  now = new Date(),
): { price: number; was: number | null } {
  const option = tour.pricePerPerson === false ? undefined : defaultOption(adultOptions(tour));
  let full = tour.price ?? 0;
  let price: number;
  if (option) {
    full = option.price;
    price = discounted(full, option.discount, now);
  } else if (tour.saleEnabled && tour.salePrice != null) price = tour.salePrice;
  else price = discounted(full, tour.discount, now);
  return { price, was: price < full ? full : null };
}

export function paymentChoices(tour: Pick<Tour, 'paymentOptions'>): { value: PaymentType; title: string; text: string }[] {
  const o = tour.paymentOptions ?? { fullPaymentEnabled: true, depositEnabled: false, depositPercentage: 20, payOnArrivalEnabled: false };
  const choices: { value: PaymentType; title: string; text: string }[] = [];
  if (o.fullPaymentEnabled) choices.push({ value: 'full_payment', title: 'Pay in full', text: 'Pay the whole amount before you travel' });
  if (o.depositEnabled) {
    choices.push({ value: 'deposit_percentage', title: `Pay a ${o.depositPercentage}% deposit`, text: 'Pay the rest later' });
  }
  if (o.payOnArrivalEnabled) choices.push({ value: 'pay_on_arrival', title: 'Pay on arrival', text: 'Nothing to pay before the trip' });
  return choices;
}
