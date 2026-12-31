'use client';

import { formatCalendarDay } from '@/lib/calendarDay';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { format } from 'date-fns';
import Link from 'next/link';
import { CalendarCheck, Search, MoreHorizontal, Users, DollarSign, Wallet, Clock } from 'lucide-react';
import { DashboardCardHeader } from '@/components/dashboard/layout/CardHeader';
import { PaginationControls } from '@/components/dashboard/shared/PaginationControls';
import { EmptyState } from '@/components/dashboard/shared/EmptyState';
import { StatCard, StatusBadge } from '@/components/dashboard/home/HomeShared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/use-toast';
import { getBookingsPage, type BookingStatRow, type BookingStatus, type ManagedBooking, type PaymentStatus } from '@/lib/api/adminLists';
import { getBookingStats, updateBookingStatus, updatePaymentStatus } from '@/lib/api/bookings';
import { NOTHING, payoutState } from '@/lib/payoutState';
import { useAuth } from '@/lib/hooks/useAuth';
import { isAdmin } from '@tourbnt/shared';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';

const STATUS_TABS: Array<{ key: 'all' | BookingStatus; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'completed', label: 'Completed' },
    { key: 'cancelled', label: 'Cancelled' },
];

const money = (n: number, currency = 'USD') => `${currency === 'USD' ? '$' : `${currency} `}${Math.round(n).toLocaleString()}`;
const selectClass = 'h-9 rounded-md border bg-background px-3 text-sm';

