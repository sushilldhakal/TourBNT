'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format, parseISO, startOfToday } from 'date-fns';
import { Compass, Loader2, MapPin, Minus, Plus, Search, X } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar-lazy';
import { listFrom } from '@/lib/api/apiClient';
import type { Place } from '@/lib/api/home';
import { getTours } from '@/lib/api/tours';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { useApprovedDestinations } from '@/lib/queries';
import { queryKeys } from '@/lib/queries/queryKeys';
import { buildTourSearchUrl } from '@/lib/tourSearchUrl';
import { ANY_TRIP, MAX_GUESTS, TRIP_LENGTHS, tripFilters, tripMonths, whenLabel, whoLabel, type Trip } from '@/lib/tripSearch';
import { cn } from '@/lib/utils';

type Step = 'where' | 'when' | 'who';

interface TripSearchProps {
    /** The search already showing on the page. */
    trip?: Trip;
    /** Filters the page has that this search doesn't ask about; they stay on. */
    keep?: { categoryId?: string; priceRange?: [number, number] };
}

/** The places a visitor may mean by what they typed. */
const matching = (places: Place[], typed: string) =>
    places.filter((d) => `${d.name} ${d.city ?? ''} ${d.region ?? ''}`.toLowerCase().includes(typed.trim().toLowerCase()));

const place = (d: Place) => [d.city, d.country].filter((part) => part && part !== d.name).join(', ');

