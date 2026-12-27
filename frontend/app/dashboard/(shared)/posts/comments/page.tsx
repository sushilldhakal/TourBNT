'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Check, MessagesSquare, Search, Trash2 } from 'lucide-react';
import { useCacheManager, useCommentsPage } from '@/lib/queries';
import { deleteComment, editComment } from '@/lib/api/comments';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { DashboardCardHeader } from '@/components/dashboard/layout/CardHeader';
import { EmptyState } from '@/components/dashboard/shared/EmptyState';
import { ErrorState } from '@/components/dashboard/shared/ErrorState';
import { LoadingState } from '@/components/dashboard/shared/LoadingState';
import { PaginationControls } from '@/components/dashboard/shared/PaginationControls';
import { StatusBadge } from '@/components/dashboard/home/HomeShared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';

export default function CommentsPage() {
    const { toast } = useToast();
    const { invalidateComments } = useCacheManager();
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const [selected, setSelected] = useState<string[]>([]);
    const q = useDebouncedValue(search.trim());
    const { data, isLoading, isError, isFetching, refetch } = useCommentsPage({ page, limit, q });

    const comments = data?.items ?? [];
    // Only what is on screen can be acted on, whatever was ticked on another page.
    const chosen = comments.filter((c) => selected.includes(c.id));
    const chosenPending = chosen.filter((c) => !c.approve);

    const done = (title: string) => {
        setSelected([]);
        invalidateComments({ all: true });
        toast({ title });
    };
    const failed = (title: string) => (error: Error) => {
        invalidateComments({ all: true }); // some may have gone through
        toast({ title, description: error.message, variant: 'destructive' });
    };
    const approve = useMutation({
        mutationFn: (ids: string[]) => Promise.all(ids.map((id) => {
            const form = new FormData();
            form.append('approve', 'true');
            return editComment(form, id);
        })),
        onSuccess: (_, ids) => done(ids.length === 1 ? 'Comment approved' : `${ids.length} comments approved`),
        onError: failed('Could not approve'),
    });
    const remove = useMutation({
        mutationFn: (ids: string[]) => deleteComment(ids.join(',')),
        onSuccess: (_, ids) => done(ids.length === 1 ? 'Comment deleted' : `${ids.length} comments deleted`),
        onError: failed('Could not delete'),
    });
    const busy = approve.isPending || remove.isPending;
    const askRemove = (ids: string[]) => {
        if (confirm(ids.length === 1 ? 'Delete this comment? This cannot be undone.' : `Delete ${ids.length} comments? This cannot be undone.`)) remove.mutate(ids);
    };

    return (
        <div className="container">
            <DashboardCardHeader title="Comments" description="Comments stay hidden from readers until you approve them." />

            <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="relative w-full max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input type="search" aria-label="Search comments" placeholder="Search comments" className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
                </div>
                {chosen.length > 0 && (
                    <div className="flex items-center gap-2">
                        <Button variant="outline" disabled={busy || chosenPending.length === 0} onClick={() => approve.mutate(chosenPending.map((c) => c.id))}>
                            <Check className="h-4 w-4" />Approve {chosenPending.length}
                        </Button>
                        <Button variant="outline" className="text-destructive" disabled={busy} onClick={() => askRemove(chosen.map((c) => c.id))}>
                            <Trash2 className="h-4 w-4" />Delete {chosen.length}
                        </Button>
                    </div>
                )}
            </div>

            {isLoading ? <LoadingState type="table" rows={6} />
                : isError ? <ErrorState title="Could not load comments" onRetry={() => refetch()} />
                    : comments.length === 0 ? (
                        <EmptyState
                            icon={<MessagesSquare className="h-8 w-8" />}
                            title={q ? 'No comments found' : 'No comments yet'}
                            description={q ? 'Try different words.' : 'New comments on your posts will show here for approval.'}
                        />
                    ) : (
                        <div className="overflow-x-auto rounded-lg border bg-card">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                                        <TableHead className="w-10">
                                            <Checkbox aria-label="Select all on this page" checked={chosen.length === comments.length} onCheckedChange={(on) => setSelected(on ? comments.map((c) => c.id) : [])} />
                                        </TableHead>
                                        <TableHead>Comment</TableHead>
                                        <TableHead>Post</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead className="w-px"><span className="sr-only">Actions</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {comments.map((c) => (
                                        <TableRow key={c.id} data-state={selected.includes(c.id) ? 'selected' : undefined}>
                                            <TableCell>
                                                <Checkbox aria-label={`Select comment by ${c.user?.name ?? 'unknown'}`} checked={selected.includes(c.id)} onCheckedChange={(on) => setSelected((ids) => (on ? [...ids, c.id] : ids.filter((id) => id !== c.id)))} />
                                            </TableCell>
                                            <TableCell className="min-w-64 max-w-md whitespace-normal">
                                                <div className="font-medium">{c.user?.name ?? 'Deleted user'}</div>
                                                <p className="break-words text-muted-foreground">{c.text}</p>
                                            </TableCell>
                                            <TableCell className="max-w-48 truncate">
                                                {c.post?.id ? <Link href={`/dashboard/posts/edit/${c.post.id}`} className="hover:underline">{c.post.title || 'Untitled'}</Link> : '—'}
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">{c.createdAt ? format(new Date(c.createdAt), 'MMM d, yyyy') : '—'}</TableCell>
                                            <TableCell><StatusBadge status={c.approve ? 'approved' : 'pending'} /></TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-1">
                                                    {!c.approve && <Button size="sm" variant="outline" disabled={busy} onClick={() => approve.mutate([c.id])}>Approve</Button>}
                                                    <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} aria-label={`Delete comment by ${c.user?.name ?? 'unknown'}`} onClick={() => askRemove([c.id])}>
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
            {data?.pagination && (
                <PaginationControls
                    page={page} totalPages={data.pagination.totalPages} totalItems={data.pagination.totalItems} limit={limit}
                    onPageChange={setPage} onLimitChange={(l) => { setLimit(l); setPage(1); }} isFetching={isFetching && !isLoading}
                />
            )}
        </div>
    );
}
