import { getAllCategories } from '@/lib/api/categories';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { CategoriesView } from './CategoriesView';

export default async function CategoriesPage() {
    const state = await pageData((client) => client.fetchQuery({ queryKey: ['public-categories'], queryFn: getAllCategories }));
    return <LivePage state={state}><CategoriesView /></LivePage>;
}