export default function TourBookingsPage() {
    const queryClient = useQueryClient();
    // TourBnT collects the money, so only an admin records payments.
    const admin = isAdmin(useAuth().user.roles);
    const [status, setStatus] = useState<'all' | BookingStatus>('all');
    const [paymentStatus, setPaymentStatus] = useState('all');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const q = useDebouncedValue(search.trim());

    const stats = useQuery({ queryKey: ['bookings', 'stats'], // extractResponseData leaves array payloads wrapped in the { success, data } envelope.
        queryFn: async (): Promise<BookingStatRow[]> => {
            const res = (await getBookingStats()) as unknown;
            return Array.isArray(res) ? res : ((res as { data?: BookingStatRow[] })?.data ?? []);
        }, staleTime: 15_000 });
    const list = useQuery({
        queryKey: ['bookings', 'page', { status, paymentStatus, q, page, limit }],
        queryFn: () => getBookingsPage({ status, paymentStatus, q, page, limit }),
        placeholderData: keepPreviousData,
    });

    const statRows = Array.isArray(stats.data) ? stats.data : [];
    const byStatus = (s: BookingStatus) => statRows.find((r) => r._id === s);
    const totalCount = statRows.reduce((n, r) => n + r.count, 0);
    const liveRows = statRows.filter((r) => r._id !== 'cancelled');
    const revenue = liveRows.reduce((n, r) => n + r.totalRevenue, 0);
    const collected = statRows.reduce((n, r) => n + r.paidRevenue, 0);

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['bookings'] });
    const statusMutation = useMutation({
        mutationFn: ({ id, next }: { id: string; next: BookingStatus }) => updateBookingStatus(id, next),
        onSuccess: () => { toast({ title: 'Booking updated' }); refresh(); },
        onError: (e: Error) => toast({ title: 'Could not update booking', description: e.message, variant: 'destructive' }),
    });
    // Part paid needs the amount: the traveller's receipt and the invoice show it.
    const [part, setPart] = useState<{ b: ManagedBooking; amount: string } | null>(null);
    const askPart = (b: ManagedBooking) => setPart({ b, amount: b.paidAmount > 0 && b.paidAmount < b.pricing.totalPrice ? String(b.paidAmount) : '' });
    const partAmount = Number(part?.amount);
    const partOk = !!part && partAmount > 0 && partAmount < part.b.pricing.totalPrice;
    const paymentMutation = useMutation({
        mutationFn: ({ b, next, amount }: { b: ManagedBooking; next: PaymentStatus; amount?: number }) =>
            updatePaymentStatus(b.id, next, next === 'paid' ? b.pricing.totalPrice : next === 'unpaid' ? 0 : amount),
        onSuccess: () => { toast({ title: 'Payment updated' }); refresh(); },
        onError: (e: Error) => toast({ title: 'Could not update payment', description: e.message, variant: 'destructive' }),
    });

    const rows = list.data?.items ?? [];
    const pagination = list.data?.pagination;
    const countFor = (k: 'all' | BookingStatus) => (k === 'all' ? totalCount : byStatus(k)?.count ?? 0);

    return (
        <div className="container space-y-5">
            <DashboardCardHeader
                title="Bookings"
                description={admin ? 'Every booking made on the tours you can manage' : 'Every booking made on your tours. TourBnT collects the money and pays you after the trip.'}
            />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard icon={Users} label="Total bookings" value={String(totalCount)} />
                <StatCard icon={Clock} label="Awaiting confirmation" value={String(byStatus('pending')?.count ?? 0)} />
                <StatCard icon={DollarSign} label="Booked revenue" value={money(revenue)} />
                <StatCard icon={Wallet} label="Collected" value={money(collected)} />
            </div>

            <Tabs value={status} onValueChange={(v) => { setStatus(v as typeof status); setPage(1); }}>
                <TabsList className="h-auto flex-wrap justify-start gap-1">
                    {STATUS_TABS.map((t) => (
                        <TabsTrigger key={t.key} value={t.key} className="gap-1.5">
                            {t.label}
                            <span className="rounded-full bg-muted-foreground/15 px-1.5 text-xs tabular-nums">{countFor(t.key)}</span>
                        </TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>

            <div className="space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="relative w-full sm:w-80">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input type="search" placeholder="Search reference, traveller or tour…" className="pl-8" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
                        </div>
                        <select className={selectClass} value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }} aria-label="Payment status">
                            <option value="all">All payments</option>
                            {(['unpaid', 'partial', 'paid', 'refunded'] as const).map((p) => <option key={p} value={p} className="capitalize">{p}</option>)}
                        </select>
                    </div>

                    {list.isError ? (
                        <p className="text-sm text-destructive">{list.error instanceof Error ? list.error.message : 'Failed to load bookings.'}</p>
                    ) : list.isLoading ? (
                        <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
                    ) : rows.length === 0 ? (
                        <EmptyState icon={<CalendarCheck className="h-14 w-14" />} title="No bookings found" description="Try a different status, payment filter or search." />
                    ) : (
                        <div className="overflow-x-auto rounded-lg border bg-card">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                                        <TableHead>Booking</TableHead>
                                        <TableHead>Traveller</TableHead>
                                        <TableHead>Departure</TableHead>
                                        <TableHead className="text-right">Total / paid</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Payment</TableHead>
                                        <TableHead>{admin ? 'Seller payout' : 'Your payout'}</TableHead>
                                        <TableHead className="w-px"><span className="sr-only">Actions</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rows.map((b) => {
                                        const { adults = 0, children = 0, infants = 0 } = b.participants;
                                        const pax = adults + children + infants;
                                        return (
                                            <TableRow key={b.id}>
                                                <TableCell className="min-w-64 max-w-72">
                                                    <div className="truncate font-medium" title={b.tourTitle}>{b.tourTitle}</div>
                                                    <div className="truncate text-xs text-muted-foreground"><span className="font-mono">{b.bookingReference}</span> · booked {format(new Date(b.bookingDate), 'd MMM yyyy')}</div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-medium flex items-center gap-1.5">{b.contactName}{b.isGuestBooking && <Badge variant="outline" className="text-[10px] px-1.5 py-0">Guest</Badge>}</div>
                                                    <div className="max-w-48 truncate text-xs text-muted-foreground" title={b.contactEmail}>{b.contactEmail}</div>
                                                </TableCell>
                                                <TableCell className="whitespace-nowrap text-sm">
                                                    {formatCalendarDay(b.departureDate, 'd MMM yyyy')}
                                                    <div className="text-xs text-muted-foreground" title={`${adults} adults, ${children} children, ${infants} infants`}>{pax} traveller{pax === 1 ? '' : 's'}</div>
                                                </TableCell>
                                                <TableCell className="text-right text-sm whitespace-nowrap">{money(b.pricing.totalPrice, b.pricing.currency)}<div className="text-xs text-muted-foreground">{money(b.paidAmount, b.pricing.currency)} paid</div></TableCell>
                                                <TableCell><StatusBadge status={b.status} /></TableCell>
                                                <TableCell><StatusBadge status={b.paymentStatus} /></TableCell>
                                                <TableCell className="whitespace-nowrap text-sm">
                                                    {admin && b.sellerName && <div className="max-w-44 truncate" title={b.sellerName}>{b.sellerName}</div>}
                                                    {payoutState(b) !== NOTHING && <div title={`After ${money(b.commissionAmount ?? 0, b.pricing.currency)} commission`}><span className="font-medium">{money(b.sellerEarning ?? 0, b.pricing.currency)}</span>{b.commissionRate != null && <span className="text-xs text-muted-foreground"> after {b.commissionRate}%</span>}</div>}
                                                    <div className="text-xs text-muted-foreground">{payoutState(b)}</div>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions for booking ${b.bookingReference}`}><MoreHorizontal className="h-4 w-4" /></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            {/* A cancelled booking can't be reopened (the server refuses it). */}
                                                            {b.status !== 'cancelled' && (
                                                                <>
                                                                    <DropdownMenuLabel>Booking status</DropdownMenuLabel>
                                                                    {(['confirmed', 'completed', 'cancelled'] as const).filter((s) => s !== b.status).map((s) => (
                                                                        <DropdownMenuItem key={s} className="capitalize" onClick={() => { if (s !== 'cancelled' || confirm(`Cancel booking ${b.bookingReference}? A cancelled booking cannot be reopened.`)) statusMutation.mutate({ id: b.id, next: s }); }}>Mark {s}</DropdownMenuItem>
                                                                    ))}
                                                                    <DropdownMenuSeparator />
                                                                </>
                                                            )}
                                                            {admin && <DropdownMenuLabel>Payment</DropdownMenuLabel>}
                                                            {admin && (['paid', 'partial', 'unpaid', 'refunded'] as const).filter((p) => p !== b.paymentStatus || p === 'partial').map((p) => (
                                                                <DropdownMenuItem key={p} className="capitalize" onClick={() => (p === 'partial' ? askPart(b) : paymentMutation.mutate({ b, next: p }))}>{p === b.paymentStatus ? 'Change paid amount' : `Mark ${p}`}</DropdownMenuItem>
                                                            ))}
                                                            {admin && <DropdownMenuSeparator />}
                                                            <DropdownMenuItem asChild><Link href={`/booking/${b.id}/invoice`}>View invoice</Link></DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    )}

                    {pagination && (
                        <PaginationControls
                            page={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.totalItems} limit={pagination.limit}
                            onPageChange={setPage} onLimitChange={(l) => { setLimit(l); setPage(1); }} isFetching={list.isFetching && !list.isLoading}
                        />
                    )}
            </div>
            <Dialog open={!!part} onOpenChange={(open) => { if (!open) setPart(null); }}>
                <DialogContent>
                    {part && (
                        <form
                            className="space-y-4"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (!partOk) return;
                                paymentMutation.mutate({ b: part.b, next: 'partial', amount: partAmount });
                                setPart(null);
                            }}
                        >
                            <DialogHeader>
                                <DialogTitle>Part paid</DialogTitle>
                                <DialogDescription>
                                    How much has {part.b.contactName} paid in total? The price is {part.b.pricing.currency} {part.b.pricing.totalPrice}.
                                </DialogDescription>
                            </DialogHeader>
                            <Input type="number" inputMode="decimal" step="0.01" min="0.01" max={part.b.pricing.totalPrice - 0.01} required autoFocus aria-label="Paid so far" value={part.amount} onChange={(e) => setPart({ ...part, amount: e.target.value })} />
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={() => setPart(null)}>Cancel</Button>
                                <Button type="submit" disabled={!partOk}>Save</Button>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
