import { addDays, addMonths, addYears, differenceInCalendarDays, startOfDay } from 'date-fns';
import { calendarDay, dayEnd, toStoredDay } from '@/lib/calendarDay';
import type { Departure, PricingOption, TourDates } from '@/types/types';

// ---------------------------------------------------------------------------
// Booking pricing preview
// ---------------------------------------------------------------------------
// Mirrors server/src/api/bookings/utils/pricingCalculator.ts so the price a
// traveler sees while booking matches what the server actually charges (the
// server always recomputes this authoritatively — this is display-only).

export type BookingPaymentType = 'full_payment' | 'deposit_percentage' | 'pay_on_arrival';

export interface BookingPaymentOptions {
    fullPaymentEnabled: boolean;
    depositEnabled: boolean;
    depositPercentage: number;
    payOnArrivalEnabled: boolean;
}

export interface BookingPricingPreview {
    basePrice: number;
    adultPrice: number;
    childPrice: number;
    infantPrice: number;
    totalPrice: number;
    currency: string;
    amountDueNow: number;
    amountDueLater: number;
    depositPercentage?: number;
}

interface PreviewDiscount {
    discountEnabled?: boolean;
    discountPrice?: number;
    discountPercentage?: number;
    percentageOrPrice?: boolean;
    discountDateRange?: { from?: string | Date; to?: string | Date };
}

interface PreviewTour {
    price?: number;
    salePrice?: number;
    saleEnabled?: boolean;
    pricePerPerson?: boolean;
    pricingOptions?: PricingOption[];
    pricingOptionsEnabled?: boolean;
    discount?: PreviewDiscount;
    paymentOptions?: BookingPaymentOptions;
}

/** Children are priced at this fraction of the adult price when the tour
 * hasn't defined an explicit "child" pricing option. */
const DEFAULT_CHILD_PRICE_RATIO = 0.7;

const DEFAULT_PAYMENT_OPTIONS: BookingPaymentOptions = { fullPaymentEnabled: true, depositEnabled: false, depositPercentage: 20, payOnArrivalEnabled: false };

function isPreviewDiscountActive(discount: PreviewDiscount | undefined, now: Date): boolean {
    if (!discount?.discountEnabled) return false;
    const from = discount.discountDateRange?.from ? new Date(discount.discountDateRange.from) : null;
    const to = discount.discountDateRange?.to ? dayEnd(discount.discountDateRange.to) : null;
    if (from && now < from) return false;
    if (to && now >= to) return false;
    return true;
}

/** One person's price (or the group's) after its discount: "$40 off" comes off each person. */
function applyPreviewDiscount(price: number, discount: PreviewDiscount | undefined, now: Date): number {
    if (!isPreviewDiscountActive(discount, now)) return price;
    if (discount!.percentageOrPrice) {
        return Math.max(0, price * (1 - (discount!.discountPercentage || 0) / 100));
    }
    return Math.max(0, price - (discount!.discountPrice || 0));
}

/** The option adults are priced with unless they choose another: the "adult" one, else the first that isn't for children. */
export function defaultPricingOption<T extends { category?: string }>(options: T[]): T | undefined {
    return options.find((o) => o.category === 'adult') ?? options.find((o) => o.category !== 'child');
}

function previewBaseUnitPrice(tour: PreviewTour): number {
    if (tour.saleEnabled && tour.salePrice != null) return tour.salePrice;
    return tour.price ?? 0;
}

function computePreviewDueAmounts(
    totalPrice: number,
    paymentType: BookingPaymentType,
    tour: PreviewTour
): { amountDueNow: number; amountDueLater: number; depositPercentage?: number } {
    const options = tour.paymentOptions || DEFAULT_PAYMENT_OPTIONS;

    switch (paymentType) {
        case 'full_payment':
            return { amountDueNow: totalPrice, amountDueLater: 0 };
        case 'pay_on_arrival':
            return { amountDueNow: 0, amountDueLater: totalPrice };
        case 'deposit_percentage': {
            const amountDueNow = Math.round(totalPrice * (options.depositPercentage / 100) * 100) / 100;
            return { amountDueNow, amountDueLater: Math.round((totalPrice - amountDueNow) * 100) / 100, depositPercentage: options.depositPercentage };
        }
    }
}

/**
 * Preview a booking's price breakdown from the tour's own pricing
 * configuration. Purely a display estimate — the server independently
 * recomputes and enforces the authoritative total on submit.
 */
