import { Suspense } from 'react';
import { getPosts } from '@/lib/api/posts';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { BlogView, TaggedBlogView } from './BlogView';

export default async function BlogPage() {
    const state = await pageData((client) => client.fetchQuery({ queryKey: ['public-blog', ''], queryFn: () => getPosts({ limit: 24, tag: undefined }) }));
    // The address's ?tag= is only known in the browser, so the built page holds the full list.
    return <LivePage state={state}><Suspense fallback={<BlogView />}><TaggedBlogView /></Suspense></LivePage>;
}
