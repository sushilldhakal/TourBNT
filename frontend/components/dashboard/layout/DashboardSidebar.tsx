'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Mountain, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/lib/hooks/useAuth';
import { useMyBusinessPartners } from '@/lib/queries';
import type { DashboardSidebarProps, NavigationItem } from '@/types/dashboard';
import { activeHref, getNavigation } from './dashboardNavigation';

const rowClass = 'flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring';
const idleClass = 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground';
const activeClass = 'bg-sidebar-accent font-semibold text-sidebar-foreground [&>svg]:text-sidebar-primary';

/** `collapsed` shows icons only; `onNavigate` lets the mobile drawer close itself. */
function Menu({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
    const pathname = usePathname();
    const { userRole, user } = useAuth();
    const { data: businesses } = useMyBusinessPartners(!!user?.id);
    const sections = useMemo(() => getNavigation(userRole, businesses), [userRole, businesses]);
    const current = activeHref(sections, pathname);
    // Groups open by themselves around the current page; a click overrides that.
    const [toggled, setToggled] = useState<Record<string, boolean>>({});

    const renderLink = (item: NavigationItem, active: boolean, nested = false) => {
        const Icon = item.icon;
        const link = (
            <Link
                href={item.href!}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                aria-label={collapsed ? item.label : undefined}
                className={cn(rowClass, active ? activeClass : idleClass, collapsed && 'justify-center px-0', nested && 'h-8')}
            >
                {!nested && <Icon className="h-4 w-4 shrink-0" />}
                {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
        );
        if (!collapsed) return link;
        return (
            <Tooltip>
                <TooltipTrigger asChild>{link}</TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
        );
    };

    return (
        <nav aria-label="Dashboard" className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
            {sections.map((section, i) => (
                <div key={section.title ?? 'main'} className={cn(i > 0 && (collapsed ? 'mt-3 border-t border-sidebar-border pt-3' : 'mt-5'))}>
                    {section.title && !collapsed && (
                        <p className="mb-1 px-3 text-xs font-medium text-muted-foreground">{section.title}</p>
                    )}
                    <ul className="space-y-0.5">
                        {section.items.map((item) => {
                            if (!item.children) return <li key={item.label}>{renderLink(item, item.href === current)}</li>;
                            const hasCurrent = item.children.some((child) => child.href === current);
                            // Icons only: no room for a submenu, so the icon opens the group's first page.
                            if (collapsed) return <li key={item.label}>{renderLink({ ...item, href: item.children[0].href }, hasCurrent)}</li>;
                            const open = toggled[item.label] ?? hasCurrent;
                            const Icon = item.icon;
                            return (
                                <li key={item.label}>
                                    <button
                                        type="button"
                                        aria-expanded={open}
                                        onClick={() => setToggled((prev) => ({ ...prev, [item.label]: !open }))}
                                        className={cn(rowClass, idleClass, hasCurrent && 'font-semibold text-sidebar-foreground')}
                                    >
                                        <Icon className="h-4 w-4 shrink-0" />
                                        <span className="flex-1 truncate text-left">{item.label}</span>
                                        <ChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} />
                                    </button>
                                    {open && (
                                        <ul className="ml-5 mt-0.5 space-y-0.5 border-l border-sidebar-border pl-2">
                                            {item.children.map((child) => <li key={child.href}>{renderLink(child, child.href === current, true)}</li>)}
                                        </ul>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
        </nav>
    );
}

function Brand({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
    return (
        <Link href="/dashboard" onClick={onNavigate} aria-label="Dashboard home" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Mountain className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            {!collapsed && <span className="text-base font-bold tracking-tight">TourBNT</span>}
        </Link>
    );
}

export function DashboardSidebar({ isCollapsed, onToggle, mobileMenuOpen }: DashboardSidebarProps) {
    return (
        <TooltipProvider delayDuration={200}>
            {/* Phone: a drawer. `inert` keeps its links out of the tab order while it is closed. */}
            <aside
                inert={!mobileMenuOpen}
                className={cn(
                    'fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 md:hidden',
                    mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
                )}
            >
                <div className="flex h-14 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
                    <Brand collapsed={false} onNavigate={onToggle} />
                    <button type="button" onClick={onToggle} aria-label="Close menu" className="rounded-md p-2 hover:bg-sidebar-accent">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <Menu collapsed={false} onNavigate={onToggle} />
            </aside>

            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:flex',
                    isCollapsed ? 'w-16' : 'w-60'
                )}
            >
                <div className={cn('flex h-14 shrink-0 items-center border-b border-sidebar-border', isCollapsed ? 'justify-center' : 'px-5')}>
                    <Brand collapsed={isCollapsed} />
                </div>
                <Menu collapsed={isCollapsed} />
            </aside>
        </TooltipProvider>
    );
}
