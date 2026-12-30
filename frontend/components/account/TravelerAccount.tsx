'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Bookmark, Building2, Calendar, CreditCard, Lock, MessageSquare, Star, Wallet } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { LoadingState } from '@/components/common/LoadingState';
import { StatusPill } from '@/components/common/StatusPill';
import { EmptyState } from '@/components/common/EmptyState';
import { BookingCard } from '@/components/booking/BookingCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import { changeMyPassword } from '@/lib/api/users';
import {
    getAccountBookings,
    getMyComments,
    getMyReviews,
    getSavedCards,
    getWishlist,
    removeWishlistTour,
    saveCards,
    type AccountBooking,
    type CardBrand,
    type SavedCard,
} from '@/lib/api/account';
import { BusinessProfileSection } from '@/components/dashboard/business/BusinessTypeDashboard';
import { useMyBusinessPartners } from '@/lib/queries';
import { useRole } from '@/lib/hooks/useRole';
import useUserStore from '@/lib/store/useUserStore';

const TABS = ['bookings', 'bookmarks', 'activity', 'payments', 'cards', 'password', 'business'] as const;
type AccountTab = (typeof TABS)[number];

const keys = {
    bookings: ['account', 'bookings'] as const,
    wishlist: ['account', 'wishlist'] as const,
    reviews: ['account', 'reviews'] as const,
    comments: ['account', 'comments'] as const,
    cards: ['account', 'cards'] as const,
};

function isTab(value: string | null): value is AccountTab {
    return TABS.some((tab) => tab === value);
}

function when(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return format(date, 'd MMM yyyy');
}

function money(amount: number | null | undefined, currency = 'USD'): string {
    if (amount == null || Number.isNaN(amount)) return '—';
    try {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
    } catch {
        return `${currency} ${amount.toFixed(2)}`;
    }
}

function labelOf(value: string): string {
    return value.replace(/_/g, ' ');
}

function Empty({ children }: { children: string }) {
    return <p className="rounded-xl border border-dashed bg-secondary/40 px-4 py-12 text-center text-muted-foreground">{children}</p>;
}

function Problem({ message }: { message: string }) {
    return <p className="text-sm text-destructive">{message}</p>;
}

export function TravelerAccount() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { isAuthenticated, isHydrated } = useRole();
    const name = useUserStore((state) => state.user.name);
    // Until a first application is approved the dashboard is closed, so it is followed up here.
    const { data: businesses } = useMyBusinessPartners(isAuthenticated);
    const requested = searchParams.get('tab');
    const [tab, setTab] = useState<AccountTab>(isTab(requested) ? requested : 'bookings');
    const [seenRequest, setSeenRequest] = useState(requested);

    if (requested !== seenRequest) {
        setSeenRequest(requested);
        if (isTab(requested)) setTab(requested);
    }

    useEffect(() => {
        if (isHydrated && !isAuthenticated) {
            router.replace('/auth/login?redirect=/account');
        }
    }, [isHydrated, isAuthenticated, router]);

    if (!isHydrated) {
        return <PageBody><LoadingState>Loading your account…</LoadingState></PageBody>;
    }

    if (!isAuthenticated) {
        return <PageBody><LoadingState>Redirecting to sign in…</LoadingState></PageBody>;
    }

    const selectTab = (next: string) => {
        if (!isTab(next)) return;
        setTab(next);
        const params = new URLSearchParams(searchParams.toString());
        params.set('tab', next);
        router.replace(`/account?${params.toString()}`, { scroll: false });
    };

    return (
        <>
            <PageBanner
                title={<>Hello{name ? `, ${name}` : ''}</>}
                subtitle="Your bookings, saved tours, reviews, payments and account settings"
                crumbs={[{ label: 'My Account' }]}
            />
            <PageBody>
            <Tabs value={tab} onValueChange={selectTab}>
                <TabsList className="mb-8 grid h-auto w-full grid-cols-2 gap-1 rounded-xl border bg-secondary p-1.5 sm:grid-cols-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="bookings"><Calendar className="mr-1.5 h-4 w-4" />Bookings</TabsTrigger>
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="bookmarks"><Bookmark className="mr-1.5 h-4 w-4" />Bookmarks</TabsTrigger>
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="activity"><MessageSquare className="mr-1.5 h-4 w-4" />Reviews</TabsTrigger>
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="payments"><Wallet className="mr-1.5 h-4 w-4" />Payments</TabsTrigger>
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="cards"><CreditCard className="mr-1.5 h-4 w-4" />Cards</TabsTrigger>
                    <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="password"><Lock className="mr-1.5 h-4 w-4" />Password</TabsTrigger>
                    {!!businesses?.length && <TabsTrigger className="min-h-11 rounded-lg font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" value="business"><Building2 className="mr-1.5 h-4 w-4" />My business</TabsTrigger>}
                </TabsList>

                <TabsContent value="bookings"><BookingsPanel /></TabsContent>
                <TabsContent value="bookmarks"><BookmarksPanel /></TabsContent>
                <TabsContent value="activity"><ActivityPanel /></TabsContent>
                <TabsContent value="payments"><PaymentsPanel /></TabsContent>
                <TabsContent value="cards"><CardsPanel /></TabsContent>
                <TabsContent value="password"><PasswordPanel /></TabsContent>
                <TabsContent value="business"><BusinessProfileSection /></TabsContent>
            </Tabs>
            </PageBody>
        </>
    );
}

