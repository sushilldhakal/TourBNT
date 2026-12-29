import { getCategoryById } from '@/lib/api/categories';
import { tourCollectionOptions } from '@/lib/queries/publicQueryOptions';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, idsOf, pageData } from '@/lib/staticPages';
import { CategoryView } from './CategoryView';

export async function generateStaticParams() {
    return (await idsOf('/global/categories/approved')).map((categoryId) => ({ categoryId }));
}

export default async function Page({ params }: { params: Promise<{ categoryId: string }> }) {
    const { categoryId } = await params;
    const state = categoryId === SHELL_ID ? undefined : await pageData((client) => Promise.all([
        client.fetchQuery({ queryKey: ['public-category', categoryId], queryFn: () => getCategoryById(categoryId) }),
        client.fetchQuery(tourCollectionOptions({ category: categoryId })),
    ]));
    return <LivePage state={state}><CategoryView categoryId={categoryId} /></LivePage>;
}