/** Search on a phone: one button that opens where, when and who, one at a time. */
export function TripSearch({ trip = ANY_TRIP, keep }: TripSearchProps) {
    const [open, setOpen] = useState(false);
    const { data } = useApprovedDestinations();
    const destinations = listFrom<Place>(data, 'data', 'items');
    const where = destinations.find((d) => d.id === trip.destinationId)?.name || trip.keyword;

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="flex min-h-[62px] w-full items-center gap-3 rounded-[20px] border bg-card py-2 pl-[18px] pr-2 text-left shadow-[0_6px_20px_rgba(11,47,69,.12)]">
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-extrabold">{where || 'Where to in Nepal?'}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                        {whenLabel(trip) || 'Any time'} · {whoLabel(trip.adults + trip.children) || 'Any group'}
                    </span>
                </span>
                <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
                    <Search className="h-[22px] w-[22px]" strokeWidth={2.6} aria-hidden="true" />
                </span>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Content
                    aria-describedby={undefined}
                    className="public-site fixed inset-0 z-[90] flex flex-col bg-secondary text-foreground outline-none animate-[fade-in_.2s_ease-out] motion-reduce:animate-none"
                    // Opening the keyboard straight away would cover the suggestions.
                    onOpenAutoFocus={(event) => event.preventDefault()}
                >
                    <TripForm start={trip} keep={keep} destinations={destinations} onDone={() => setOpen(false)} />
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function TripForm({ start, keep, destinations, onDone }: { start: Trip; keep: TripSearchProps['keep']; destinations: Place[]; onDone: () => void }) {
    const router = useRouter();
    const [trip, setTrip] = useState(start);
    const [kept, setKept] = useState(keep);
    const [step, setStep] = useState<Step>('where');
    const change = (part: Partial<Trip>) => setTrip((now) => ({ ...now, ...part }));
    const guests = trip.adults + trip.children;

    const [minPrice, maxPrice] = kept?.priceRange ?? [];
    const filters = { ...tripFilters({ ...trip, keyword: useDebouncedValue(trip.keyword, 300) }), category: kept?.categoryId, minPrice, maxPrice };
    const count = useQuery({
        queryKey: [...queryKeys.tours.all(), 'trip-count', filters],
        queryFn: () => getTours({ limit: 1, filters }),
        placeholderData: keepPreviousData,
    });
    const total = count.data?.totalTours;
    // "Annap" finds no tour by name, but does find the Annapurna Region just above the button.
    const pickPlace = step === 'where' && !!trip.keyword.trim() && matching(destinations, trip.keyword).length > 0;

    const show = () => {
        const { destination, startDate, endDate, ...rest } = tripFilters(trip);
        router.push(buildTourSearchUrl({
            ...rest,
            destinationId: destination,
            from: startDate ? parseISO(startDate) : undefined,
            to: endDate ? parseISO(endDate) : undefined,
            categoryId: kept?.categoryId,
            priceRange: kept?.priceRange,
        }));
        onDone();
    };

    return (
        <>
            <div className="flex items-center justify-between py-3.5 pl-5 pr-4">
                <Dialog.Title className="text-2xl font-bold">Find your trip</Dialog.Title>
                <Dialog.Close aria-label="Close search" className="flex h-[46px] w-[46px] items-center justify-center rounded-[15px] bg-card">
                    <X className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                </Dialog.Close>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-3 pb-3">
                <Part open={step === 'where'} label="Where" title="Where to?" value={destinations.find((d) => d.id === trip.destinationId)?.name || trip.keyword || 'Anywhere in Nepal'} onOpen={() => setStep('where')}>
                    <Where trip={trip} destinations={destinations} onDone={onDone} onType={(keyword) => change({ keyword, destinationId: '' })} onPick={(part) => { change(part); setStep('when'); }} />
                </Part>
                <Part open={step === 'when'} label="When" title="When are you going?" value={whenLabel(trip) || 'Add dates'} onOpen={() => setStep('when')}>
                    <When trip={trip} onChange={change} onMonth={(part) => { change(part); setStep('who'); }} />
                </Part>
                <Part open={step === 'who'} label="Who" title="Who’s coming?" value={whoLabel(guests) || 'Add travellers'} onOpen={() => setStep('who')} short>
                    <Counter name="Adults" note="Age 13 or over" value={trip.adults} full={guests >= MAX_GUESTS} onChange={(adults) => change({ adults })} />
                    <Counter name="Children" note="Age 12 or under" value={trip.children} full={guests >= MAX_GUESTS} onChange={(children) => change({ children })} />
                </Part>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-4 bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <button type="button" className="h-12 font-extrabold underline underline-offset-4" onClick={() => { setTrip(ANY_TRIP); setKept(undefined); setStep('where'); }}>Clear all</button>
                <button type="button" onClick={show} disabled={total === 0} className="flex h-[54px] items-center gap-2.5 rounded-[18px] bg-primary px-6 font-extrabold text-primary-foreground disabled:bg-muted disabled:text-muted-foreground">
                    {count.isFetching ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Search className="h-5 w-5" strokeWidth={2.8} aria-hidden="true" />}
                    <span aria-live="polite">{total === undefined ? 'Search' : total === 0 ? (pickPlace ? 'Pick a place' : 'No trips match') : `Show ${total} trip${total === 1 ? '' : 's'}`}</span>
                </button>
            </div>
        </>
    );
}

/** One question: a card when it is being answered, else a row with the answer. */
function Part({ open, label, title, value, onOpen, short, children }: { open: boolean; label: string; title: string; value: string; onOpen: () => void; short?: boolean; children: ReactNode }) {
    if (!open) {
        return (
            <button type="button" onClick={onOpen} className="flex min-h-[60px] shrink-0 items-center justify-between gap-4 rounded-[20px] bg-card px-5 text-left">
                <span className="font-semibold text-muted-foreground">{label}</span>
                <span className="truncate font-bold">{value}</span>
            </button>
        );
    }
    return (
        <section className={cn('flex min-h-0 flex-col gap-4 overflow-y-auto rounded-[26px] bg-card p-5 shadow-[0_10px_28px_rgba(11,47,69,.13)]', !short && 'flex-1')}>
            <h3 className="shrink-0 text-2xl font-bold leading-tight">{title}</h3>
            {children}
        </section>
    );
}

function Where({ trip, destinations, onType, onPick, onDone }: { trip: Trip; destinations: Place[]; onType: (keyword: string) => void; onPick: (part: Partial<Trip>) => void; onDone: () => void }) {
    const typed = trip.keyword.trim();
    const words = useDebouncedValue(typed, 300);
    const matches = useQuery({
        queryKey: [...queryKeys.tours.all(), 'trip-matches', words],
        queryFn: () => getTours({ limit: 5, filters: { keyword: words } }),
        enabled: words.length > 1,
        placeholderData: keepPreviousData,
    });
    const places = matching(destinations, typed);

    return (
        <>
            <label className="flex h-14 shrink-0 items-center gap-3 rounded-2xl border-[1.5px] border-muted-foreground/70 px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
                <Search className="h-5 w-5 shrink-0 text-primary" strokeWidth={2.6} aria-hidden="true" />
                <input
                    type="search"
                    enterKeyHint="next"
                    value={trip.keyword}
                    onChange={(event) => onType(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') onPick({}); }}
                    aria-label="Search places or trips"
                    placeholder="Search places or trips"
                    className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                />
            </label>
            <ul className="-mx-2">
                <li>
                    <Option onClick={() => onPick(typed ? {} : ANY_PLACE)} title={typed ? `Search “${typed}”` : 'Anywhere in Nepal'} note={typed ? 'In every trip' : 'See every trip'}>
                        {typed ? <Search className="h-6 w-6" aria-hidden="true" /> : <Compass className="h-6 w-6" aria-hidden="true" />}
                    </Option>
                </li>
                {places.map((d) => (
                    <li key={d.id}>
                        <Option onClick={() => onPick({ destinationId: d.id, keyword: '' })} chosen={d.id === trip.destinationId} title={d.name} note={place(d)} image={d.coverImage}>
                            <MapPin className="h-6 w-6" aria-hidden="true" />
                        </Option>
                    </li>
                ))}
                {words.length > 1 && typed && matches.data?.data.map((tour) => (
                    <li key={tour.id}>
                        <Link href={`/tours/${tour.id}`} onClick={onDone} className={OPTION}>
                            <Thumb image={tour.coverImage}><Compass className="h-6 w-6" aria-hidden="true" /></Thumb>
                            <span className="min-w-0"><span className="block font-extrabold">{tour.title}</span><span className="block text-sm text-muted-foreground">Open this trip</span></span>
                        </Link>
                    </li>
                ))}
            </ul>
        </>
    );
}

const ANY_PLACE = { destinationId: '', keyword: '' };
const OPTION = 'flex w-full items-center gap-3.5 rounded-2xl p-2 text-left';

function Option({ onClick, title, note, image, chosen, children }: { onClick: () => void; title: string; note: string; image?: string | null; chosen?: boolean; children: ReactNode }) {
    return (
        <button type="button" onClick={onClick} className={cn(OPTION, chosen && 'bg-secondary')}>
            <Thumb image={image}>{children}</Thumb>
            <span className="min-w-0"><span className="block font-extrabold">{title}</span><span className="block text-sm text-muted-foreground">{note}</span></span>
        </button>
    );
}

/** A small photo, with an icon behind it for places that have none. */
function Thumb({ image, children }: { image?: string | null; children: ReactNode }) {
    return (
        <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[15px] bg-secondary text-primary">
            {children}
            {image && <Image fill src={image} alt="" sizes="56px" className="object-cover" />}
        </span>
    );
}

const CHOICE = 'rounded-2xl border-[1.5px] font-bold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground';

function When({ trip, onChange, onMonth }: { trip: Trip; onChange: (part: Partial<Trip>) => void; onMonth: (part: Partial<Trip>) => void }) {
    const today = startOfToday();
    const months = tripMonths(today, 8);
    const isMonth = months.some((m) => m.startDate === trip.startDate && m.endDate === trip.endDate);
    const [exact, setExact] = useState(!!trip.startDate && !isMonth);
    const from = trip.startDate ? parseISO(trip.startDate) : undefined;

    return (
        <>
            <div className="shrink-0" role="group" aria-label="Trip length">
                <p className="mb-2 text-[15px] font-bold">Trip length</p>
                <div className="grid grid-cols-4 gap-2">
                    {TRIP_LENGTHS.map((l) => (
                        <button key={l.value} type="button" aria-pressed={trip.length === l.value} onClick={() => onChange({ length: l.value })} className={cn(CHOICE, 'h-11 text-sm')}>{l.label}</button>
                    ))}
                </div>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-1 rounded-2xl bg-secondary p-1">
                {[false, true].map((choice) => (
                    <button key={String(choice)} type="button" aria-pressed={exact === choice} onClick={() => setExact(choice)} className="h-11 rounded-[13px] font-extrabold aria-pressed:bg-card">{choice ? 'Exact dates' : 'Pick a month'}</button>
                ))}
            </div>
            {exact ? (
                <Calendar
                    mode="range"
                    selected={from && !isMonth ? { from, to: trip.endDate ? parseISO(trip.endDate) : undefined } : undefined}
                    onSelect={(range) => onChange({ startDate: range?.from ? format(range.from, 'yyyy-MM-dd') : '', endDate: range?.to ? format(range.to, 'yyyy-MM-dd') : '' })}
                    defaultMonth={from ?? today}
                    startMonth={today}
                    disabled={{ before: today }}
                    className="mx-auto w-full max-w-[340px] bg-transparent p-0 [--cell-size:2.6rem]"
                    classNames={{ root: 'w-full' }}
                />
            ) : (
                <div className="grid shrink-0 grid-cols-3 gap-2.5">
                    {[{ name: 'Any time', year: 'I’m flexible', startDate: '', endDate: '' }, ...months].map((m) => (
                        <button key={m.name + m.year} type="button" aria-pressed={!!m.startDate && m.startDate === trip.startDate && m.endDate === trip.endDate} onClick={() => onMonth({ startDate: m.startDate, endDate: m.endDate })} className={cn(CHOICE, 'h-[68px]')}>
                            <span className="block">{m.name}</span>
                            <span className="block text-[13px] font-normal">{m.year}</span>
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}

function Counter({ name, note, value, full, onChange }: { name: string; note: string; value: number; full: boolean; onChange: (value: number) => void }) {
    const button = 'flex h-[46px] w-[46px] items-center justify-center rounded-[15px] text-primary disabled:opacity-40';
    return (
        <div className="flex shrink-0 items-center justify-between border-t pt-3.5">
            <span><span className="block font-bold">{name}</span><span className="block text-sm text-muted-foreground">{note}</span></span>
            <span className="flex items-center gap-1.5">
                <button type="button" aria-label={`Fewer ${name.toLowerCase()}`} disabled={value === 0} onClick={() => onChange(value - 1)} className={cn(button, 'border-[1.5px] border-muted-foreground/60')}><Minus className="h-5 w-5" aria-hidden="true" /></button>
                <span className="w-9 text-center text-lg font-bold" aria-live="polite">{value}</span>
                <button type="button" aria-label={`More ${name.toLowerCase()}`} disabled={full} onClick={() => onChange(value + 1)} className={cn(button, 'bg-secondary')}><Plus className="h-5 w-5" aria-hidden="true" /></button>
            </span>
        </div>
    );
}