function BookingsPanel() {
    const query = useQuery({ queryKey: keys.bookings, queryFn: getAccountBookings });
    if (query.isLoading) return <Empty>Loading bookings…</Empty>;
    if (query.isError) return <Problem message={query.error instanceof Error ? query.error.message : 'Could not load bookings'} />;
    const bookings = query.data ?? [];
    if (bookings.length === 0) {
        return (
            <EmptyState icon={Calendar} title="You have no bookings yet" text="When you book a tour, it will show up here.">
                <Button asChild><Link href="/tours">Browse Tours</Link></Button>
            </EmptyState>
        );
    }
    return (
        <ul className="space-y-4">
            {bookings.map((booking) => <li key={booking.id}><BookingCard booking={booking} /></li>)}
        </ul>
    );
}

function BookmarksPanel() {
    const queryClient = useQueryClient();
    const { toast } = useToast();
    const query = useQuery({ queryKey: keys.wishlist, queryFn: getWishlist });
    const remove = useMutation({
        mutationFn: removeWishlistTour,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: keys.wishlist });
        },
        onError: (error: Error) => toast({ title: 'Could not remove bookmark', description: error.message, variant: 'destructive' }),
    });

    if (query.isLoading) return <Empty>Loading bookmarks…</Empty>;
    if (query.isError) return <Problem message={query.error instanceof Error ? query.error.message : 'Could not load bookmarks'} />;
    const tours = query.data ?? [];
    if (tours.length === 0) {
        return (
            <EmptyState icon={Bookmark} title="No saved tours yet" text="Press Save on a tour page and it will be listed here.">
                <Button asChild><Link href="/tours">Browse Tours</Link></Button>
            </EmptyState>
        );
    }

    return (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tours.map((tour) => (
                <li key={tour.tourId} className="group flex flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-lg">
                    <div className="relative aspect-[16/10] overflow-hidden bg-muted">
                        {tour.coverImage && <Image src={tour.coverImage} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 410px" className="object-cover" />}
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 p-4">
                        <h2 className="text-lg font-semibold leading-snug">
                            <Link href={`/tours/${tour.tourId}`} className="hover:text-primary hover:underline">{tour.title}</Link>
                        </h2>
                        <p className="text-sm text-muted-foreground">Saved {when(tour.savedAt)}</p>
                        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                            <strong className="text-xl text-primary">{money(tour.price)}</strong>
                            <Button variant="outline" disabled={remove.isPending} aria-label={`Remove ${tour.title} from saved tours`} onClick={() => remove.mutate(tour.tourId)}>Remove</Button>
                        </div>
                    </div>
                </li>
            ))}
        </ul>
    );
}

