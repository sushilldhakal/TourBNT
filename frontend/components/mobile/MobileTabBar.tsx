'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarCheck, Heart, Search, UserRound, type LucideIcon } from 'lucide-react';
import { useRole } from '@/lib/hooks/useRole';
import { signInLink } from '@/lib/signInRedirect';
import { cn } from '@/lib/utils';

const PAGES = ['/', '/tours', '/destinations', '/categories', '/account', '/booking'];

/** The browsing pages. Pages with their own bar or a task to finish (a tour, checkout) go without. */
export const hasTabBar = (pathname: string) => PAGES.includes(pathname.replace(/(.)\/$/, '$1'));

/** The main places on a phone, at the bottom of the screen. */
export function MobileTabBar() {
    const pathname = usePathname() ?? '/';
    const { isAuthenticated, isHydrated, canAccessDashboard } = useRole();
    if (!hasTabBar(pathname)) return null;

    const signedIn = isHydrated && isAuthenticated;
    const to = (path: string) => (signedIn ? path : signInLink(path));
    const bookings = signedIn && canAccessDashboard ? '/booking' : '/account?tab=bookings';
    const tabs: { label: string; href: string; icon: LucideIcon; here?: boolean }[] = [
        { label: 'Explore', href: '/', icon: Search, here: !pathname.startsWith('/account') && !pathname.startsWith('/booking') },
        { label: 'Saved', href: to('/account?tab=bookmarks'), icon: Heart },
        { label: 'Bookings', href: to(bookings), icon: CalendarCheck, here: pathname.startsWith('/booking') },
        signedIn
            ? { label: 'Account', href: canAccessDashboard ? '/dashboard' : '/account', icon: UserRound, here: pathname.startsWith('/account') }
            : { label: 'Log in', href: '/auth/login', icon: UserRound },
    ];

    return (
        <nav aria-label="Main places" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
            {tabs.map(({ label, href, icon: Icon, here }) => (
                <Link key={label} href={href} aria-current={here ? 'page' : undefined} className={cn('flex h-16 flex-col items-center justify-center gap-1 text-xs font-bold', here ? 'text-primary' : 'text-muted-foreground')}>
                    <Icon className="h-6 w-6" aria-hidden="true" />{label}
                </Link>
            ))}
        </nav>
    );
}
