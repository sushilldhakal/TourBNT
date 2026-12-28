"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ContentContainer } from "@/components/layout/PublicLayoutClient";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { cn } from "@/lib/utils";

export interface ShowcaseItem {
    id: string;
    name: string;
    description: ReactNode;
    image?: string;
    href: string;
    badge?: string;
    meta?: ReactNode;
}

interface ExploreShowcaseProps {
    title: string;
    icon: ReactNode;
    items: ShowcaseItem[];
    allHref: string;
    allLabel: string;
    actionLabel: string;
}

/**
 * Six cards beside one large picture. The highlighted card changes by itself every few seconds, and
 * waits while the visitor is pointing at, or has the keyboard in, the section.
 */
export function ExploreShowcase({ title, icon, items, allHref, allLabel, actionLabel }: ExploreShowcaseProps) {
    // Only the cards on screen take a turn, so there is always a highlighted card for the picture.
    const shown = items.slice(0, 6);
    const [activeIndex, setActiveIndex] = useState(0);
    const [paused, setPaused] = useState(false);
    const reducedMotion = useReducedMotion();
    const count = shown.length;

    useEffect(() => {
        if (count < 2 || paused || reducedMotion) return;
        const timer = setInterval(() => setActiveIndex((prev) => (prev + 1) % count), 5000);
        return () => clearInterval(timer);
    }, [count, paused, reducedMotion]);

    const active = shown[activeIndex] ?? shown[0];
    if (!active) return null;

    return (
        <section className="w-full bg-secondary/10 py-14">
            <ContentContainer className="px-4">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 text-2xl font-bold md:text-3xl">{icon}{title}</h2>
                    <Button asChild><Link href={allHref}>{allLabel}</Link></Button>
                </div>

                <div
                    className="grid grid-cols-1 gap-5 lg:grid-cols-3"
                    onMouseEnter={() => setPaused(true)}
                    onMouseLeave={() => setPaused(false)}
                    onFocus={() => setPaused(true)}
                    onBlur={() => setPaused(false)}
                >
                    <div className="grid auto-rows-fr grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-2">
                        {shown.map((item, index) => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={index === activeIndex}
                                onClick={() => setActiveIndex(index)}
                                onMouseEnter={() => setActiveIndex(index)}
                                className={cn(
                                    "flex min-w-0 flex-col gap-1 rounded-xl border-2 bg-card p-4 text-left transition-colors",
                                    index === activeIndex ? "border-primary shadow-sm" : "border-border",
                                )}
                            >
                                <span className="flex w-full items-start justify-between gap-3">
                                    <span className="text-lg font-semibold leading-snug">{item.name}</span>
                                    {item.badge && (
                                        <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-sm text-secondary-foreground">
                                            {item.badge}
                                        </span>
                                    )}
                                </span>
                                <span className="line-clamp-2 text-sm text-muted-foreground">{item.description}</span>
                                {item.meta && <span className="mt-auto pt-1 text-sm text-primary">{item.meta}</span>}
                            </button>
                        ))}
                    </div>

                    <div className="relative min-h-[360px] overflow-hidden rounded-xl bg-muted shadow-lg">
                        {shown.map((item, index) => item.image && (
                            <Image
                                key={item.id}
                                src={item.image}
                                alt=""
                                fill
                                sizes="(max-width: 1024px) 100vw, 420px"
                                className={cn(
                                    "object-cover transition-[opacity,transform] duration-700 motion-reduce:transition-none",
                                    index === activeIndex ? "scale-105 opacity-100" : "scale-100 opacity-0",
                                )}
                            />
                        ))}
                        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-black/90 via-black/70 to-transparent p-5 pt-16 text-white">
                            <div className="min-w-0">
                                <p className="text-xl font-semibold">{active.name}</p>
                                <div className="line-clamp-2 text-sm text-white/85">{active.description}</div>
                            </div>
                            <Button asChild variant="secondary" className="shrink-0">
                                <Link href={active.href} aria-label={`${actionLabel} ${active.name}`}>{actionLabel}</Link>
                            </Button>
                        </div>
                    </div>
                </div>
            </ContentContainer>
        </section>
    );
}

export function ExploreShowcaseSkeleton({ title }: { title: string }) {
    return (
        <div className="w-full py-14">
            <ContentContainer className="px-4">
                <h2 className="mb-6 text-2xl font-bold md:text-3xl">{title}</h2>
                <div className="grid animate-pulse grid-cols-1 gap-5 md:grid-cols-3">
                    {[1, 2, 3].map((i) => <div key={i} className="h-72 rounded-xl bg-muted" />)}
                </div>
            </ContentContainer>
        </div>
    );
}