export function calculateBookingPricingPreview(
    tour: PreviewTour,
    participants: { adults: number; children: number; infants?: number },
    paymentType: BookingPaymentType,
    pricingOptionId?: string | null
): BookingPricingPreview {
    const now = new Date();
    const currency = 'USD';

    if (tour.pricePerPerson === false) {
        let groupPrice = previewBaseUnitPrice(tour);
        if (!(tour.saleEnabled && tour.salePrice != null)) {
            groupPrice = applyPreviewDiscount(groupPrice, tour.discount, now);
        }
        return {
            basePrice: groupPrice,
            adultPrice: groupPrice,
            childPrice: 0,
            infantPrice: 0,
            totalPrice: groupPrice,
            currency,
            ...computePreviewDueAmounts(groupPrice, paymentType, tour),
        };
    }

    const pricingOptions = tour.pricingOptions || [];
    let adultUnit: number;
    let childUnit: number;
    let adultSubtotal: number;
    let childSubtotal: number;

    if (tour.pricingOptionsEnabled && pricingOptions.length > 0) {
        const adultOption = pricingOptions.find((o) => pricingOptionId && (o.id || o._id) === pricingOptionId) ?? defaultPricingOption(pricingOptions);
        const childOption = pricingOptions.find((o) => o.category === 'child');

        const resolvedAdultOption = adultOption || pricingOptions[0];
        adultUnit = resolvedAdultOption?.price || 0;
        adultSubtotal = applyPreviewDiscount(adultUnit, resolvedAdultOption?.discount, now) * participants.adults;

        childUnit = childOption ? childOption.price : adultUnit;
        childSubtotal = applyPreviewDiscount(childUnit, (childOption ?? resolvedAdultOption)?.discount, now) * participants.children;
    } else {
        adultUnit = previewBaseUnitPrice(tour);
        // A sale price already is the discount. Children pay their share of what an adult pays.
        const unit = tour.saleEnabled && tour.salePrice != null ? adultUnit : applyPreviewDiscount(adultUnit, tour.discount, now);
        adultSubtotal = unit * participants.adults;
        childSubtotal = unit * DEFAULT_CHILD_PRICE_RATIO * participants.children;
    }

    const infantPrice = 0; // infants travel free — no pricing-option category exists for them today.
    const totalPrice = adultSubtotal + childSubtotal + infantPrice;

    return {
        basePrice: adultUnit,
        adultPrice: adultSubtotal,
        childPrice: childSubtotal,
        infantPrice,
        totalPrice,
        currency,
        ...computePreviewDueAmounts(totalPrice, paymentType, tour),
    };
}

/**
 * Tour display and departure helpers (formatting, recurrence). Not used for payload parsing; payload shape is in tour-payload.example.json.
 */

/**
 * Format price with currency symbol
 * @param price - The price to format
 * @param currency - Currency symbol (default: '$')
 * @returns Formatted price string (e.g., "$1,234.56")
 */
