import { SaveTourButton } from '@/components/tours/SaveTourButton';
import { RatingStars } from '@/components/home/RatingStars';

/** Category can be { name, _id } (legacy) or { label, value } (lean API) */
interface TourHeaderProps {
    code: string;
    tourId: string;
    rating?: number | null;
    reviewCount?: number | null;
    categories?: string | string[] | Array<{ id?: string; _id?: string; label?: string; value?: string; name?: string }>;
}

/** Rating, tour types, code and the Save button. The tour's name is in the banner above. */
export function TourHeader({ code, tourId, rating, reviewCount, categories }: TourHeaderProps) {
    const list = (Array.isArray(categories) ? categories : []).filter((c): c is Exclude<typeof c, string> => typeof c !== 'string');

    return (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="space-y-3">
                <a href="#reviews" className="inline-block underline-offset-4 hover:underline"><RatingStars rating={rating} count={reviewCount} /></a>
                <ul className="flex flex-wrap items-center gap-2" aria-label="Tour types">
                    {list.map((category) => (
                        <li key={category._id ?? category.value ?? category.id ?? category.label} className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                            {category.name ?? category.label}
                        </li>
                    ))}
                    {code && <li className="text-sm text-muted-foreground">Tour code <span className="font-semibold text-foreground">{code}</span></li>}
                </ul>
            </div>
            <SaveTourButton tourId={tourId} />
        </div>
    );
}
