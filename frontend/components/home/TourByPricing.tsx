"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Price } from "@/components/common/Price";
import {
    CarouselWithPlugins,
    CarouselApi,
    CarouselContent,
    CarouselItem,
} from "@/components/ui/carousel-with-plugins-lazy";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { useHomeFeed } from "@/lib/queries/useHome";
import { getTourPricing } from "@/lib/tourPricing";
import { TourTile } from "./LatestTour";

// Kept outside the component: new objects on every render would restart the carousel.
const CAROUSEL_OPTIONS = { align: "start", loop: true, axis: "y", dragFree: true } as const;
const AUTO_SCROLL = { playOnInit: true, stopOnInteraction: false, stopOnMouseEnter: true, stopOnFocusIn: true, speed: 0.5 };

const TourByPricing = () => {
    // null: every offer fits, so there is nothing to scroll.
    const [progress, setProgress] = useState<number | null>(null);
    const [api, setApi] = useState<CarouselApi | null>(null);
    const reducedMotion = useReducedMotion();
    const { data } = useHomeFeed();

    useEffect(() => {
        if (!api) return;
        const update = () => {
            const last = api.scrollSnapList().length - 1;
            setProgress(last > 0 ? (api.selectedScrollSnap() / last) * 100 : null);
        };
        api.on("select", update);
        api.on("reInit", update);
        update();
        return () => {
            api.off("select", update);
            api.off("reInit", update);
        };
    }, [api]);

    // Tours whose price is really reduced, biggest saving first.
    const offers = useMemo(() =>
        (data?.tours ?? [])
            .map((tour) => ({ tour, pricing: getTourPricing(tour) }))
            .filter(({ pricing }) => pricing.hasDiscount)
            .sort((a, b) => b.pricing.discountPercentage - a.pricing.discountPercentage), [data?.tours]);

    return (
        <div className="flex h-full flex-col">
            <h2 className="mb-6 text-2xl font-bold leading-10">Offered Tours</h2>
            {offers.length === 0 ? (
                <p className="rounded-xl border bg-card p-6 text-muted-foreground">No offers right now. Check back soon.</p>
            ) : offers.length <= 2 ? (
                // The same cards in the same two rows as the tours next to them.
                <div className="grid flex-1 gap-4 sm:max-lg:grid-cols-2">
                    {offers.map(({ tour }) => <TourTile key={tour.id} tour={tour} />)}
                </div>
            ) : (
                <div className="relative min-h-[560px] flex-1">
                    <CarouselWithPlugins
                        // A new key rebuilds the carousel with or without its auto-scroll plugin.
                        key={reducedMotion ? "still" : "moving"}
                        setApi={setApi}
                        opts={CAROUSEL_OPTIONS}
                        autoplayConfig={false}
                        autoScrollConfig={reducedMotion ? undefined : AUTO_SCROLL}
                        orientation="vertical"
                        className="absolute inset-y-0 left-0 right-4 [&_[data-slot=carousel-content]]:h-full"
                    >
                        <CarouselContent className="mt-0 h-full">
                            {offers.map(({ tour, pricing }) => (
                                <CarouselItem key={tour.id} className="basis-auto pt-0">
                                    <Link href={`/tours/${tour.id}`} className="group flex h-48 items-center gap-4 border-b">
                                        <span className="relative h-40 w-32 shrink-0 overflow-hidden rounded-lg bg-muted">
                                            {tour.coverImage && (
                                                <Image fill src={tour.coverImage} alt="" sizes="128px" className="object-cover" />
                                            )}
                                        </span>
                                        <span className="flex min-w-0 flex-col items-start gap-2">
                                            <h3 className="line-clamp-3 font-semibold leading-snug group-hover:text-primary">{tour.title}</h3>
                                            <span className="rounded bg-green-700 px-2 py-0.5 text-sm font-semibold text-white">
                                                {pricing.discountPercentage}% Off
                                            </span>
                                            <span className="flex flex-wrap items-baseline gap-x-2">
                                                <strong className="text-xl"><Price usd={pricing.displayPrice} /></strong>
                                                <s className="text-sm text-muted-foreground"><Price usd={pricing.originalPrice} /></s>
                                            </span>
                                        </span>
                                    </Link>
                                </CarouselItem>
                            ))}
                        </CarouselContent>
                    </CarouselWithPlugins>
                    {progress !== null && <div className="absolute inset-y-0 right-0 w-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <div className="w-full rounded-full bg-primary transition-[height] duration-1000" style={{ height: `${progress}%` }} />
                    </div>}
                </div>
            )}
        </div>
    );
};

export default TourByPricing;
