'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { CirclePlus, Edit3, ExternalLink, MapPin, Trash2 } from 'lucide-react';
import { useCacheManager, useMyTours } from '@/lib/queries';
import { deleteTour } from '@/lib/api/tours';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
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
import type { Tour } from '@/types/types';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const day = (value: unknown) => (value ? format(new Date(String(value)), 'MMM d, yyyy') : '—');

export default function ToursPage() {
    const { toast } = useToast();
    const { invalidateTours } = useCacheManager();
    const [page, setPage] = useState(0); // 0-indexed page
    const [pageSize, setPageSize] = useState(10);
    const [search, setSearch] = useState('');
    const q = useDebouncedValue(search.trim());

    const { data, isLoading, isError, refetch } = useMyTours({ page, pageSize, q });
    const deleteMutation = useMutation({
        mutationFn: deleteTour,
        onSuccess: () => {
            invalidateTours();
            toast({ title: 'Tour deleted' });
        },
        onError: (error: Error) => toast({ title: 'Could not delete the tour', description: error.message, variant: 'destructive' }),
    });

    const columns: ColumnDef<Tour>[] = [
        {
            accessorKey: 'title',
            header: 'Tour',
            cell: ({ row: { original: tour } }) => (
                <div className="flex min-w-56 items-center gap-3">
                    <CoverThumb src={tour.coverImage} />
                    <div className="min-w-0">
                        <Link href={`/dashboard/tours/edit/${tour.id}`} className="line-clamp-1 whitespace-normal font-medium hover:underline">{tour.title}</Link>
                        <div className="text-xs text-muted-foreground">{tour.code}</div>
                    </div>
                </div>
            ),
        },
        {
            id: 'author',
            header: 'Seller',
            cell: ({ row }) => <span className="text-muted-foreground">{(row.original.author ?? []).map((a) => a.name).join(', ') || '—'}</span>,
        },
        {
            accessorKey: 'price',
            header: 'Price',
            cell: ({ row }) => <span className="tabular-nums">{usd.format(row.original.pricingOptions?.[0]?.price || row.original.price || 0)}</span>,
        },
        { accessorKey: 'tourStatus', header: 'Status', cell: ({ row }) => <StatusBadge status={String(row.original.tourStatus ?? 'Draft')} /> },
        { accessorKey: 'createdAt', header: 'Created', cell: ({ row }) => <span className="text-muted-foreground">{day(row.original.createdAt)}</span> },
        { accessorKey: 'updatedAt', header: 'Updated', cell: ({ row }) => <span className="text-muted-foreground">{day(row.original.updatedAt)}</span> },
        {
            id: 'actions',
            cell: ({ row: { original: tour } }) => (
                <ActionDropdown
                    label={`Actions for ${tour.title}`}
                    actions={[
                        { label: 'Edit', icon: <Edit3 className="h-4 w-4" />, href: `/dashboard/tours/edit/${tour.id}` },
                        { label: 'View on site', icon: <ExternalLink className="h-4 w-4" />, href: `/tours/${tour.id}` },
                        {
                            label: 'Delete',
                            icon: <Trash2 className="h-4 w-4" />,
                            onClick: () => { if (confirm(`Delete "${tour.title}"? This cannot be undone.`)) deleteMutation.mutate(tour.id!); },
                            variant: 'destructive',
                        },
                    ]}
                />
            ),
        },
    ];

    const tours = data?.data ?? [];
    return (
        <div className="container">
            <DashboardCardHeader
                title="Tours"
                description="Create tours and keep their dates, prices and details up to date."
                actions={<Button asChild><Link href="/dashboard/tours/add"><CirclePlus className="h-4 w-4" />Add tour</Link></Button>}
            />
            {isLoading ? <LoadingState type="table" rows={6} />
                : isError ? <ErrorState title="Could not load your tours" onRetry={() => refetch()} />
                    : tours.length === 0 && !q && !search ? (
                        <EmptyState
                            icon={<MapPin className="h-8 w-8" />}
                            title="No tours yet"
                            description="Add your first tour with its itinerary, dates and price."
                            action={{ label: 'Add tour', href: '/dashboard/tours/add', icon: <CirclePlus className="h-4 w-4" /> }}
                        />
                    ) : (
                        <DataTable
                            data={tours}
                            columns={columns}
                            place="Search by name or code"
                            serverSidePagination={{
                                totalCount: data?.totalTours || data?.pagination?.totalTours || 0,
                                pageIndex: page,
                                pageSize,
                                onPageChange: setPage,
                                onPageSizeChange: (size) => { setPageSize(size); setPage(0); },
                                search,
                                onSearchChange: (value) => { setSearch(value); setPage(0); },
                            }}
                        />
                    )}
        </div>
    );
}
