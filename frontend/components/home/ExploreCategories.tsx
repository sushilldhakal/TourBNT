"use client";

import { useMemo } from "react";
import { Folder } from "lucide-react";
import { useHomeFeed } from "@/lib/queries/useHome";
import { ExploreShowcase, ExploreShowcaseSkeleton, type ShowcaseItem } from "./ExploreShowcase";

export default function ExploreCategories() {
    const { data, isPending } = useHomeFeed();

    const items = useMemo<ShowcaseItem[]>(() =>
        [...(data?.categories ?? [])]
            .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0))
            .map((category) => {
                const count = category.usageCount || 0;
                return {
                    id: String(category.id ?? category.name),
                    name: category.name,
                    description: category.description,
                    image: category.imageUrl || undefined,
                    href: `/categories/${category.id}`,
                    badge: `${count} ${count === 1 ? "tour" : "tours"}`,
                };
            }), [data?.categories]);

    if (isPending) return <ExploreShowcaseSkeleton title="Explore Categories" />;

    return (
        <ExploreShowcase
            title="Explore Categories"
            icon={<Folder className="h-7 w-7 text-primary" aria-hidden="true" />}
            items={items}
            allHref="/categories"
            allLabel="View All Categories"
            actionLabel="View"
        />
    );
}