export function formatPrice(price: number, currency: string = '$'): string {
    if (typeof price !== 'number' || isNaN(price)) {
        return `${currency}0.00`;
    }

    return `${currency}${price.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

/**
 * Get ordinal suffix for a number (1st, 2nd, 3rd, etc.)
 * @param day - The day number
 * @returns Ordinal suffix ('st', 'nd', 'rd', or 'th')
 */
function getOrdinalSuffix(day: number): string {
    if (day > 3 && day < 21) return 'th';
    switch (day % 10) {
        case 1: return 'st';
        case 2: return 'nd';
        case 3: return 'rd';
        default: return 'th';
    }
}

/**
 * Format date with ordinal suffixes
 * @param date - A stored calendar day (string), or a Date in local time
 * @returns Formatted date string (e.g., "18th Aug 2025")
 */
export function formatDate(date: string | Date): string {
    if (!date) return '';

    const dateObj = typeof date === 'string' ? calendarDay(date) : date;

    if (!dateObj || isNaN(dateObj.getTime())) {
        return '';
    }

    const day = dateObj.getDate();
    const month = dateObj.toLocaleDateString('en-US', { month: 'short' });
    const year = dateObj.getFullYear();

    return `${day}${getOrdinalSuffix(day)} ${month} ${year}`;
}

/**
 * Format time in 12-hour format with AM/PM
 * @param time - Time string (e.g., "14:30", "2:30 PM", or ISO date string)
 * @returns Formatted time string (e.g., "2:30 PM")
 */
export function formatTime(time: string | Date): string {
    if (!time) return '';

    let dateObj: Date;

    // Handle different time formats
    if (typeof time === 'string') {
        // Check if it's a simple time format like "14:30"
        if (/^\d{1,2}:\d{2}$/.test(time)) {
            const [hours, minutes] = time.split(':').map(Number);
            dateObj = new Date();
            dateObj.setHours(hours, minutes, 0, 0);
        } else {
            // Try parsing as ISO date string
            dateObj = new Date(time);
        }
    } else {
        dateObj = time;
    }

    if (isNaN(dateObj.getTime())) {
        return '';
    }

    return dateObj.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

/**
 * Detect if a URL points to a video file
 * @param url - The URL to check
 * @returns True if the URL is a video file
 */
export function isVideo(url: string): boolean {
    if (!url) return false;

    const videoExtensions = ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.wmv', '.flv', '.mkv'];
    const lowerUrl = url.toLowerCase();

    // Check file extension
    const hasVideoExtension = videoExtensions.some(ext => lowerUrl.includes(ext));

    // Check for common video hosting patterns
    const isVideoHost = lowerUrl.includes('video') ||
        lowerUrl.includes('youtube') ||
        lowerUrl.includes('vimeo');

    return hasVideoExtension || isVideoHost;
}

/**
 * Render fact value based on field type
 * @param fact - The fact data object
 * @returns Formatted fact value string
 */
export function renderFactValue(fact: {
    value?: string | string[] | Array<{ label?: string; value?: string }> | unknown;
    field_type?: 'Plain Text' | 'Single Select' | 'Multi Select';
}): string {
    if (!fact || fact.value === null || fact.value === undefined) {
        return '';
    }
    // Select options are stored either as plain strings or as { label, value } pairs.
    const text = (v: unknown): string =>
        v && typeof v === 'object' ? String((v as { label?: string; value?: string }).label ?? (v as { value?: string }).value ?? '') : String(v);
    if (Array.isArray(fact.value)) {
        return fact.value.map(text).filter(Boolean).join(', ');
    }
    return text(fact.value);
}

/**
 * Get icon name mapping for facts
 * This is a helper function that returns the normalized icon name
 * The actual icon rendering is done in the TourFacts component
 * @param iconName - The icon name from the fact data
 * @returns Normalized icon name
 */
export function getFactIconName(iconName?: string): string {
    if (!iconName) return 'info';

    // Normalize icon name (lowercase, remove spaces and special characters)
    return iconName.toLowerCase().replace(/[^a-z]/g, '');
}

/** The parts of a pricing option the departure price needs (both frontend Tour shapes satisfy it). */
export type PriceableOption = {
    id?: string;
    _id?: string;
    price: number;
    discountEnabled?: boolean;
    discount?: {
        discountEnabled?: boolean;
        percentageOrPrice?: boolean;
        discountPercentage?: number;
        discountPrice?: number;
        discountDateRange?: { from?: string | Date; to?: string | Date };
    };
};

/**
 * Calculate departure price with discounts
 * @param departure - The departure object
 * @param basePrice - Base tour price
 * @param salePrice - Sale price (if sale is enabled)
 * @param saleEnabled - Whether sale pricing is active
 * @param pricingOptions - Available pricing options (can be flat array or from groups)
 * @param pricingGroups - Pricing groups (alternative structure)
 * @returns Calculated price object with original and display prices
 */
export function calculateDeparturePrice(
    departure: Departure,
    basePrice: number,
    salePrice?: number,
    saleEnabled?: boolean,
    pricingOptions?: PriceableOption[],
    pricingGroups?: { label: string; options: PriceableOption[] }[]
): {
    originalPrice: number;
    displayPrice: number;
    hasDiscount: boolean;
    discountPercentage: number;
} {
    let originalPrice = basePrice;
    let displayPrice = saleEnabled && salePrice ? salePrice : basePrice;

    // Check if departure has specific pricing options
    if (departure.selectedPricingOptions && departure.selectedPricingOptions.length > 0) {
        let selectedOption: PriceableOption | undefined;

        // First, try to find in flat pricingOptions array
        if (pricingOptions && pricingOptions.length > 0) {
            selectedOption = pricingOptions.find(
                option => departure.selectedPricingOptions?.includes(option.id || option._id || '')
            );
        }

        // If not found and pricingGroups exist, search in groups
        if (!selectedOption && pricingGroups && pricingGroups.length > 0) {
            for (const group of pricingGroups) {
                if (group.options && group.options.length > 0) {
                    selectedOption = group.options.find(
                        option => departure.selectedPricingOptions?.includes(option.id || option._id || '')
                    );
                    if (selectedOption) break;
                }
            }
        }

        if (selectedOption) {
            originalPrice = selectedOption.price;
            displayPrice = selectedOption.price;

            // Apply pricing option discount if enabled and within date range
            // The server keeps the flag inside `discount`; older tours have it on the option itself.
            if ((selectedOption.discountEnabled ?? selectedOption.discount?.discountEnabled) && selectedOption.discount) {
                const now = new Date();
                const discountStart = selectedOption.discount.discountDateRange?.from
                    ? new Date(selectedOption.discount.discountDateRange.from)
                    : null;
                const discountEnd = selectedOption.discount.discountDateRange?.to
                    ? dayEnd(selectedOption.discount.discountDateRange.to)
                    : null;

                const isWithinDateRange = (!discountStart || now >= discountStart) &&
                    (!discountEnd || now < discountEnd);

                if (isWithinDateRange) {
                    if (selectedOption.discount.percentageOrPrice) {
                        // Percentage discount
                        const discountAmount = (originalPrice * (selectedOption.discount.discountPercentage || 0)) / 100;
                        displayPrice = Math.max(0, originalPrice - discountAmount);
                    } else {
                        // Fixed amount discount — discountPrice is subtracted from the
                        // original price (matches PricingOptionCard's interpretation).
                        displayPrice = Math.max(0, originalPrice - (selectedOption.discount.discountPrice || 0));
                    }
                }
            }
        }
    }

    const hasDiscount = displayPrice < originalPrice;
    const discountPercentage = hasDiscount
        ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100)
        : 0;

    return {
        originalPrice,
        displayPrice,
        hasDiscount,
        discountPercentage,
    };
}

/**
 * Generate departure instances for recurring patterns
 * @param tourDates - Tour dates configuration
 * @returns Array of generated departure instances
 */
export function generateDepartureInstances(tourDates: TourDates): Departure[] {
    if (!tourDates) return [];

    const instances: Departure[] = [];

    // Handle multiple departures
    if (tourDates.scheduleType === 'multiple' && tourDates.departures) {
        tourDates.departures.forEach(departure => {
            if (departure.isRecurring && departure.recurrencePattern && departure.recurrenceEndDate) {
                // Generate recurring instances for this departure
                const recurringInstances = generateRecurringInstances(
                    departure,
                    tourDates.days || 1
                );
                instances.push(...recurringInstances);
            } else {
                // Add single departure
                instances.push(departure);
            }
        });
    }

    // Handle fixed schedule with recurrence
    else if (tourDates.scheduleType === 'fixed' && tourDates.isRecurring && tourDates.recurrencePattern && tourDates.recurrenceEndDate) {
        const baseDate = tourDates.defaultDateRange;
        if (baseDate) {
            const baseDeparture: Departure = {
                label: 'Fixed Schedule',
                dateRange: baseDate,
                isRecurring: true,
                recurrencePattern: tourDates.recurrencePattern,
                recurrenceInterval: tourDates.recurrenceInterval,
                recurrenceEndDate: tourDates.recurrenceEndDate,
                selectedPricingOptions: tourDates.selectedPricingOptions,
            };

            const recurringInstances = generateRecurringInstances(
                baseDeparture,
                tourDates.days || 1
            );
            instances.push(...recurringInstances);
        }
    }

    // Handle flexible or fixed without recurrence
    else if (tourDates.scheduleType === 'flexible' || tourDates.scheduleType === 'fixed') {
        const dateRange = tourDates.defaultDateRange;
        if (dateRange) {
            instances.push({
                label: tourDates.scheduleType === 'flexible' ? 'Flexible Schedule' : 'Fixed Schedule',
                dateRange,
                selectedPricingOptions: tourDates.selectedPricingOptions,
            });
        }
    }

    return instances;
}

/** How far ahead a flexible tour can be booked when the seller set no end. */
const OPEN_ENDED_YEARS = 2;

/** Every departure day a traveller can still pick (local midnight), with the departure it belongs to. */
export function getBookableDays(tourDates: TourDates | null | undefined, today: Date = startOfDay(new Date())): { day: Date; departure: Departure }[] {
    if (!tourDates) return [];

    // A flexible tour leaves on any day of its season; without one, on any day at all.
    if (tourDates.scheduleType === 'flexible') {
        const from = calendarDay(tourDates.defaultDateRange?.from);
        const to = calendarDay(tourDates.defaultDateRange?.to) ?? addYears(today, OPEN_ENDED_YEARS);
        const departure: Departure = {
            label: 'Flexible Schedule',
            dateRange: { from: toStoredDay(from ?? today), to: toStoredDay(to) },
            selectedPricingOptions: tourDates.selectedPricingOptions,
        };
        const start = from && from > today ? from : today;
        const count = Math.min(differenceInCalendarDays(to, start) + 1, 366 * OPEN_ENDED_YEARS);
        return Array.from({ length: Math.max(0, count) }, (_, i) => ({ day: addDays(start, i), departure }));
    }

    return generateDepartureInstances(tourDates).flatMap((departure) => {
        const day = calendarDay(departure.dateRange?.from);
        return day && day >= today ? [{ day, departure }] : [];
    });
}

/**
 * Generate recurring departure instances based on pattern
 * @param departure - Base departure with recurrence settings
 * @param durationDays - Tour duration in days
 * @returns Array of generated departure instances
 */
function generateRecurringInstances(
    departure: Departure,
    durationDays: number
): Departure[] {
    const instances: Departure[] = [];
    const startDate = calendarDay(departure.dateRange.from);
    const endDate = calendarDay(departure.recurrenceEndDate || departure.dateRange.to);
    if (!startDate || !endDate) return [departure];

    const addStep = departure.recurrencePattern ? RECURRENCE_STEPS[departure.recurrencePattern] : undefined;
    const every = Math.max(1, departure.recurrenceInterval || 1);
    const maxInstances = 1000; // Safety limit

    for (let i = 0; i < maxInstances; i++) {
        // Counted from the first day each time, so a monthly tour on the 31st doesn't drift to the 3rd.
        const day = addStep ? addStep(startDate, i * every) : startDate;
        if (day > endDate) break;
        instances.push({
            ...departure,
            dateRange: { from: toStoredDay(day), to: toStoredDay(addDays(day, durationDays - 1)) },
            isRecurring: false, // Mark as instance, not recurring
        });
        if (!addStep) break;
    }

    return instances;
}

const RECURRENCE_STEPS: Partial<Record<string, (day: Date, count: number) => Date>> = {
    daily: addDays,
    weekly: (day, count) => addDays(day, 7 * count),
    biweekly: (day, count) => addDays(day, 14 * count),
    monthly: addMonths,
    quarterly: (day, count) => addMonths(day, 3 * count),
    yearly: (day, count) => addMonths(day, 12 * count),
};

// ---------------------------------------------------------------------------
// Itinerary numbering
// ---------------------------------------------------------------------------

/**
 * "1", "2", "3", or "1A", "1B" when several entries are labelled as the same day.
 * Counts days like `day_number` in server-rs/src/route_map.rs, so the page and its map agree.
 */
export function itineraryLabels(itinerary: { day?: string | number | null }[]): string[] {
    let previous = -1;
    const days = itinerary.map(({ day }) => {
        const number = Number(/^(?:day)?\s*(\d+)/i.exec(String(day ?? '').trim())?.[1] ?? -1);
        previous = number >= Math.max(previous, 0) ? number : Math.max(previous, 0) + 1;
        return previous;
    });
    return days.map((day, index) => {
        if (days.filter((other) => other === day).length === 1) return String(day);
        return `${day}${String.fromCharCode(65 + index - days.indexOf(day))}`;
    });
}

/** One label for several stops at one spot: "2, 6", and "1–4" for days in a row. */
export function joinStopLabels(labels: string[]): string {
    const parts: string[] = [];
    for (let start = 0, end = 0; start < labels.length; start = end + 1) {
        end = start;
        while (/^\d+$/.test(labels[end]) && labels[end + 1] === String(Number(labels[end]) + 1)) end++;
        parts.push(...(end - start > 1 ? [`${labels[start]}–${labels[end]}`] : labels.slice(start, end + 1)));
    }
    return parts.join(', ');
}
