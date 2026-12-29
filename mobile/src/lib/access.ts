import { UserRole } from '@tourbnt/shared';
import {
  Banknote, Building2, CalendarCheck, CalendarRange, ClipboardCheck, Compass, FileText, FolderTree, Gauge, Image, Lightbulb,
  CircleQuestionMark, type LucideIcon, Mail, Map, MapPin, Megaphone, MessageSquare, MessagesSquare, Settings, Star, Tag, Truck, UserCog, Users,
  Utensils, Wallet, Wrench,
} from 'lucide-react-native';

/** Pages of the dashboard. The paths are the website's, with /work for /dashboard, so links in messages work in both. */
export type BusinessType = 'hotel' | 'guesthouse' | 'restaurant' | 'guide' | 'transport' | 'advertiser';
export interface WorkItem {
  path: string;
  title: string;
  icon: LucideIcon;
  roles?: string[];
}
export interface WorkSection {
  title: string;
  items: WorkItem[];
}

const A = UserRole.ADMIN;
const S = UserRole.SELLER;
const PARTNERS: string[] = [UserRole.HOTEL, UserRole.GUESTHOUSE, UserRole.RESTAURANT, UserRole.GUIDE, UserRole.TRANSPORT];

/** Same rules as frontend/lib/config/dashboardAccess.ts: the longest matching path wins. The API checks every request too. */
const RULES: [prefix: string, roles: string[]][] = [
  ['/work/tours', [A, S]],
  ['/work/posts', [A, S]],
  ['/work/gallery', [A, S]],
  ['/work/settings', [A, S]],
  ['/work/users', [A]],
  ['/work/subscribers', [A]],
  ['/work/payouts', [A]],
  ['/work/earnings', [A, S]],
  ['/work/operations', [A, S]],
  ['/work/operations/timeline', [A, S, ...PARTNERS]],
  ['/work/ads', [A]],
  ['/work/hotels', [A, S, UserRole.HOTEL, UserRole.GUESTHOUSE]],
  ['/work/restaurants', [A, S, UserRole.RESTAURANT]],
  ['/work/guides', [A, S, UserRole.GUIDE]],
  ['/work/logistics', [A, S, UserRole.TRANSPORT]],
  ['/work/advertising', [A, S, UserRole.ADVERTISER]],
];

const inside = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export const isStaff = (role: string | null | undefined): boolean => !!role && [A, S, ...PARTNERS, UserRole.ADVERTISER].includes(role);

export function canOpen(path: string, role: string | null | undefined): boolean {
  if (!isStaff(role)) return false;
  const rule = RULES.filter(([prefix]) => inside(path, prefix)).sort((a, b) => b[0].length - a[0].length)[0];
  return !rule || rule[1].includes(role!);
}

const SECTIONS: WorkSection[] = [
  {
    title: 'Every day',
    items: [
      { path: '/work/tours/bookings', title: 'Bookings', icon: CalendarCheck },
      { path: '/work/message', title: 'Messages', icon: MessageSquare },
      { path: '/work/operations', title: 'Operations', icon: Gauge },
      { path: '/work/operations/timeline', title: 'Tour timeline', icon: CalendarRange, roles: [A, S] },
      { path: '/work/operations/timeline', title: 'Daily operations', icon: CalendarRange, roles: PARTNERS },
    ],
  },
  {
    title: 'Tours',
    items: [
      { path: '/work/tours', title: 'All tours', icon: Map },
      { path: '/work/tours/reviews', title: 'Reviews', icon: Star },
      { path: '/work/tours/promo-codes', title: 'Promo codes', icon: Tag },
      { path: '/work/tours/destination', title: 'Destinations', icon: MapPin },
      { path: '/work/tours/categories', title: 'Categories', icon: FolderTree },
      { path: '/work/tours/facts', title: 'Facts', icon: Lightbulb },
      { path: '/work/tours/faq', title: 'Questions', icon: CircleQuestionMark },
      { path: '/work/tours/settings', title: 'Presets', icon: Wrench },
    ],
  },
  {
    title: 'Content',
    items: [
      { path: '/work/posts', title: 'Stories', icon: FileText },
      { path: '/work/posts/comments', title: 'Comments', icon: MessagesSquare },
      { path: '/work/gallery', title: 'Gallery', icon: Image },
    ],
  },
  {
    title: 'Money',
    items: [
      { path: '/work/earnings', title: 'Earnings', icon: Wallet },
      { path: '/work/payouts', title: 'Payouts', icon: Banknote },
    ],
  },
  {
    title: 'Platform',
    items: [
      { path: '/work/users', title: 'Users', icon: Users },
      { path: '/work/users/seller-applications', title: 'Applications', icon: ClipboardCheck },
      { path: '/work/ads', title: 'Ad campaigns', icon: Megaphone },
      { path: '/work/subscribers', title: 'Subscribers', icon: Mail },
    ],
  },
  {
    title: 'Account',
    items: [
      { path: '/work/profile', title: 'My profile', icon: UserCog },
      { path: '/work/settings', title: 'Settings', icon: Settings },
    ],
  },
];

const WORKSPACES: Record<BusinessType, WorkItem> = {
  hotel: { path: '/work/hotels', title: 'Hotel', icon: Building2 },
  guesthouse: { path: '/work/hotels', title: 'Hotel', icon: Building2 },
  restaurant: { path: '/work/restaurants', title: 'Restaurant', icon: Utensils },
  guide: { path: '/work/guides', title: 'Guide', icon: Compass },
  transport: { path: '/work/logistics', title: 'Transport', icon: Truck },
  advertiser: { path: '/work/advertising', title: 'Advertising', icon: Megaphone },
};

/** The menu for one person. A seller can own a hotel too, so business pages follow the listings, not the role. */
export function workMenu(role: string | null | undefined, businesses: { type: BusinessType }[] = []): WorkSection[] {
  const visible = (item: WorkItem) => (!item.roles || item.roles.includes(role ?? '')) && canOpen(item.path, role);
  const own = businesses.map((b) => WORKSPACES[b.type]).filter(Boolean);
  const mine: WorkSection = { title: 'My business', items: own.filter((item, i) => own.findIndex((o) => o.path === item.path) === i) };
  return [mine, ...SECTIONS]
    .map((section) => ({ ...section, items: section.items.filter(visible) }))
    .filter((section) => section.items.length > 0);
}


const BUSINESS_PAGE: Record<string, string> = {
  [UserRole.HOTEL]: '/work/hotels', [UserRole.GUESTHOUSE]: '/work/hotels', [UserRole.RESTAURANT]: '/work/restaurants',
  [UserRole.GUIDE]: '/work/guides', [UserRole.TRANSPORT]: '/work/logistics', [UserRole.ADVERTISER]: '/work/advertising',
};

/** The page a notification is about, or null when there is none for this account. */
export function notificationPage(type: string | undefined, role: string | null | undefined): string | null {
  if (!type || !role || !isStaff(role)) return null;
  if (type.startsWith('destination_')) return canOpen('/work/tours/destination', role) ? '/work/tours/destination' : null;
  if (type.startsWith('ad_')) return '/work/advertising';
  const toAuthor = ['itinerary_request_confirmed', 'itinerary_request_declined', 'itinerary_request_expired', 'itinerary_request_countered'].includes(type);
  if (toAuthor && canOpen('/work/operations', role)) return '/work/operations';
  // An operator with a business of their own finds it on the dashboard.
  if (type.startsWith('itinerary_request_') || type.startsWith('business_')) return BUSINESS_PAGE[role] ?? '/dashboard';
  return null;
}
