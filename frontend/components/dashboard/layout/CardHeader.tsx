'use client';

import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { pageIcon } from './dashboardNavigation';

interface DashboardCardHeaderProps {
    title: string;
    description?: string;
    actions?: ReactNode;
    backButton?: { label?: string; onClick: () => void };
    /** Defaults to the icon this page has in the menu. */
    icon?: LucideIcon;
}

/** The title row of a dashboard page: icon, name and one line on the left, its buttons on the right. */
export function DashboardCardHeader({ title, description, actions, backButton, icon }: DashboardCardHeaderProps) {
    const pathname = usePathname();
    const Icon = icon ?? pageIcon(pathname);
    return (
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
                {backButton ? (
                    <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-xl" onClick={backButton.onClick} aria-label={backButton.label || 'Go back'}>
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Button>
                ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        {/* The icon is looked up from a fixed list, not created here. */}
                        {/* eslint-disable-next-line react-hooks/static-components */}
                        <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                )}
                <div className="min-w-0">
                    <h1 className="break-words text-2xl font-bold leading-8 text-balance">{title}</h1>
                    {description && <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{description}</p>}
                </div>
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}
