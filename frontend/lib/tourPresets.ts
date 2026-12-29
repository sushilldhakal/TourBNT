import { calendarDay } from '@/lib/calendarDay';
import type { EditorDateRange, EditorDates, EditorDiscount, EditorItineraryDay, EditorPricingOption, PricingCategory, ScheduleType } from '@/types/tourEditor';
import type { RecurrencePattern } from '@/types/types';

// Presets are stored in their own shapes; these turn them into what the tour editor holds.

interface StoredRange { from?: string | Date; to?: string | Date }
type TextKind = 'description' | 'include' | 'exclude' | 'outline';
export const TEXT_KINDS: readonly TextKind[] = ['description', 'include', 'exclude', 'outline'];

const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const CATEGORIES: readonly PricingCategory[] = ['adult', 'child', 'senior', 'student', 'custom'];
const SCHEDULES: readonly ScheduleType[] = ['flexible', 'fixed', 'multiple'];

const rangeOf = (range?: StoredRange | null): EditorDateRange | undefined => {
    const from = calendarDay(range?.from);
    const to = calendarDay(range?.to);
    return from && to ? { from, to } : undefined;
};

/** A text preset fills the one text it was written for. */
export const presetTexts = (data: Record<string, unknown>): [TextKind, unknown][] =>
    TEXT_KINDS.filter((kind) => data[kind] != null && data[kind] !== '').map((kind) => [kind, data[kind]]);

export interface PresetDay { day?: string; title?: string; description?: string; destination?: string; destinationId?: string }
export const presetDays = (days: PresetDay[]): EditorItineraryDay[] =>
    days.map((d, i) => ({
        day: d.day || `Day ${i + 1}`,
        title: d.title ?? '',
        description: d.description ?? '',
        destination: d.destination ?? '',
        ...(d.destinationId ? { destinationId: d.destinationId } : {}),
        partners: [],
    }));

export interface PresetOption {
    name?: string;
    category?: string;
    customCategory?: string;
    basePrice?: number;
    paxRange?: { min?: number; max?: number };
    discountEnabled?: boolean;
    discount?: { discountEnabled?: boolean; type?: string; value?: number; dateRange?: StoredRange };
}
/** Presets keep a tier's price as basePrice. */
export const presetOption = (o: PresetOption): EditorPricingOption => ({
    id: newId(),
    name: o.name ?? '',
    category: CATEGORIES.find((c) => c === o.category) ?? 'adult',
    customCategory: o.customCategory ?? '',
    price: o.basePrice ?? 0,
    paxRange: { min: o.paxRange?.min || 1, max: o.paxRange?.max || 22 },
    discount: { ...presetDiscount(undefined, o.discount ?? {}), discountEnabled: Boolean(o.discountEnabled ?? o.discount?.discountEnabled) },
});

export const presetDiscount = (now: EditorDiscount | undefined, p: { type?: string; value?: number | string; dateRange?: StoredRange | null }): EditorDiscount => ({
    ...now,
    discountEnabled: true,
    type: p.type === 'price' ? 'price' : 'percentage',
    value: Number(p.value) || 0,
    dateRange: rangeOf(p.dateRange),
});

export interface PresetDates {
    type?: string;
    days?: number;
    nights?: number;
    capacity?: number;
    dateRange?: StoredRange;
    departures?: (StoredRange & { label?: string; capacity?: number; dateRange?: StoredRange })[];
    recurrence?: { enabled?: boolean; pattern?: string; interval?: number; endDate?: string };
}
export const presetDates = (now: EditorDates, p: PresetDates): EditorDates => ({
    ...now,
    scheduleType: SCHEDULES.find((s) => s === p.type) ?? now.scheduleType,
    days: p.days ?? now.days,
    nights: p.nights ?? now.nights,
    dateRange: rangeOf(p.dateRange) ?? now.dateRange,
    departures: p.departures?.map((d, i) => ({
        id: newId(),
        label: d.label || `Departure ${i + 1}`,
        dateRange: rangeOf(d.dateRange ?? d),
        isRecurring: false,
        pricingCategory: [],
        capacity: d.capacity ?? p.capacity,
    })) ?? now.departures,
    ...(p.recurrence?.enabled ? {
        isRecurring: true,
        recurrencePattern: (p.recurrence.pattern ?? 'daily') as RecurrencePattern,
        recurrenceInterval: p.recurrence.interval ?? 1,
        recurrenceEndDate: calendarDay(p.recurrence.endDate),
    } : {}),
});
