'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Home } from 'lucide-react';
import { useBreadcrumbs } from '@/providers/BreadcrumbsProvider';
import { useEffect, useRef } from 'react';
import { pageLabel } from './dashboardNavigation';

/**
 * Breadcrumbs Component
 * Migrated from dashboard/src/userDefinedComponents/Breadcrumb.tsx
 * Displays navigation breadcrumb trail
 */

export function Breadcrumbs() {
    const pathname = usePathname();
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
            const parent = pathSegments.length > index + 1 && href === '/dashboard/tours' ? 'Tours' : undefined;
            const label = parent ?? pageLabel(href) ?? segment
                .split('-')
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');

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
