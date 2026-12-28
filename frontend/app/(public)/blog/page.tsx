import Link from 'next/link';
import { Newspaper } from 'lucide-react';
import { getPosts } from '@/lib/api/posts';
import { listFrom } from '@/lib/api/apiClient';
import type { PostListItem } from '@/types/post';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { PostCard } from '@/components/blog/PostCard';
import { Button } from '@/components/ui/button';

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;

// Server component: the HTML arrives with the data in it, no client-side fetch round trip.
export default async function BlogPage({ searchParams }: { searchParams: Promise<{ tag?: string | string[] }> }) {
    const { tag: rawTag } = await searchParams;
    // /blog?tag=food lists only the posts with that tag (the tag links on each post lead here).
    const tag = typeof rawTag === 'string' ? rawTag.trim().slice(0, 50) : '';
    let posts: PostListItem[] = [];
    try {
        posts = listFrom<PostListItem>(await getPosts({ limit: 24, tag: tag || undefined }), 'data', 'items', 'posts');
    } catch {
        posts = [];
    }

    return (
        <>
            <PageBanner
                title={tag ? <>Posts about <span className="capitalize">{tag}</span></> : 'Travel Blog'}
                subtitle={tag ? `${posts.length} post${posts.length === 1 ? '' : 's'} tagged “${tag}”` : 'Travel tips, destination guides, and inspiring stories'}
                crumbs={tag ? [{ label: 'Blog', href: '/blog' }, { label: tag }] : [{ label: 'Blog' }]}
            />
            <PageBody>
                {posts.length === 0 ? (
                    <EmptyState icon={Newspaper} title={tag ? `No posts are tagged “${tag}” yet` : 'No blog posts available at the moment'}>
                        <Button asChild><Link href={tag ? '/blog' : '/'}>{tag ? 'See all posts' : 'Return to Home'}</Link></Button>
                    </EmptyState>
                ) : (
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {posts.map((post) => (
                            <PostCard
                                key={post.id}
                                id={post.id}
                                title={post.title}
                                image={post.image}
                                date={post.createdAt}
                                author={(Array.isArray(post.author) ? post.author : [post.author]).map((a) => a?.name).filter(Boolean).join(', ')}
                            />
                        ))}
                    </div>
                )}
                {tag && posts.length > 0 && <p className="mt-8 text-center"><Button asChild variant="outline"><Link href="/blog">See all posts</Link></Button></p>}
            </PageBody>
        </>
    );
}
