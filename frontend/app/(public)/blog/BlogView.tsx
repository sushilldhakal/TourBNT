'use client';

import Link from 'next/link';
import { Newspaper } from 'lucide-react';
import { getPosts } from '@/lib/api/posts';
import { listFrom } from '@/lib/api/apiClient';
import type { PostListItem } from '@/types/post';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { LoadingState } from '@/components/common/LoadingState';
import { EmptyState } from '@/components/common/EmptyState';
import { PostCard } from '@/components/blog/PostCard';
import { Button } from '@/components/ui/button';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';

/** /blog?tag=food lists only the posts with that tag (the tag links on each post lead here). */
export function TaggedBlogView() {
    return <BlogView tag={(useSearchParams().get('tag') ?? '').trim().slice(0, 50)} />;
}

export function BlogView({ tag = '' }: { tag?: string }) {
    const { data, isPending } = useQuery({ queryKey: ['public-blog', tag], queryFn: () => getPosts({ limit: 24, tag: tag || undefined }) });
    const posts = listFrom<PostListItem>(data, 'data', 'items', 'posts');

    return (
        <>
            <PageBanner
                title={tag ? <>Posts about <span className="capitalize">{tag}</span></> : 'Travel Blog'}
                subtitle={tag ? !isPending && `${posts.length} post${posts.length === 1 ? '' : 's'} tagged “${tag}”` : 'Travel tips, destination guides, and inspiring stories'}
                crumbs={tag ? [{ label: 'Blog', href: '/blog' }, { label: tag }] : [{ label: 'Blog' }]}
            />
            <PageBody>
                {isPending ? <LoadingState>Loading posts…</LoadingState> : posts.length === 0 ? (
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
