'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { LogIn, Mail, MapPin, MessageCircle } from 'lucide-react';
import { getConversations } from '@/lib/api/conversations';
import type { Conversation } from '@/lib/api/conversations';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { StatusPill } from '@/components/common/StatusPill';
import { formatDay } from '@/lib/tourDisplay';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function EnquiriesPage() {
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getConversations({ limit: 50 })
            .then((res) => {
                if (cancelled) return;
                setConversations(res.items ?? []);
                setAuthError(false);
            })
            .catch(() => {
                if (!cancelled) {
                    setConversations([]);
                    setAuthError(true);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const enquiries = useMemo(
        () => conversations.filter((c) => c.type === 'enquiry' || c.type === 'contact'),
        [conversations]
    );

    return (
        <>
            <PageBanner title="My Enquiries" subtitle="Your questions and the replies from tour operators and our team" crumbs={[{ label: 'My Enquiries' }]} />
            <PageBody className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <SectionHeading icon={MessageCircle}>{enquiries.length} {enquiries.length === 1 ? 'enquiry' : 'enquiries'}</SectionHeading>
                        <Button asChild><Link href="/contact"><Mail className="mr-2 h-4 w-4" aria-hidden="true" />New enquiry</Link></Button>
                    </div>

                    {/* Content state */}
                    {authError ? (
                        <EmptyState icon={LogIn} title="Sign in to view your enquiries" text="Your enquiries are linked to your account. Please sign in to see and reply to previous conversations.">
                            <Button asChild><Link href="/auth/login?redirect=/enquiry">Sign in</Link></Button>
                        </EmptyState>
                    ) : loading ? (
                        <LoadingState>Loading your enquiries…</LoadingState>
                    ) : enquiries.length === 0 ? (
                        <EmptyState icon={MessageCircle} title="You don't have any enquiries yet" text="Have a question about a tour or booking? Send us an enquiry and we'll get back to you as soon as possible.">
                            <Button asChild><Link href="/contact">Submit an enquiry</Link></Button>
                        </EmptyState>
                    ) : (
                        <div className="grid gap-4">
                            {enquiries.map((c) => {
                                const id =
                                    (c as { id?: string }).id ??
                                    (c as { _id?: string })._id ??
                                    '';

                                const tour =
                                    c.tourId && typeof c.tourId === 'object'
                                        ? (c.tourId as {
                                              _id?: string;
                                              id?: string;
                                              slug?: string;
                                              title?: string;
                                              code?: string;
                                              coverImage?: string;
                                              images?: string[];
                                          })
                                        : null;

                                const tourTitle = tour?.title;
                                const tourCode = tour?.code;
                                const tourSlug = tour?.slug || tour?._id || tour?.id;
                                const tourCover =
                                    tour?.coverImage ||
                                    (Array.isArray(tour?.images) ? tour?.images[0] : undefined);

                                const statusLabel =
                                    c.status === 'open'
                                        ? 'Open'
                                        : c.status === 'replied'
                                        ? 'Replied'
                                        : 'Closed';
                                return (
                                    <Card
                                        key={id}
                                        className="rounded-xl py-0 shadow-none transition-shadow hover:shadow-lg"
                                    >
                                        <CardContent className="p-5 sm:p-6 flex flex-col gap-4">
                                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                                                <div className="space-y-1">
                                                    <h2 className="text-lg font-semibold text-foreground line-clamp-2">
                                                        {c.subject}
                                                    </h2>
                                                    <p className="text-sm text-muted-foreground">
                                                        {c.type === 'enquiry'
                                                            ? 'Tour enquiry'
                                                            : 'Contact'}
                                                        {tourCode && (
                                                            <span className="ml-2">
                                                                · Code: {tourCode}
                                                            </span>
                                                        )}
                                                    </p>
                                                    <p className="text-sm text-muted-foreground">
                                                        Updated{' '}
                                                        {formatDay(c.updatedAt)}
                                                    </p>

                                                    {tour && tourSlug && (
                                                        <Link
                                                            href={`/tours/${tourSlug}`}
                                                            className="mt-3 flex items-center gap-3 group"
                                                            aria-label={`View tour ${tourTitle ?? ''}`}
                                                        >
                                                            <div className="h-12 w-12 rounded-md overflow-hidden bg-muted flex-shrink-0">
                                                                {tourCover ? (
                                                                    <Image
                                                                        src={tourCover}
                                                                        alt={tourTitle || 'Tour cover image'}
                                                                        width={48}
                                                                        height={48}
                                                                        className="h-full w-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <span className="flex h-full w-full items-center justify-center text-muted-foreground"><MapPin className="h-5 w-5" aria-hidden="true" /></span>
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">
                                                                    {tourTitle ?? 'View related tour'}
                                                                </p>
                                                                <p className="text-sm text-muted-foreground truncate">
                                                                    View tour details
                                                                </p>
                                                            </div>
                                                        </Link>
                                                    )}
                                                </div>
                                                <div className="flex flex-col items-start sm:items-end gap-2">
                                                    <StatusPill status={c.status} label={statusLabel} />
                                                    <Button
                                                        asChild
                                                        size="sm"
                                                        variant="outline"
                                                        
                                                    >
                                                        <Link
                                                            href={`/enquiry/${id}`}
                                                            aria-label={`View enquiry ${c.subject}`}
                                                        >
                                                            View thread
                                                        </Link>
                                                    </Button>
                                                </div>
                                            </div>
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                    )}
            </PageBody>
        </>
    );
}
