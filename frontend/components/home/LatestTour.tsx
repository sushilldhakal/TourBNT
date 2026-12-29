"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, ThumbsUp } from "lucide-react";
import { Price } from "@/components/common/Price";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel-lazy";
import { useHomeFeed } from "@/lib/queries/useHome";
import { getTourPricing } from "@/lib/tourPricing";
import type { Tour } from "@/types/types";
import { RatingStars } from "./RatingStars";

export function TourTile({ tour }: { tour: Tour }) {
    const { originalPrice, displayPrice, hasDiscount, discountPercentage } = getTourPricing(tour);
    const reviewCount = (tour as { approvedReviewCount?: number }).approvedReviewCount;

    return (
        <Link
            href={`/tours/${tour.id}`}
            className="group flex flex-1 flex-col overflow-hidden rounded-xl border bg-secondary transition-shadow hover:shadow-lg"
        >
            <span className="relative block h-44 shrink-0 overflow-hidden bg-muted">
                {tour.coverImage && (
                    <Image
                        fill
                        src={tour.coverImage}
                        alt=""
                        sizes="(max-width: 768px) 85vw, (max-width: 1024px) 45vw, 280px"
                        className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                    />
                )}
            </span>
            <span className="flex flex-1 flex-col gap-2 p-4">
                <h3 className="line-clamp-2 text-lg font-semibold leading-snug">{tour.title}</h3>
                {tour.duration && (
                    <span className="flex items-center gap-1.5 text-sm">
                        <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />{tour.duration}
                    </span>
                )}
                <span className="line-clamp-2 text-[15px] text-muted-foreground">{tour.excerpt}</span>
                <span className="mt-auto pt-1"><RatingStars rating={tour.averageRating} count={reviewCount} /></span>
                <span className="flex min-h-16 items-center justify-between gap-2 border-t pt-3">
                    <span className="text-sm text-muted-foreground">From</span>
                    <span className="flex flex-col items-end leading-tight">
                        {hasDiscount && (
                            <span className="flex items-center gap-2 text-sm">
                                <s className="text-muted-foreground"><Price usd={originalPrice} /></s>
                                <span className="rounded bg-green-700 px-1.5 py-0.5 text-xs font-semibold text-white">-{discountPercentage}%</span>
                            </span>
                        )}
                        <strong className={`text-xl ${hasDiscount ? "text-green-700 dark:text-green-400" : "text-primary"}`}>
                            <Price usd={displayPrice} />
                        </strong>
                    </span>
                </span>
            </span>
        </Link>
    );
}

const LatestTour = () => {
    const [api, setApi] = useState<CarouselApi | null>(null);
    const { data } = useHomeFeed();

    // Two tours per column, so the section shows six at once on a desktop screen.
    const columns = useMemo(() => {
        const sorted = [...(data?.tours ?? [])]
            .sort((a: Tour, b: Tour) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 10);
        return Array.from({ length: Math.ceil(sorted.length / 2) }, (_, i) => sorted.slice(i * 2, i * 2 + 2));
    }, [data?.tours]);

    return (
        <div className="relative w-full">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-2xl font-bold md:text-3xl">
                    <ThumbsUp className="h-7 w-7 text-primary" aria-hidden="true" />Top Vacation Tours
                </h2>
                <div className="flex items-center gap-2">
                    <Link href="/tours" className="mr-2 py-2 font-medium text-primary hover:underline">View All</Link>
                    <Button variant="outline" size="icon" className="rounded-full" aria-label="Previous tours" onClick={() => api?.scrollPrev()}>
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" className="rounded-full" aria-label="Next tours" onClick={() => api?.scrollNext()}>
                        <ChevronRight className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            <Carousel setApi={setApi} opts={{ align: "start" }} className="w-full">
                <CarouselContent className="-ml-4">
                    {columns.map((column) => (
                        <CarouselItem key={column[0].id} className="flex basis-[85%] flex-col gap-4 pl-4 sm:basis-1/2 lg:basis-1/3">
                            {column.map((tour) => <TourTile key={tour.id} tour={tour} />)}
                        </CarouselItem>
                    ))}
                </CarouselContent>
            </Carousel>
        </div>
    );
};

export default LatestTour;
