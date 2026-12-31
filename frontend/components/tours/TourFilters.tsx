'use client';

import { ArrowUpDown, Calendar, Clock, DollarSign, Grid, List, MapPin, Search, Tag, Users, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Category, Destination } from '@/types/types';
import type { PriceBand } from '@/lib/priceBands';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

const SORTS = [
    { value: 'featured', label: 'Featured' },
    { value: 'price-low', label: 'Price: low to high' },
    { value: 'price-high', label: 'Price: high to low' },
    { value: 'rating', label: 'Best rated' },
    { value: 'date-new', label: 'Newest' },
    { value: 'name', label: 'Name: A to Z' },
];

interface TourFiltersProps {
    selectedCategory: string;
    selectedDestination: string;
    priceRange: string;
    keyword: string;
    /** The chosen travel dates as text, or an empty string. */
    dates: string;
    /** Trip length and number of travellers as text, or empty strings. */
    length: string;
    guests: string;
    viewMode: 'grid' | 'list';
    sort: string;
    /** Null while tours load. */
    resultCount: number | null;
    categories: Category[];
    destinations: Destination[];
    priceRanges: PriceBand[];
    onCategoryChange: (value: string) => void;
    onDestinationChange: (value: string) => void;
    onPriceRangeChange: (value: string) => void;
    onKeywordClear: () => void;
    onDatesClear: () => void;
    onLengthClear: () => void;
    onGuestsClear: () => void;
    onViewModeChange: (mode: 'grid' | 'list') => void;
    onSortChange: (value: string) => void;
    onReset: () => void;
}

const idOf = (item: { id?: string }) => (item as { _id?: string })._id ?? item.id ?? '';

export default function TourFilters(props: TourFiltersProps) {
    const { selectedCategory, selectedDestination, priceRange, keyword, dates, viewMode, sort, resultCount, categories, destinations, priceRanges } = props;

    const active: { key: string; icon: LucideIcon; label: string; clear: () => void }[] = [];
    if (keyword.trim()) active.push({ key: 'search', icon: Search, label: `“${keyword.trim()}”`, clear: props.onKeywordClear });
    if (selectedCategory !== 'all') active.push({ key: 'category', icon: Tag, label: categories.find((c) => idOf(c) === selectedCategory)?.name ?? 'Tour type', clear: () => props.onCategoryChange('all') });
    if (selectedDestination !== 'all') active.push({ key: 'destination', icon: MapPin, label: destinations.find((d) => idOf(d) === selectedDestination)?.name ?? 'Destination', clear: () => props.onDestinationChange('all') });
    if (priceRange !== 'all') active.push({ key: 'price', icon: DollarSign, label: priceRanges.find((p) => p.value === priceRange)?.label ?? 'Price', clear: () => props.onPriceRangeChange('all') });
    if (dates) active.push({ key: 'dates', icon: Calendar, label: dates, clear: props.onDatesClear });
    if (props.length) active.push({ key: 'length', icon: Clock, label: props.length, clear: props.onLengthClear });
    if (props.guests) active.push({ key: 'travellers', icon: Users, label: props.guests, clear: props.onGuestsClear });

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border bg-secondary/60 p-3 sm:grid-cols-3">
                <FilterSelect icon={Tag} name="Filter by category" value={selectedCategory} onChange={props.onCategoryChange} all="All Categories"
                    options={categories.map((c) => ({ value: idOf(c), label: c.name }))} className="col-span-2 sm:col-span-1" />
                <FilterSelect icon={MapPin} name="Filter by destination" value={selectedDestination} onChange={props.onDestinationChange} all="All Destinations"
                    options={destinations.map((d) => ({ value: idOf(d), label: d.name }))} />
                <FilterSelect icon={DollarSign} name="Filter by price range" value={priceRange} onChange={props.onPriceRangeChange} all="All Prices" options={priceRanges} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <p role="status" aria-live="polite" className="font-semibold">
                    {resultCount === null ? 'Loading tours…' : `${resultCount} tour${resultCount === 1 ? '' : 's'} found`}
                </p>
                <div className="flex items-center gap-2">
                    <Select value={sort} onValueChange={props.onSortChange}>
                        <SelectTrigger className="h-10 w-[215px] max-sm:w-[190px] bg-card [&>span]:flex-1 [&>span]:truncate [&>span]:text-left" aria-label="Sort tours">
                            <ArrowUpDown className="mr-2 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    <div className="hidden gap-1 rounded-md border bg-card p-0.5 sm:flex" role="group" aria-label="View mode">
                        <ViewButton label="Switch to grid view" pressed={viewMode === 'grid'} onClick={() => props.onViewModeChange('grid')}><Grid className="h-4 w-4" aria-hidden="true" /></ViewButton>
                        <ViewButton label="Switch to list view" pressed={viewMode === 'list'} onClick={() => props.onViewModeChange('list')}><List className="h-4 w-4" aria-hidden="true" /></ViewButton>
                    </div>
                </div>
            </div>

            {active.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    {active.map(({ key, icon: Icon, label, clear }) => (
                        <button
                            key={key}
                            type="button"
                            onClick={clear}
                            aria-label={`Remove ${key} filter: ${label}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 text-sm transition-colors hover:bg-primary/20"
                        >
                            <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{label}<X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    ))}
                    <button type="button" onClick={props.onReset} className="min-h-9 px-2 text-sm font-medium text-primary underline-offset-4 hover:underline">Clear all</button>
                </div>
            )}
        </div>
    );
}

function FilterSelect({ icon: Icon, name, value, onChange, all, options, className }: {
    icon: LucideIcon;
    name: string;
    value: string;
    onChange: (value: string) => void;
    all: string;
    options: { value: string; label: string }[];
    className?: string;
}) {
    return (
        <div className={className}>
            <Select value={value} onValueChange={onChange}>
                <SelectTrigger className="h-11 w-full bg-card [&>span]:flex-1 [&>span]:truncate [&>span]:text-left" aria-label={name}>
                    <Icon className="mr-2 h-4 w-4 shrink-0 text-primary max-sm:hidden" aria-hidden="true" />
                    <SelectValue placeholder={all} />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="all">{all}</SelectItem>
                    {options.filter((o) => o.value).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
            </Select>
        </div>
    );
}

function ViewButton({ label, pressed, onClick, children }: { label: string; pressed: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <Button type="button" variant={pressed ? 'default' : 'ghost'} size="sm" onClick={onClick} className="h-8 w-8 p-0" aria-label={label} aria-pressed={pressed}>
            {children}
        </Button>
    );
}
