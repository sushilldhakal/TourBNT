'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Home } from 'lucide-react';
import { useBreadcrumbs } from '@/providers/BreadcrumbsProvider';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/lib/hooks/useAuth';
import { canAccessDashboardPath } from '@/lib/config/dashboardAccess';
import { pageLabel } from './dashboardNavigation';

const SECTION_LABEL: Record<string, string> = { '/dashboard/tours': 'Tours', '/dashboard/posts': 'Posts' };
/** Partners know this page by the name in their own menu. */
const PARTNER_LABEL: Record<string, string> = { '/dashboard/operations/timeline': 'Daily operations' };

/**
 * Breadcrumbs Component
 * Migrated from dashboard/src/userDefinedComponents/Breadcrumb.tsx
 * Displays navigation breadcrumb trail
 */

export function Breadcrumbs() {
    const pathname = usePathname();
    const { user } = useAuth();
    const role = user.roles;
    const isOperator = role === 'admin' || role === 'seller';
    const { breadcrumbs, clearBreadcrumbs } = useBreadcrumbs();
    const prevPathnameRef = useRef<string>(pathname);

    // Clear breadcrumbs when pathname changes (navigation to different page)
    useEffect(() => {
        if (prevPathnameRef.current !== pathname) {
            clearBreadcrumbs();
            prevPathnameRef.current = pathname;
        }
    }, [pathname, clearBreadcrumbs]);

    // Generate breadcrumbs from pathname if not set manually
    const pathSegments = pathname.split('/').filter(Boolean);

    const defaultBreadcrumbs = pathSegments
        .map((segment, index) => {
            const href = '/' + pathSegments.slice(0, index + 1).join('/');

            // The home icon already stands for /dashboard, and an id means nothing to a reader.
            const isId = /\d/.test(segment) || (segment.length > 20 && !/[-_]/.test(segment));
            if (segment === 'dashboard' || isId) {
                return null;
            }

            // Say what the menu says; only pages outside the menu are named from their address.
            const label = SECTION_LABEL[href] ?? (isOperator ? undefined : PARTNER_LABEL[href]) ?? pageLabel(href) ?? segment
                .split('-')
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');

            // A partner's timeline hangs under a page only operators may open.
            if (index < pathSegments.length - 1 && !canAccessDashboardPath(href, role)) return null;

            // There is no page at /…/edit itself.
            return { label, href: segment === 'edit' ? '' : href };
        })
        .filter(Boolean) as Array<{ label: string; href: string }>;

    const displayBreadcrumbs = breadcrumbs.length > 0 ? breadcrumbs : defaultBreadcrumbs;

    return (
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 whitespace-nowrap text-sm text-muted-foreground">
            <Link
                href="/dashboard"
                className="flex items-center hover:text-foreground transition-colors"
                aria-label="Dashboard home"
            >
                <Home className="h-4 w-4" aria-hidden="true" />
            </Link>

            {displayBreadcrumbs.map((crumb, index) => (
                <div key={crumb.label} className="flex min-w-0 items-center gap-2">
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {index === displayBreadcrumbs.length - 1 || !crumb.href ? (
                        <span className={index === displayBreadcrumbs.length - 1 ? 'truncate font-medium text-foreground' : undefined}>
                            {crumb.label}
                        </span>
                    ) : (
                        <Link
                            href={crumb.href}
                            className="hover:text-foreground transition-colors"
                        >
                            {crumb.label}
                        </Link>
                    )}
                </div>
            ))}
        </nav>
    );
}
