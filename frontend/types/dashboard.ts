/**
 * Dashboard layout, navigation, and shared component types.
 */

import type { ComponentType } from 'react';
import type { ColumnDef } from '@tanstack/react-table';

// ─── Navigation ─────────────────────────────────────────────────────────────

export interface NavigationItem {
    /** Missing on a group, which has `children` instead. */
    href?: string;
    label: string;
    icon: ComponentType<{ className?: string }>;
    children?: NavigationItem[];
    /** Roles that see this item. Omitted = every role that may open the page. */
    roles?: string[];
}

export interface NavigationSection {
    title?: string;
    items: NavigationItem[];
}

export interface FlatNavItem {
    href: string;
    label: string;
    icon: ComponentType<{ className?: string }>;
    groupLabel?: string;
}

// ─── DataTable ───────────────────────────────────────────────────────────────

export interface DataTableProps<TData = unknown> {
    data: TData[];
    columns: ColumnDef<TData>[];
    place?: string;
    column?: string;
    initialColumnVisibility?: Record<string, boolean>;
    /** The page has its own search box. */
    hideSearch?: boolean;
    serverSidePagination?: {
        totalCount: number;
        pageIndex: number;
        pageSize: number;
        onPageChange: (pageIndex: number) => void;
        onPageSizeChange: (pageSize: number) => void;
        search?: string;
        onSearchChange?: (value: string) => void;
    };
}

// ─── Layout ──────────────────────────────────────────────────────────────────

export interface DashboardLayoutClientProps {
    children: React.ReactNode;
}

export interface DashboardHeaderProps {
    onToggleSidebar?: () => void;
    onLogout?: () => void;
}

export interface DashboardSidebarProps {
    isCollapsed: boolean;
    onToggle: () => void;
    mobileMenuOpen: boolean;
}

// ─── Shared components ───────────────────────────────────────────────────────

export interface PageHeaderProps {
    icon: React.ReactNode;
    title: string;
    description: string;
    action?: {
        label: string;
        href: string;
        icon?: React.ReactNode;
    };
    badge?: {
        label: string;
        variant?: 'default' | 'secondary' | 'outline';
    };
}

export interface EmptyStateProps {
    icon: React.ReactNode;
    title: string;
    description: string;
    action?: {
        label: string;
        href: string;
        icon?: React.ReactNode;
    };
}

export interface LoadingStateProps {
    type: 'table' | 'cards' | 'form' | 'gallery';
    rows?: number;
    columns?: number;
}

export interface SharedErrorStateProps {
    title?: string;
    description?: string;
    onRetry?: () => void;
}

export interface ActionItem {
    label: string;
    icon: React.ReactNode;
    onClick?: () => void;
    variant?: 'default' | 'destructive';
    href?: string;
}

export interface ActionDropdownProps {
    /** Names the menu for screen readers. */
    label?: string;
    actions: ActionItem[];
}

export interface RoleGuardProps {
    children: React.ReactNode;
    allowedRoles: string[];
    fallback?: React.ReactNode;
    redirectTo?: string;
}
