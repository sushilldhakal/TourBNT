'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Camera, Compass, Flower2, Gem, Globe, Landmark, MapPin, Mountain, PawPrint, Star, Users, Waves, type LucideIcon } from 'lucide-react';
import { Price } from '@/components/common/Price';
import { SaveTourHeart } from '@/components/tours/SaveTourButton';
import type { HomeTour } from '@/lib/api/home';
import { useHomeFeed } from '@/lib/queries/useHome';
import { tourRows } from '@/lib/tourRows';
import { getTourPricing } from '@/lib/tourPricing';
import { TripSearch } from './TripSearch';

/** The admin names trip types, so the picture goes by the words in the name. */
const ICONS: [RegExp, LucideIcon][] = [
    [/trek|hik|climb|mountain/i, Mountain],
    [/wild|safari|animal/i, PawPrint],
    [/raft|water|river|kayak/i, Waves],
    [/spirit|yoga|wellness|pilgrim/i, Flower2],
    [/cultur|heritage|histor|city/i, Landmark],
    [/famil/i, Users],
    [/luxur|honeymoon/i, Gem],
    [/photo/i, Camera],
];
const iconFor = (name: string) => ICONS.find(([words]) => words.test(name))?.[1] ?? Compass;

const ROW = 'flex snap-x scroll-px-5 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/** The top of the home page on a phone: search, trip types, places, then a row of tours for each trip type. */
export function MobileHome() {
    const { data } = useHomeFeed();
    const types = data?.categories ?? [];
    const places = data?.destinations ?? [];

    return (
        <>
            <div className="sticky top-0 z-30 border-b bg-background px-5 pb-2.5 pt-2">
                <TripSearch />
                <nav aria-label="Trip types" className={`${ROW} -mx-5 mt-3 gap-2 py-0.5`}>
                    <Chip href="/tours" icon={Globe}>All</Chip>
                    {types.map((type) => <Chip key={type.id} href={`/tours?type=${type.id}`} icon={iconFor(type.name)}>{type.name}</Chip>)}
                </nav>
            </div>

            <div className="space-y-9 pb-12 pt-6">
                {places.length > 0 && (
                    <Section title="Where to go in Nepal" href="/destinations" label="See all places">
                        <ul className={`${ROW} gap-3`}>
                            {places.map((place) => (
                                <li key={place.id} className="w-[116px] shrink-0 snap-start">
                                    <Link href={`/tours?destination=${place.id}`} className="block">
                                        <Photo src={place.coverImage} sizes="116px" className="h-[116px]"><MapPin className="h-8 w-8" aria-hidden="true" /></Photo>
                                        <span className="mt-2 block text-sm font-extrabold leading-tight">{place.name}</span>
                                        <span className="block text-[13px] text-muted-foreground">{place.city && place.city !== place.name ? place.city : place.country}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </Section>
                )}
                {tourRows(data?.tours ?? [], types).map((row) => (
                    <Section key={row.title} title={row.title} href={row.typeId ? `/tours?type=${row.typeId}` : '/tours'} label={`See all: ${row.title}`}>
                        <ul className={`${ROW} gap-3.5`}>
                            {row.tours.map((tour) => <TourSlide key={tour.id} tour={tour} />)}
                        </ul>
                    </Section>
                ))}
            </div>
        </>
    );
}

function Chip({ href, icon: Icon, children }: { href: string; icon: LucideIcon; children: ReactNode }) {
    return (
        <Link href={href} className="flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] border-[1.5px] bg-card pl-3 pr-4 text-[15px] font-bold">
            <Icon className="h-5 w-5 text-primary" aria-hidden="true" />{children}
        </Link>
    );
}

function Section({ title, href, label, children }: { title: string; href: string; label: string; children: ReactNode }) {
    return (
        <section>
            <div className="mb-3 flex items-center justify-between gap-4 px-5">
                <h2 className="text-[22px] font-bold leading-tight">{title}</h2>
                <Link href={href} aria-label={label} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-secondary text-primary"><ArrowRight className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" /></Link>
            </div>
            {children}
        </section>
    );
}

/** A rounded photo; the icon behind it shows when there is none. */
function Photo({ src, sizes, className, children }: { src?: string | null; sizes: string; className: string; children: ReactNode }) {
    return (
        <span className={`relative flex items-center justify-center overflow-hidden rounded-[22px] bg-secondary text-primary ${className}`}>
            {children}
            {src && <Image fill src={src} alt="" sizes={sizes} className="object-cover" />}
        </span>
    );
}

function TourSlide({ tour }: { tour: HomeTour }) {
    const { originalPrice, displayPrice, hasDiscount } = getTourPricing(tour);
    return (
        <li className="relative w-[212px] shrink-0 snap-start">
            <Link href={`/tours/${tour.id}`} className="block">
                <Photo src={tour.coverImage} sizes="212px" className="h-[190px]"><Mountain className="h-10 w-10" aria-hidden="true" /></Photo>
                <h3 className="mt-2.5 line-clamp-2 font-sans text-[15px] font-extrabold leading-snug tracking-normal">{tour.title}</h3>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <span>From {hasDiscount && <s><Price usd={originalPrice} /></s>} <strong className="text-foreground"><Price usd={displayPrice} /></strong></span>
                    {!!tour.averageRating && (
                        <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" /><span className="sr-only">Rated </span>{tour.averageRating.toFixed(1)}</span>
                    )}
                </p>
            </Link>
            {!!tour.days && <span className="absolute left-2.5 top-2.5 rounded-[10px] bg-card px-2.5 py-1 text-[13px] font-extrabold">{tour.days} day{tour.days === 1 ? '' : 's'}</span>}
            <SaveTourHeart tourId={tour.id} title={tour.title} className="absolute right-1 top-1" />
        </li>
    );
}
