"use client";

import * as React from "react";
import { useHomeFeed } from "@/lib/queries/useHome";
import { Star, Quote } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import {
    CarouselWithPlugins,
    CarouselContent,
    CarouselItem,
    CarouselNext,
    CarouselPrevious,
    type CarouselApi,
} from "@/components/ui/carousel-with-plugins-lazy";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { Review } from "@/types/types";
import Link from "next/link";
import { ContentContainer } from "@/components/layout/PublicLayoutClient";

// Kept outside the component: new objects on every render would restart the carousel and its timer.
const CAROUSEL_OPTIONS = { loop: true, align: "center" } as const;
const AUTOPLAY = { delay: 5000, stopOnInteraction: false, stopOnMouseEnter: true, stopOnFocusIn: true };

const ReviewSlider = () => {
    const reducedMotion = useReducedMotion();
    const [api, setApi] = React.useState<CarouselApi>();
    const [current, setCurrent] = React.useState(0);
    // Dots: one per scroll position, once the carousel is ready.
    const count = api ? api.scrollSnapList().length : 0;

    const { data, isPending, isError } = useHomeFeed();
    const approvedReviews = React.useMemo(() => {
        const list = data?.reviews ?? [];
        if (!list.length) return [];
        return [...list].sort((a: Review, b: Review) => {
            if (a.likes != null && b.likes != null && a.likes !== b.likes) return b.likes - a.likes;
            if (a.views != null && b.views != null && a.views !== b.views) return b.views - a.views;
            return new Date((b.createdAt as string) || 0).getTime() - new Date((a.createdAt as string) || 0).getTime();
        }).slice(0, 9);
    }, [data?.reviews]);

    const renderStars = (rating: number) => {
        return Array(5).fill(0).map((_, i) => (
            <Star key={i} className={cn("w-4 h-4", i < rating ? "text-yellow-400 fill-yellow-400" : "text-muted-foreground/30")} />
        ));
    };

    React.useEffect(() => {
        if (!api) return;
        const onSelect = () => setCurrent(api.selectedScrollSnap());
        api.on("select", onSelect);
        return () => { api.off("select", onSelect); };
    }, [api]);

    if (isPending) {
        return (
            <div className="py-16 bg-primary/5 w-full">
                <ContentContainer className="px-4 transition-all duration-300">
                    <div className="text-center mb-10">
                        <h2 className="text-3xl font-bold">What Our Customers Say</h2>
                        <p className="text-muted-foreground mt-2">Read testimonials from our satisfied travelers</p>
                    </div>
                    <div className="flex justify-center items-center h-64">
                        <div className="animate-pulse flex flex-col items-center">
                            <div className="w-64 h-32 bg-muted rounded-lg mb-4"></div>
                            <div className="w-40 h-4 bg-muted rounded mb-2"></div>
                            <div className="w-20 h-4 bg-muted rounded"></div>
                        </div>
                    </div>
                </ContentContainer>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="py-16 bg-primary/5 w-full">
                <ContentContainer className="px-4 transition-all duration-300">
                    <div className="text-center mb-10">
                        <h2 className="text-3xl font-bold">What Our Customers Say</h2>
                        <p className="text-muted-foreground mt-2">Read testimonials from our satisfied travelers</p>
                    </div>
                    <div className="flex justify-center items-center h-64">
                        <div className="text-center">
                            <p className="text-muted-foreground">Unable to load reviews at this time.</p>
                            <p className="text-sm text-muted-foreground mt-2">Please check back later.</p>
                        </div>
                    </div>
                </ContentContainer>
            </div>
        );
    }

    if (approvedReviews.length === 0) {
        return (
            <div className="py-16 bg-primary/5 w-full">
                <ContentContainer className="px-4 transition-all duration-300">
                    <div className="text-center mb-10">
                        <h2 className="text-3xl font-bold">What Our Customers Say</h2>
                        <p className="text-muted-foreground mt-2">Read testimonials from our satisfied travelers</p>
                    </div>
                    <div className="flex justify-center items-center h-64">
                        <div className="text-center">
                            <p className="text-muted-foreground">No reviews available yet.</p>
                            <p className="text-sm text-muted-foreground mt-2">Be the first to share your experience!</p>
                        </div>
                    </div>
                </ContentContainer>
            </div>
        );
    }

    return (
        <div className="py-16 bg-primary/5 w-full">
            <ContentContainer className="px-4 transition-all duration-300">
                <div className="text-center mb-10">
                    <h2 className="text-3xl font-bold">What Our Customers Say</h2>
                    <p className="text-muted-foreground mt-2">Read testimonials from our satisfied travelers</p>
                </div>
                <div className="relative mx-auto">
                    <CarouselWithPlugins setApi={setApi} className="w-full" opts={CAROUSEL_OPTIONS} autoplayConfig={reducedMotion ? false : AUTOPLAY}>
                        <CarouselContent>
                            {approvedReviews.map((review: Review, index: number) => (
                                <CarouselItem key={(review as { id?: string; _id?: string }).id ?? (review as { _id?: string })._id ?? index} className="md:basis-2/3 lg:basis-2/5 pl-4">
                                    <div className={cn("transition-transform duration-300 ease-in-out h-full", current === index ? "scale-100 opacity-100" : "scale-[.82] opacity-45")}>
                                        <Card className="h-full shadow-lg hover:shadow-xl transition-all duration-300 overflow-hidden pt-0 border border-primary/10">
                                            <CardContent className="p-0">
                                                <div className="h-3 pb-3 bg-gradient-to-r from-primary/80 to-primary/40"></div>
                                                <div className="p-6 relative">
                                                    <div className="absolute -top-2 -right-2 w-12 h-12 flex items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-primary/5 shadow-xs">
                                                        <Quote className="h-5 w-5 text-primary/60" />
                                                    </div>
                                                    <div className="flex mb-4">{renderStars(review.rating || 0)}</div>
                                                    <p className="text-muted-foreground text-base mb-6 italic line-clamp-4 leading-relaxed">&quot;{review.comment || 'No comment provided.'}&quot;</p>
                                                    <div className="w-16 h-1 bg-gradient-to-r from-primary/60 to-primary/20 rounded-full mb-4"></div>
                                                    <div className="flex items-center">
                                                        <Avatar className="h-12 w-12 border-2 border-primary/10 shadow-md">
                                                            <AvatarImage src={review.user?.avatar || ''} alt={review.user?.name || 'User'} />
                                                            <AvatarFallback className="bg-primary/10 text-primary font-medium">{review.user?.name ? review.user.name.charAt(0) : 'U'}</AvatarFallback>
                                                        </Avatar>
                                                        <div className="ml-3">
                                                            <p className="font-semibold text-foreground">{review.user?.name || 'Anonymous'}</p>
                                                            <div className="flex items-center text-xs text-muted-foreground mt-1">
                                                                {review.tourId ? (
                                                                    <Link href={`/tours/${review.tourId}`} className="font-medium text-primary/80 hover:underline">
                                                                        {review.tourTitle || 'Unknown Tour'}
                                                                    </Link>
                                                                ) : (
                                                                    <span className="font-medium text-primary/80">{review.tourTitle || 'Unknown Tour'}</span>
                                                                )}
                                                                <span className="mx-2">•</span>
                                                                <span>{review.createdAt ? new Date(review.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'Unknown date'}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    </div>
                                </CarouselItem>
                            ))}
                        </CarouselContent>
                        <CarouselPrevious className="left-2" />
                        <CarouselNext className="right-2" />
                    </CarouselWithPlugins>
                    <div className="flex justify-center gap-1 mt-6">
                        {Array.from({ length: count }).map((_, index) => (
                            <button key={index} className={cn("relative flex h-8 w-8 items-center justify-center transition-all duration-500 ease-in-out", current === index ? "scale-110" : "hover:scale-105")} onClick={() => api?.scrollTo(index)} aria-label={`Go to slide ${index + 1}`}>
                                {current === index ? (
                                    <div className="h-5 w-5 rounded-full bg-primary shadow-md transition-all duration-500 ease-in-out"></div>
                                ) : (
                                    <div className="h-4 w-4 rounded-full border-2 border-primary/30 flex items-center justify-center transition-all duration-500 ease-in-out">
                                        <div className="h-1.5 w-1.5 rounded-full bg-primary/50 transition-all duration-500 ease-in-out"></div>
                                    </div>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </ContentContainer>
        </div>
    );
};

export default ReviewSlider;
