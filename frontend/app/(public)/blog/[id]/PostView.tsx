'use client';

import Link from 'next/link';
import { Calendar, Newspaper, User } from 'lucide-react';
import { getRelatedPosts, getSinglePost, type RelatedPost } from '@/lib/api/posts';
import type { Post } from '@/types/types';
import RichTextRenderer from '@/components/RichTextRenderer';
import { BlogComments } from '@/components/blog/BlogComments';
import { PostCard } from '@/components/blog/PostCard';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { formatDay } from '@/lib/tourDisplay';
import { useQuery } from '@tanstack/react-query';
import { apiErrorStatus } from '@/lib/api/apiClient';
import { RecordStatus } from '@/components/RecordStatus';

export function PostView({ id: blogId }: { id: string }) {
    const { data: post, error } = useQuery({ queryKey: ['public-post', blogId], queryFn: () => getSinglePost(blogId) as Promise<Post> });
    // Posts sharing the most tags with this one (then the newest); an empty list just hides the section.
    const { data: related = [] } = useQuery<RelatedPost[]>({ queryKey: ['public-post-related', blogId], queryFn: () => getRelatedPosts(blogId, 3) });
    // Also when it was built into the page but has been removed since.
    if (!post || apiErrorStatus(error) === 404) return <RecordStatus error={error} name="Post" back="/blog" backLabel="Back to Blog" />;

    const authorName = (post as { author?: { name?: string } }).author?.name;
    const content = (post as { content?: string }).content ?? (post as { body?: string }).body ?? '';
    const image = (post as { image?: string }).image ?? (post as { featuredImage?: string }).featuredImage;
    const rawTags = (post as { tags?: unknown }).tags;
    const tags = (Array.isArray(rawTags) ? rawTags : []).map((t) => String(t).trim()).filter(Boolean);
    const commentsEnabled = (post as { enableComments?: boolean }).enableComments !== false;

    const date = formatDay((post as { createdAt?: string }).createdAt);

    return (
        <>
            <PageBanner
                title={post.title}
                image={image}
                align="start"
                size="tall"
                crumbs={[{ label: 'Blog', href: '/blog' }, { label: post.title }]}
            >
                {(authorName || date) && (
                    <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base text-white/95">
                        {authorName && <span className="flex items-center gap-1.5"><User className="h-4 w-4" aria-hidden="true" />{authorName}</span>}
                        {date && <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4" aria-hidden="true" />{date}</span>}
                    </p>
                )}
            </PageBanner>
            <PageBody>
                <div className="mx-auto max-w-3xl">
                    <article className="text-lg leading-relaxed">
                        {content ? (
                            // The post is stored as rich-text JSON from the editor; this turns it into safe HTML.
                            <RichTextRenderer content={content} />
                        ) : (
                            <p className="text-muted-foreground">No content available.</p>
                        )}
                    </article>
                    {tags.length > 0 && (
                        <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">
                            {tags.map((tag) => (
                                <li key={tag}>
                                    <Link
                                        href={`/blog?tag=${encodeURIComponent(tag)}`}
                                        className="inline-block rounded-full bg-secondary px-3.5 py-1.5 text-sm font-medium capitalize text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                                    >
                                        {tag}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                    <BlogComments postId={blogId} enabled={commentsEnabled} />
                </div>

                {related.length > 0 && (
                    <section aria-labelledby="related-heading" className="mt-12 border-t pt-10">
                        <SectionHeading icon={Newspaper} id="related-heading" className="mb-6">Related Posts</SectionHeading>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                            {related.map((r) => <PostCard key={r.id} id={r.id} title={r.title} image={r.image} tags={r.tags} />)}
                        </div>
                    </section>
                )}
            </PageBody>
        </>
    );
}
