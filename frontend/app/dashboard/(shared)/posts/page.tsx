'use client';

import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { CirclePlus, Edit3, FileText, Trash2 } from 'lucide-react';
import { useCacheManager, useUserPosts } from '@/lib/queries';
import { deletePost } from '@/lib/api/posts';
import { DashboardCardHeader } from '@/components/dashboard/layout/CardHeader';
import { DataTable } from '@/components/dashboard/DataTable';
import { ActionDropdown } from '@/components/dashboard/shared/ActionDropdown';
import { CoverThumb } from '@/components/dashboard/shared/CoverThumb';
import { EmptyState } from '@/components/dashboard/shared/EmptyState';
import { ErrorState } from '@/components/dashboard/shared/ErrorState';
import { LoadingState } from '@/components/dashboard/shared/LoadingState';
import { StatusBadge } from '@/components/dashboard/home/HomeShared';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import type { PostListItem, PostsListResponse } from '@/types/post';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function PostsPage() {
    const { toast } = useToast();
    const { invalidatePosts } = useCacheManager();
    const { data, isLoading, isError, refetch } = useUserPosts({ page: 1, limit: 10 });
    const deleteMutation = useMutation({
        mutationFn: deletePost,
        onSuccess: () => {
            invalidatePosts();
            toast({ title: 'Post deleted' });
        },
        onError: (error: Error) => toast({ title: 'Could not delete the post', description: error.message, variant: 'destructive' }),
    });

    const columns: ColumnDef<PostListItem>[] = [
        {
            accessorKey: 'title',
            header: 'Post',
            cell: ({ row: { original: post } }) => (
                <div className="flex min-w-56 items-center gap-3">
                    <CoverThumb src={post.image} />
                    <div className="min-w-0">
                        <Link href={`/dashboard/posts/edit/${post.id}`} className="line-clamp-1 whitespace-normal font-medium hover:underline">{post.title}</Link>
                        <div className="text-xs text-muted-foreground">
                            {plural(Number(post.views) || 0, 'view')} · {plural(Number(post.commentsCount) || 0, 'comment')}
                        </div>
                    </div>
                </div>
            ),
        },
        {
            id: 'author',
            header: 'Author',
            cell: ({ row }) => <span className="text-muted-foreground">{[row.original.author].flat().map((a) => a?.name).filter(Boolean).join(', ') || '—'}</span>,
        },
        { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={String(row.original.status ?? 'Draft')} /> },
        {
            accessorKey: 'createdAt',
            header: 'Created',
            cell: ({ row }) => <span className="text-muted-foreground">{row.original.createdAt ? format(new Date(String(row.original.createdAt)), 'MMM d, yyyy') : '—'}</span>,
        },
        {
            id: 'actions',
            cell: ({ row: { original: post } }) => (
                <ActionDropdown
                    label={`Actions for ${post.title}`}
                    actions={[
                        { label: 'Edit', icon: <Edit3 className="h-4 w-4" />, href: `/dashboard/posts/edit/${post.id}` },
                        {
                            label: 'Delete',
                            icon: <Trash2 className="h-4 w-4" />,
                            onClick: () => { if (confirm(`Delete "${post.title}" and its comments? This cannot be undone.`)) deleteMutation.mutate(post.id); },
                            variant: 'destructive',
                        },
                    ]}
                />
            ),
        },
    ];

    const posts = (data as PostsListResponse)?.data ?? [];
    return (
        <div className="container">
            <DashboardCardHeader
                title="Posts"
                description="Write and manage your blog posts."
                actions={<Button asChild><Link href="/dashboard/posts/add"><CirclePlus className="h-4 w-4" />Add post</Link></Button>}
            />
            {isLoading ? <LoadingState type="table" rows={6} />
                : isError ? <ErrorState title="Could not load your posts" onRetry={() => refetch()} />
                    : posts.length === 0 ? (
                        <EmptyState
                            icon={<FileText className="h-8 w-8" />}
                            title="No posts yet"
                            description="Share a story or a travel tip with your readers."
                            action={{ label: 'Add post', href: '/dashboard/posts/add', icon: <CirclePlus className="h-4 w-4" /> }}
                        />
                    ) : <DataTable data={posts} columns={columns} place="Search posts" />}
        </div>
    );
}
