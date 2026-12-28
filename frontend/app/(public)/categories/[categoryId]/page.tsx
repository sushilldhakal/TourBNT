import Link from 'next/link';
import { Tag } from 'lucide-react';
import { getCategoryById } from '@/lib/api/categories';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { TourCollection } from '@/components/tours/TourCollection';
import { Button } from '@/components/ui/button';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;
// No pages are built ahead of time; each one is rendered on its first visit and then cached.
export async function generateStaticParams() {
    return [];
}

interface CategoryDetail {
    name?: string;
    title?: string;
    description?: string;
    image?: string;
    imageUrl?: string;
    coverImage?: string;
    tours?: Array<{ _id?: string; id?: string; title?: string }>;
}

// Server component: the HTML arrives with the data in it, no client-side fetch round trip.
export default async function SingleCategoryPage({ params }: { params: Promise<{ categoryId: string }> }) {
    const { categoryId } = await params;
    let category: CategoryDetail | null = null;
    try {
        category = (await getCategoryById(categoryId)) as CategoryDetail;
    } catch {
        category = null;
    }

    if (!category) {
        return (
            <PageBody>
                <EmptyState icon={Tag} title="Category not found" text="It may have been removed, or the link might be wrong.">
                    <Button asChild><Link href="/categories">See all categories</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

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
