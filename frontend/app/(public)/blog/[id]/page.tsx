import { getRelatedPosts, getSinglePost } from '@/lib/api/posts';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, idsOf, pageData } from '@/lib/staticPages';
import { PostView } from './PostView';

export async function generateStaticParams() {
    return (await idsOf('/posts')).map((id) => ({ id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const state = id === SHELL_ID ? undefined : await pageData((client) => Promise.all([
        client.fetchQuery({ queryKey: ['public-post', id], queryFn: () => getSinglePost(id) }),
        client.fetchQuery({ queryKey: ['public-post-related', id], queryFn: () => getRelatedPosts(id, 3) }),
    ]));
    return <LivePage state={state}><PostView id={id} /></LivePage>;
}
