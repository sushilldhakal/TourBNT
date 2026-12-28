import Link from 'next/link';
import { Tag } from 'lucide-react';
import { getAllCategories } from '@/lib/api/categories';
import { listFrom } from '@/lib/api/apiClient';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { PhotoCard } from '@/components/common/PhotoCard';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;

interface CategoryItem {
    id?: string;
    _id?: string;
    name?: string;
    title?: string;
    description?: string;
    /** The real field on a category (globalCategories.imageUrl). */
    imageUrl?: string;
    image?: string;
    coverImage?: string;
}

// Server component: the HTML arrives with the data in it, no client-side fetch round trip.
export default async function CategoriesPage() {
    let categories: CategoryItem[] = [];
    try {
        categories = listFrom<CategoryItem>(await getAllCategories(), 'data', 'items');
    } catch {
        categories = [];
    }

    return (
        <>
            <PageBanner title="Tour Categories" subtitle="Browse by the kind of trip you want" crumbs={[{ label: 'Categories' }]} />
            <PageBody>
                {categories.length === 0 ? (
                    <EmptyState icon={Tag} title="No categories available at the moment">
                        <Button asChild><Link href="/tours">Browse all tours</Link></Button>
                    </EmptyState>
                ) : (
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {categories.map((cat) => {
                            const id = cat.id ?? cat._id ?? '';
                            return (
                                <PhotoCard
                                    key={id}
                                    href={`/categories/${id}`}
                                    title={cat.name ?? cat.title ?? 'Category'}
                                    image={cat.imageUrl ?? cat.image ?? cat.coverImage}
                                    description={cat.description}
                                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 410px"
                                />
                            );
                        })}
                    </div>
                )}
            </PageBody>
        </>
    );
}
