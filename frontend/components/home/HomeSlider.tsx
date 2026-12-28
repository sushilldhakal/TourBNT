"use client";

import { useEffect, useState, useMemo } from "react";
import { Pause, Play } from "lucide-react";
import { useHomeFeed } from "@/lib/queries/useHome";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import RichTextRenderer from "@/components/RichTextRenderer";
import { ContentContainer } from "@/components/layout/PublicLayoutClient";
import { Price } from "@/components/common/Price";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { getTourPricing } from "@/lib/tourPricing";
import type { Tour } from "@/types/types";

const HomeSlider = () => {
    const { data, isPending } = useHomeFeed();

    const [current, setCurrent] = useState(0);
    const [progress, setProgress] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const [startX, setStartX] = useState(0);
    const [autoplayEnabled, setAutoplayEnabled] = useState(true);
    const [userPaused, setUserPaused] = useState(false);
    const reducedMotion = useReducedMotion();
    const playing = autoplayEnabled && !userPaused && !reducedMotion;
    const slideInterval = 8000;

    const sortedTours = useMemo(() => {
        const toursList = data?.tours ?? [];
        if (!toursList.length) return [];

        return [...toursList]
            .sort((a: Tour, b: Tour) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 5);
    }, [data?.tours]);

    useEffect(() => {
        if (!playing || sortedTours.length === 0) return;

        const startTime = Date.now();
        const endTime = startTime + slideInterval;

        const intervalId = setInterval(() => {
            const now = Date.now();
            const elapsed = now - startTime;
            const newProgress = (elapsed / slideInterval) * 100;

            if (now >= endTime) {
                setCurrent((prev) => (prev + 1) % sortedTours.length);
                setProgress(0);
                clearInterval(intervalId);
            } else {
                setProgress(newProgress);
            }
        }, 100);

        return () => clearInterval(intervalId);
    }, [playing, sortedTours.length, current]);

    // Go to a slide, restarting its progress bar.
    const goTo = (next: number | ((prev: number) => number)) => {
        setCurrent(next);
        setProgress(0);
    };

    useEffect(() => {
        const handleScroll = () => {
            const parallaxContainers = document.querySelectorAll('.parallax-container');
            parallaxContainers.forEach((container) => {
                const htmlElement = container as HTMLElement;
                const scrollPosition = window.pageYOffset;
                htmlElement.style.backgroundPositionY = `${scrollPosition * 0.5}px`;
            });
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const handleMouseEnter = () => setAutoplayEnabled(false);
    const handleMouseLeave = () => setAutoplayEnabled(true);

    const handleDragStart = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
        setIsDragging(true);
        setAutoplayEnabled(false);

        if ('touches' in e) {
            setStartX(e.touches[0].clientX);
        } else {
            setStartX(e.clientX);
        }
    };

    const handleDragMove = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
        if (!isDragging) return;

        const currentX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const diff = startX - currentX;

        if (Math.abs(diff) > 10) {
            e.preventDefault();
        }
    };

    const handleDragEnd = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
        if (!isDragging) return;

        const currentX = 'changedTouches' in e ? e.changedTouches[0].clientX : e.clientX;
        const diff = startX - currentX;

        if (Math.abs(diff) > 50) {
            if (diff > 0) {
                goTo((prev) => (prev + 1) % sortedTours.length);
            } else {
                goTo((prev) => (prev === 0 ? sortedTours.length - 1 : prev - 1));
            }
        }

        setIsDragging(false);
        setAutoplayEnabled(true);
    };

    const handleDragCancel = () => {
        if (isDragging) {
            setIsDragging(false);
            setAutoplayEnabled(true);
        }
    };

    if (isPending) {
        return (
            <div className="relative w-full max-w-full overflow-hidden">
                <div className="relative h-[540px] md:h-[clamp(700px,90vh,860px)]">
                    <Card className="h-full">
                        <CardContent className="flex items-center justify-center p-6 bg-gradient-to-r from-primary/80 to-secondary/80 h-full">
                            <span className="text-2xl font-semibold text-white">Loading tours...</span>
                        </CardContent>
                    </Card>
                </div>
            </div>
        );
    }

    return (
        <div
            className="relative w-full max-w-full overflow-hidden"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onMouseDown={handleDragStart}
            onMouseMove={handleDragMove}
            onMouseUp={handleDragEnd}
            onTouchStart={handleDragStart}
            onTouchMove={handleDragMove}
            onTouchEnd={handleDragEnd}
            onTouchCancel={handleDragCancel}
            style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
        >
            <div className="relative h-[540px] w-full md:h-[clamp(700px,90vh,860px)]">
                {sortedTours.map((tour: Tour, index: number) => {
                    const excerpt = tour.excerpt;
                    const description = tour.description;
                    const hasExcerpt = typeof excerpt === "string" && excerpt.trim().length > 0;
                    const maxExcerptLen = 300;
                    const excerptDisplay = hasExcerpt
                        ? (excerpt!.length > maxExcerptLen ? excerpt!.slice(0, maxExcerptLen).trim() + "…" : excerpt)
                        : null;
                    const descriptionContent =
                        excerptDisplay != null ? null : (description ?? "No description available.");

                    return (
                        <div
                            key={tour.id || index}
                            className={cn(
                                "absolute inset-0 h-full transition-[opacity,visibility] duration-1000 ease-in-out motion-reduce:transition-none",
                                current === index ? "visible opacity-100 z-10" : "invisible opacity-0 z-0",
                            )}
                        >
                            <div
                                className="h-full bg-center parallax-container bg-cover bg-no-repeat"
                                style={{
                                    backgroundImage: `url(${tour.coverImage})`,
                                }}
                            >
                                {/* Dark behind the text, clear over the rest of the photo */}
                                <div className="absolute inset-0 bg-black/45 md:bg-transparent md:bg-gradient-to-r md:from-black/80 md:via-black/50 md:to-black/5" />
                                <ContentContainer className="px-4 sm:px-6 lg:px-8 relative flex items-center h-full">
                                    <div className="relative z-10 flex w-full flex-col gap-4 px-6 text-white md:w-1/2 md:px-10">
                                        <h2 className="text-balance text-4xl font-bold leading-[1.08] lg:text-5xl xl:text-6xl">{tour.title}</h2>
                                        <div className="line-clamp-3 max-w-xl text-base md:text-lg">
                                            {excerptDisplay != null ? (
                                                <p className="m-0">{excerptDisplay}</p>
                                            ) : (
                                                <RichTextRenderer
                                                    content={descriptionContent}
                                                    className="text-white prose-headings:text-white prose-strong:text-white prose-p:my-1"
                                                />
                                            )}
                                        </div>
                                        <p className="flex flex-wrap items-baseline gap-x-2 text-lg">
                                            From <strong className="text-3xl"><Price usd={getTourPricing(tour).displayPrice} /></strong>
                                        </p>
                                        <div className="flex flex-wrap gap-3">
                                            <Button asChild size="lg" className="h-12 px-7 text-base">
                                                <Link href={`/tours/${tour.id}`}>Book Tour</Link>
                                            </Button>
                                            <Button asChild size="lg" className="h-12 bg-white px-7 text-base text-black hover:bg-white/85">
                                                <Link href={`/tours/${tour.id}`}>View Tour</Link>
                                            </Button>
                                        </div>
                                    </div>
                                </ContentContainer>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Dots: a row under the text on phones, a column at the right edge on larger screens */}
            <div className="absolute bottom-5 left-6 z-20 flex items-center gap-1 md:bottom-auto md:left-auto md:right-2 md:top-1/2 md:-translate-y-1/2 md:flex-col">
                {sortedTours.map((tour: Tour, index: number) => (
                    <button
                        key={tour.id || index}
                        className={cn(
                            "relative flex h-8 w-8 items-center justify-center transition-all duration-500 ease-in-out",
                            current === index ? "scale-110" : "hover:scale-105"
                        )}
                        onClick={() => goTo(index)}
                        aria-label={`Show ${tour.title}`}
                        aria-pressed={current === index}
                    >
                        {current === index ? (
                            <div className="h-5 w-5 rounded-full bg-white shadow-glow transition-all duration-500 ease-in"></div>
                        ) : (
                            <div className="h-4 w-4 rounded-full border-2 border-white/70 flex items-center justify-center transition-all duration-500 ease-in-out">
                                <div className="h-1.5 w-1.5 rounded-full bg-white/70 transition-all duration-500 ease-in-out"></div>
                            </div>
                        )}
                    </button>
                ))}
                {!reducedMotion && (
                    <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center text-white"
                        onClick={() => setUserPaused((prev) => !prev)}
                        aria-label={userPaused ? "Play slides" : "Pause slides"}
                    >
                        {userPaused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4 fill-current" />}
                    </button>
                )}
            </div>

            {/* Progress bar */}
            <div className="absolute bottom-0 left-0 w-full h-1 bg-white/20 z-20">
                <div
                    className="h-full bg-white transition-all duration-100 ease-linear"
                    style={{ width: `${progress}%` }}
                />
            </div>
        </div>
    );
};

export default HomeSlider;