function ActivityPanel() {
    const reviews = useQuery({ queryKey: keys.reviews, queryFn: getMyReviews });
    const comments = useQuery({ queryKey: keys.comments, queryFn: getMyComments });
    return (
        <div className="grid gap-6 lg:grid-cols-2">
            <section>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-bold"><Star className="h-5 w-5 text-primary" />Reviews</h2>
                {reviews.isLoading ? <Empty>Loading reviews…</Empty> : reviews.isError ? (
                    <Problem message={reviews.error instanceof Error ? reviews.error.message : 'Could not load reviews'} />
                ) : (reviews.data ?? []).length === 0 ? (
                    <Empty>Reviews you leave on a tour will show up here.</Empty>
                ) : (
                    <ul className="space-y-3">
                        {(reviews.data ?? []).map((review) => (
                            <li key={review.id} className="rounded-xl border border-border p-4">
                                <p className="font-medium">
                                    <Link href={`/tours/${review.tourId}`} className="hover:underline">{review.tourTitle}</Link>
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">{review.rating} / 5 · {labelOf(review.status)} · {when(review.createdAt)}</p>
                                <p className="mt-2">{review.comment}</p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <section>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-bold"><MessageSquare className="h-5 w-5 text-primary" />Comments</h2>
                {comments.isLoading ? <Empty>Loading comments…</Empty> : comments.isError ? (
                    <Problem message={comments.error instanceof Error ? comments.error.message : 'Could not load comments'} />
                ) : (comments.data ?? []).length === 0 ? (
                    <Empty>Comments you leave on a story will show up here.</Empty>
                ) : (
                    <ul className="space-y-3">
                        {(comments.data ?? []).map((comment) => (
                            <li key={comment.id} className="rounded-xl border border-border p-4">
                                <p className="font-medium">
                                    <Link href={`/blog/${comment.postId}`} className="hover:underline">{comment.postTitle}</Link>
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">{comment.approve ? 'Visible' : 'Waiting for approval'} · {when(comment.createdAt)}</p>
                                <p className="mt-2">{comment.text}</p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

function PaymentsPanel() {
    const query = useQuery({ queryKey: keys.bookings, queryFn: getAccountBookings });
    if (query.isLoading) return <Empty>Loading payments…</Empty>;
    if (query.isError) return <Problem message={query.error instanceof Error ? query.error.message : 'Could not load payments'} />;
    const rows = (query.data ?? []).filter((booking) => booking.paidAmount > 0 || booking.paymentStatus !== 'unpaid');
    if (rows.length === 0) return <Empty>Payments for your bookings will be listed here.</Empty>;
    return (
        <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Booking</th>
                        <th className="px-4 py-3 font-medium">Method</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Paid</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((booking) => (
                        <PaymentRow key={booking.id} booking={booking} />
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function PaymentRow({ booking }: { booking: AccountBooking }) {
    return (
        <tr className="border-t border-border">
            <td className="px-4 py-3 whitespace-nowrap">{when(booking.createdAt)}</td>
            <td className="px-4 py-3">
                <Link href={`/booking/${booking.id}/invoice`} className="font-semibold hover:text-primary hover:underline">{booking.tourTitle}</Link>
                <p className="text-xs text-muted-foreground">{booking.bookingReference} · {labelOf(booking.paymentType)}</p>
            </td>
            <td className="px-4 py-3 capitalize">{booking.paymentMethod ? labelOf(booking.paymentMethod) : '—'}</td>
            <td className="px-4 py-3"><StatusPill status={booking.paymentStatus} label={booking.paymentStatus === 'partial' ? 'part paid' : undefined} /></td>
            <td className="px-4 py-3 text-right whitespace-nowrap">{money(booking.paidAmount, booking.pricing?.currency)}</td>
        </tr>
    );
}

const BRANDS: { value: CardBrand; label: string }[] = [
    { value: 'visa', label: 'Visa' },
    { value: 'mastercard', label: 'Mastercard' },
    { value: 'amex', label: 'American Express' },
    { value: 'other', label: 'Other' },
];

function CardsPanel() {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const query = useQuery({ queryKey: keys.cards, queryFn: getSavedCards });
    const [draft, setDraft] = useState({ cardholderName: '', brand: 'visa' as CardBrand, last4: '', expiryMonth: '', expiryYear: '' });

    const persist = useMutation({
        mutationFn: saveCards,
        onSuccess: (cards) => {
            queryClient.setQueryData(keys.cards, cards);
            setDraft({ cardholderName: '', brand: 'visa', last4: '', expiryMonth: '', expiryYear: '' });
            toast({ title: 'Card saved', description: 'Only the last four digits are kept.' });
        },
        onError: (error: Error) => toast({ title: 'Could not save card', description: error.message, variant: 'destructive' }),
    });

    const cards = query.data ?? [];

    const addCard = () => {
        const next: SavedCard = {
            id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `card-${Date.now()}`,
            brand: draft.brand,
            last4: draft.last4.trim(),
            expiryMonth: Number(draft.expiryMonth),
            expiryYear: Number(draft.expiryYear),
            cardholderName: draft.cardholderName.trim(),
        };
        persist.mutate([...cards, next]);
    };

    const removeCard = (id: string) => persist.mutate(cards.filter((card) => card.id !== id));

    return (
        <div className="grid gap-6 lg:grid-cols-2">
            <Card className="rounded-xl shadow-none">
                <CardHeader>
                    <CardTitle>Saved cards</CardTitle>
                    <CardDescription>We store the brand, the name, the expiry, and the last four digits. Never the full number or the security code.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {query.isLoading ? <Empty>Loading cards…</Empty> : query.isError ? (
                        <Problem message={query.error instanceof Error ? query.error.message : 'Could not load cards'} />
                    ) : cards.length === 0 ? (
                        <Empty>No card saved yet.</Empty>
                    ) : cards.map((card) => (
                        <div key={card.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
                            <div>
                                <p className="font-medium capitalize">{card.brand} ···· {card.last4}</p>
                                <p className="text-sm text-muted-foreground">{card.cardholderName} · {String(card.expiryMonth).padStart(2, '0')}/{card.expiryYear}</p>
                            </div>
                            <Button variant="outline" size="sm" disabled={persist.isPending} onClick={() => removeCard(card.id)}>Remove</Button>
                        </div>
                    ))}
                </CardContent>
            </Card>
            <Card className="rounded-xl shadow-none">
                <CardHeader>
                    <CardTitle>Add a card</CardTitle>
                    <CardDescription>Type only the last four digits of the card you want to recognize at checkout.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="card-name">Name on card</Label>
                        <Input id="card-name" value={draft.cardholderName} onChange={(event) => setDraft({ ...draft, cardholderName: event.target.value })} autoComplete="cc-name" />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="card-brand">Brand</Label>
                        <select
                            id="card-brand"
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                            value={draft.brand}
                            onChange={(event) => setDraft({ ...draft, brand: event.target.value as CardBrand })}
                        >
                            {BRANDS.map((brand) => <option key={brand.value} value={brand.value}>{brand.label}</option>)}
                        </select>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="card-last4">Last 4</Label>
                            <Input id="card-last4" inputMode="numeric" maxLength={4} value={draft.last4} onChange={(event) => setDraft({ ...draft, last4: event.target.value.replace(/\D/g, '').slice(0, 4) })} autoComplete="off" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="card-month">Month</Label>
                            <Input id="card-month" inputMode="numeric" placeholder="MM" maxLength={2} value={draft.expiryMonth} onChange={(event) => setDraft({ ...draft, expiryMonth: event.target.value.replace(/\D/g, '').slice(0, 2) })} autoComplete="cc-exp-month" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="card-year">Year</Label>
                            <Input id="card-year" inputMode="numeric" placeholder="YYYY" maxLength={4} value={draft.expiryYear} onChange={(event) => setDraft({ ...draft, expiryYear: event.target.value.replace(/\D/g, '').slice(0, 4) })} autoComplete="cc-exp-year" />
                        </div>
                    </div>
                    <Button type="button" disabled={persist.isPending || cards.length >= 5} onClick={addCard}>Save card</Button>
                </CardContent>
            </Card>
        </div>
    );
}

function PasswordPanel() {
    const { toast } = useToast();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const change = useMutation({
        mutationFn: changeMyPassword,
        onSuccess: () => {
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            toast({ title: 'Password updated' });
        },
        onError: (error: Error) => toast({ title: 'Could not change password', description: error.message, variant: 'destructive' }),
    });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (newPassword.length < 8) {
            toast({ title: 'Password too short', description: 'Use at least 8 characters.', variant: 'destructive' });
            return;
        }
        if (newPassword !== confirmPassword) {
            toast({ title: 'Passwords do not match', variant: 'destructive' });
            return;
        }
        change.mutate({ currentPassword, newPassword });
    };

    return (
        <Card className="max-w-md rounded-xl shadow-none">
            <CardHeader>
                <CardTitle>Change password</CardTitle>
                <CardDescription>Enter the password you use now, then choose a new one.</CardDescription>
            </CardHeader>
            <CardContent>
                <form className="space-y-4" onSubmit={submit}>
                    <div className="space-y-2">
                        <Label htmlFor="current-password">Current password</Label>
                        <Input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="new-password">New password</Label>
                        <Input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={8} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="confirm-password">Confirm new password</Label>
                        <Input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} />
                    </div>
                    <Button type="submit" disabled={change.isPending}>{change.isPending ? 'Saving…' : 'Update password'}</Button>
                </form>
            </CardContent>
        </Card>
    );
}
