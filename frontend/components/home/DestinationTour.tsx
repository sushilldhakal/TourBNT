"use client";

import { useMemo } from "react";
import { Globe, MapPin } from "lucide-react";
import RichTextRenderer from "@/components/RichTextRenderer";
import { useHomeFeed } from "@/lib/queries/useHome";
import type { Destination } from "@/types/types";
import { ExploreShowcase, ExploreShowcaseSkeleton, type ShowcaseItem } from "./ExploreShowcase";

// The home feed also sends the region and city, which the shared Destination type leaves out.
type FeedDestination = Destination & { region?: string; city?: string };

export default function DestinationTour() {
    const { data: feed, isPending } = useHomeFeed();

    const items = useMemo<ShowcaseItem[]>(() =>
        ([...(feed?.destinations ?? [])] as FeedDestination[])
            .sort((a, b) => {
                if (a.popularity && b.popularity) return b.popularity - a.popularity;
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            })
            .map((destination) => ({
                id: destination.id,
                name: destination.name,
                description: (
                    <RichTextRenderer content={destination.description} className="text-inherit [&>p]:mb-0 [&>p]:text-inherit" />
                ),
                image: destination.coverImage || undefined,
                href: `/destinations/${destination.id}`,
                meta: (
                    <span className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {[destination.city || destination.region, destination.country].filter(Boolean).join(", ")}
                    </span>
                ),
            })), [feed?.destinations]);

    if (isPending) return <ExploreShowcaseSkeleton title="Explore Destinations" />;

    return (
        <ExploreShowcase
            title="Explore Destinations"
            icon={<Globe className="h-7 w-7 text-primary" aria-hidden="true" />}
            items={items}
            allHref="/destinations"
            allLabel="View All Destinations"
            actionLabel="Explore"
        />
    );
}
