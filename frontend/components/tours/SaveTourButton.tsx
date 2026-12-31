'use client';

import { Bookmark, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSavedTours } from '@/lib/hooks/useSavedTours';
import { cn } from '@/lib/utils';

/** Saves or removes this tour from the signed-in traveller's bookmarks. */
export function SaveTourButton({ tourId }: { tourId: string }) {
    const { isSaved, isPending, toggle } = useSavedTours();
    const saved = isSaved(tourId);

    return (
        <Button type="button" variant={saved ? 'default' : 'outline'} size="sm" onClick={() => toggle(tourId)} disabled={isPending}>
            <Bookmark className="mr-1.5 h-4 w-4" />
            {saved ? 'Saved' : 'Save'}
        </Button>
    );
}

/** The same, as a heart on a tour's photo. */
export function SaveTourHeart({ tourId, title, className }: { tourId: string; title: string; className?: string }) {
    const { isSaved, isPending, toggle } = useSavedTours();
    const saved = isSaved(tourId);

    return (
        <button
            type="button"
            aria-pressed={saved}
            aria-label={`Save ${title}`}
            disabled={isPending}
            onClick={() => toggle(tourId)}
            className={cn('flex h-11 w-11 items-center justify-center', className)}
        >
            <Heart className={cn('h-7 w-7 stroke-white drop-shadow', saved ? 'fill-[#f2603f]' : 'fill-black/40')} aria-hidden="true" />
        </button>
    );
}
