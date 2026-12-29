'use client';

import { getCategoryById } from '@/lib/api/categories';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { TourCollection } from '@/components/tours/TourCollection';
import { useQuery } from '@tanstack/react-query';
import { apiErrorStatus } from '@/lib/api/apiClient';
import { RecordStatus } from '@/components/RecordStatus';

interface CategoryDetail {
    name?: string;
    title?: string;
    description?: string;
    image?: string;
    imageUrl?: string;
    coverImage?: string;
    tours?: Array<{ _id?: string; id?: string; title?: string }>;
}

export function CategoryView({ categoryId }: { categoryId: string }) {
    const { data: category, error } = useQuery({ queryKey: ['public-category', categoryId], queryFn: () => getCategoryById(categoryId) as Promise<CategoryDetail> });
    // Also when it was built into the page but has been removed since.
    if (!category || apiErrorStatus(error) === 404) return <RecordStatus error={error} name="Category" back="/categories" backLabel="Back to Categories" />;

    const name = category.name ?? category.title ?? 'Category';

    return (
        <>
            <PageBanner
                title={name}
                subtitle={category.description}
                image={category.imageUrl ?? category.image ?? category.coverImage}
                align="start"
                size="tall"
                crumbs={[{ label: 'Categories', href: '/categories' }, { label: name }]}
            />
            <PageBody>
                <TourCollection
                    title="Tours in This Category"
                    filters={{ category: categoryId }}
                    allHref={`/tours?type=${categoryId}`}
                    emptyText="No tours available in this category yet"
                    fallback={category.tours ?? []}
                />
            </PageBody>
        </>
    );
}
