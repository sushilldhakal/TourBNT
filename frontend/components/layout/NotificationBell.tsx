'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { getNotifications, markNotificationAsRead } from '@/lib/api/notifications';

/** The last few messages from TourBnT, such as the answer to a business application. */
export function NotificationBell({ userId }: { userId: string | null }) {
    const [open, setOpen] = useState(false);
    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ['notifications', 'header', userId],
        queryFn: () => getNotifications({ limit: 5 }),
        enabled: !!userId,
        staleTime: 60_000,
    });
    const unread = data?.unreadCount ?? 0;

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open]);

    const close = async () => {
        setOpen(false);
        const seen = data?.items.filter((n) => !n.isRead) ?? [];
        if (!seen.length) return;
        await Promise.allSettled(seen.map((n) => markNotificationAsRead(n.id)));
        refetch();
    };

    return (
        <div className="relative ml-3">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => (open ? close() : setOpen(true))}
                className="relative rounded-full bg-primary/20 p-1 text-muted-foreground hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-secondary"
            >
                <span className="sr-only">Notifications{unread > 0 ? `, ${unread} unread` : ''}</span>
                <Bell className="h-6 w-6" aria-hidden="true" />
                {unread > 0 && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-destructive" aria-hidden="true" />}
            </button>
            {open && (
                <>
                    <div className="fixed inset-0 z-10" aria-hidden="true" onClick={close} />
                    <div className="fixed inset-x-2 z-20 mt-2 max-h-96 overflow-y-auto rounded-md bg-card py-1 shadow-lg ring-1 ring-border sm:absolute sm:inset-x-auto sm:right-0 sm:w-80">
                        <p className="px-4 py-2 text-sm font-semibold">Notifications</p>
                        {isLoading ? <p className="px-4 py-3 text-sm text-muted-foreground">Loading…</p>
                            : isError ? <p className="px-4 py-3 text-sm text-muted-foreground">Could not load your notifications.</p>
                                : !data?.items.length ? <p className="px-4 py-3 text-sm text-muted-foreground">No notifications yet</p>
                                    : data.items.map((n) => {
                                        const text = (
                                            <>
                                                <span className={n.isRead ? 'block' : 'block font-semibold'}>{n.title}</span>
                                                <span className="block text-muted-foreground">{n.message}</span>
                                            </>
                                        );
                                        // Works for every account, also before a first business is approved.
                                        return n.data?.businessPartnerId
                                            ? <Link key={n.id} href="/account?tab=business" onClick={close} className="block px-4 py-2 text-sm hover:bg-accent">{text}</Link>
                                            : <div key={n.id} className="px-4 py-2 text-sm">{text}</div>;
                                    })}
                    </div>
                </>
            )}
        </div>
    );
}
