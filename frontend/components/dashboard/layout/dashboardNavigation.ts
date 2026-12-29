import {
    Home, FileText, Users, Image, Settings, Mail, Map as MapIcon, List, MapPin, FolderTree, Lightbulb, HelpCircle,
    CalendarCheck, CalendarRange, Star, Wrench, MessageSquare, MessagesSquare, Plus, ClipboardCheck, UserCog, Building2,
    Megaphone, Compass, Utensils, Truck, Gauge, Tag, Banknote, Wallet,
} from 'lucide-react';
import type { BusinessPartnerType } from '@/lib/api/businessPartners';
import type { FlatNavItem, NavigationItem, NavigationSection } from '@/types/dashboard';
import { canAccessDashboardPath } from '@/lib/config/dashboardAccess';

/**
 * The dashboard menu: the sidebar and the ⌘K search both read it.
 * `roles` narrows an item further than the page rules in dashboardAccess.ts, which are always applied.
 */
const SECTIONS: NavigationSection[] = [
    {
        items: [
            { href: '/dashboard', label: 'Dashboard', icon: Home },
            { href: '/dashboard/tours/bookings', label: 'Bookings', icon: CalendarCheck },
            { href: '/dashboard/message', label: 'Messages', icon: MessageSquare },
        ],
    },
    {
        title: 'Trips',
        items: [
            {
                label: 'Tours',
                icon: MapIcon,
                children: [
                    { href: '/dashboard/tours', label: 'All tours', icon: List },
                    { href: '/dashboard/tours/add', label: 'Add tour', icon: Plus },
                    { href: '/dashboard/tours/destination', label: 'Destinations', icon: MapPin },
                    { href: '/dashboard/tours/categories', label: 'Categories', icon: FolderTree },
                    { href: '/dashboard/tours/facts', label: 'Facts', icon: Lightbulb },
                    { href: '/dashboard/tours/faq', label: 'FAQ', icon: HelpCircle },
                    { href: '/dashboard/tours/settings', label: 'Presets', icon: Wrench },
                ],
            },
            { href: '/dashboard/operations', label: 'Operations', icon: Gauge, roles: ['admin', 'seller'] },
            { href: '/dashboard/operations/timeline', label: 'Tour timeline', icon: CalendarRange, roles: ['admin', 'seller'] },
            // Each partner type sees only the trips that ask for its own services.
            { href: '/dashboard/operations/timeline', label: 'Daily operations', icon: CalendarRange, roles: ['hotel', 'guesthouse', 'restaurant', 'guide', 'transport'] },
            { href: '/dashboard/tours/reviews', label: 'Reviews', icon: Star },
            { href: '/dashboard/tours/promo-codes', label: 'Promo codes', icon: Tag },
        ],
    },
    {
        title: 'Content',
        items: [
            {
                label: 'Posts',
                icon: FileText,
                children: [
                    { href: '/dashboard/posts', label: 'All posts', icon: List },
                    { href: '/dashboard/posts/add', label: 'Add post', icon: Plus },
                    { href: '/dashboard/posts/comments', label: 'Comments', icon: MessagesSquare },
                ],
            },
            { href: '/dashboard/gallery', label: 'Gallery', icon: Image },
        ],
    },
    {
        title: 'Money',
        items: [
            { href: '/dashboard/earnings', label: 'Earnings', icon: Wallet },
            { href: '/dashboard/payouts', label: 'Payouts', icon: Banknote },
        ],
    },
    {
        title: 'Platform',
        items: [
            { href: '/dashboard/users', label: 'Users', icon: Users },
            { href: '/dashboard/users/seller-applications', label: 'Applications', icon: ClipboardCheck },
            { href: '/dashboard/ads', label: 'Ad campaigns', icon: Megaphone },
            { href: '/dashboard/subscribers', label: 'Subscribers', icon: Mail },
        ],
    },
    {
        title: 'Account',
        items: [
            { href: '/dashboard/profile', label: 'My profile', icon: UserCog },
            { href: '/dashboard/settings', label: 'Settings', icon: Settings },
        ],
    },
];

/** The workspace page of each business type. */
const WORKSPACES: Record<BusinessPartnerType, NavigationItem & { href: string }> = {
    hotel: { href: '/dashboard/hotels', label: 'Hotels', icon: Building2 },
    guesthouse: { href: '/dashboard/hotels', label: 'Hotels', icon: Building2 },
    restaurant: { href: '/dashboard/restaurants', label: 'Restaurant', icon: Utensils },
    guide: { href: '/dashboard/guides', label: 'Guide', icon: Compass },
    transport: { href: '/dashboard/logistics', label: 'Logistics', icon: Truck },
    advertiser: { href: '/dashboard/advertising', label: 'Advertising', icon: Megaphone },
};

/** Workspaces for the listings this user owns. Ownership, not role: a seller can also run a hotel. */
export function getWorkspaces(businesses: Array<{ type: BusinessPartnerType }> | undefined) {
    if (!Array.isArray(businesses)) return [];
    return [...new Map(businesses.flatMap((b) => (WORKSPACES[b.type] ? [[WORKSPACES[b.type].href, WORKSPACES[b.type]] as const] : []))).values()];
}

/** The menu for one user: only pages their role may open, plus their own business workspaces. */
export function getNavigation(role: string | null | undefined, businesses?: Array<{ type: BusinessPartnerType }>): NavigationSection[] {
    const visible = (item: NavigationItem) =>
        (!item.roles || (!!role && item.roles.includes(role))) && (!item.href || canAccessDashboardPath(item.href, role));

    const sections = SECTIONS.map((section) => ({
        ...section,
        items: section.items
            .map((item) => (item.children ? { ...item, children: item.children.filter(visible) } : item))
            .filter((item) => (item.children ? item.children.length > 0 : visible(item))),
    }));
    sections.splice(1, 0, { title: 'My business', items: getWorkspaces(businesses).filter(visible) });
    return sections.filter((section) => section.items.length > 0);
}

/** Every page in the menu as one list, for the ⌘K search. */
export function flattenNavigation(sections: NavigationSection[]): FlatNavItem[] {
    return sections.flatMap((section) =>
        section.items.flatMap((item) =>
            (item.children ?? [item]).map((page) => ({
                href: page.href!,
                label: page.label,
                icon: page.icon,
                groupLabel: item.children ? item.label : section.title,
            }))
        )
    );
}

/** The menu link to highlight: the longest one that contains the current page, so only one is ever lit. */
export function activeHref(sections: NavigationSection[], pathname: string): string | undefined {
    return flattenNavigation(sections)
        .map((item) => item.href)
        .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
        .sort((a, b) => b.length - a.length)[0];
}

const PAGES = flattenNavigation([...SECTIONS, { items: Object.values(WORKSPACES) }]);

/** The menu entry a page belongs to: the longest link that contains its path. */
const pageOf = (pathname: string) =>
    PAGES.filter((page) => pathname === page.href || pathname.startsWith(`${page.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];

export const pageIcon = (pathname: string) => pageOf(pathname)?.icon ?? Home;

/** What the menu calls exactly this page, so breadcrumbs use the same words. */
export const pageLabel = (pathname: string) => PAGES.find((page) => page.href === pathname)?.label;
