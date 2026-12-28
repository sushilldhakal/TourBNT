import { Star } from 'lucide-react';

/** Five stars filled to the tour's real average, with its number of approved reviews. */
export function RatingStars({ rating, count, showValue = true }: { rating?: number | null; count?: number | null; showValue?: boolean }) {
    if (!count || !rating) return <span className="text-sm text-muted-foreground">No reviews yet</span>;
    return (
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="relative inline-flex" role="img" aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
                <span className="flex text-muted-foreground/30">
                    {[1, 2, 3, 4, 5].map((n) => <Star key={n} className="h-4 w-4 shrink-0 fill-current" />)}
                </span>
                <span
                    className="absolute inset-y-0 left-0 flex overflow-hidden text-primary"
                    style={{ width: `${Math.min(100, (rating / 5) * 100)}%` }}
                >
                    {[1, 2, 3, 4, 5].map((n) => <Star key={n} className="h-4 w-4 shrink-0 fill-current" />)}
                </span>
            </span>
            {showValue && `${rating.toFixed(1)} `}({count} {count === 1 ? 'review' : 'reviews'})
        </span>
    );
}
