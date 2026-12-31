'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useLayout } from '@/providers/LayoutProvider';
import { cn } from '@/lib/utils';
import { Footer } from './Footer';
import { hasTabBar, MobileTabBar } from '@/components/mobile/MobileTabBar';

const Navigation = dynamic(() => import('./Navigation').then((m) => m.Navigation), {
    ssr: false,
    loading: NavigationSpace,
});

/** Keeps the header's place until it loads. The phone home page has a shorter one. */
function NavigationSpace() {
    const home = usePathname() === '/';
    return <div className={cn('relative w-full bg-background', home ? 'min-h-[60px] md:min-h-[120px]' : 'min-h-[120px]')} aria-hidden="true" />;
}

/**
 * Wraps content inside a full-width row. Row is always full width; this container
 * constrains the content: max-w-7xl when boxed (isFullWidth false), w-full when full width.
 * Exported so header, footer, and page sections can use it without duplicating layout logic.
 */
export function ContentContainer({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) {
    const { isFullWidth } = useLayout();

    return (
        <div
            className={cn(
                'transition-all duration-300',
                isFullWidth ? 'w-full' : 'max-w-7xl mx-auto',
                className
            )}
        >
            {children}
        </div>
    );
}

/** First path segment of the pages that open with a full-width PageBanner (or lay out their own rows). */
const OWN_WIDTH_ROUTES = [
    'tours', 'enquiry', 'partners', 'destinations', 'categories', 'blog', 'about', 'contact', 'help', 'agencies',
    'terms', 'privacy', 'cookies', 'refund-policy', 'apply-partner', 'apply-seller',
    'cart', 'checkout', 'confirmation', 'booking', 'account', 'profile',
];

/**
 * Public layout: every row (header, hero, content, footer) is always full width.
 * Content *inside* each row uses ContentContainer above (max-w-7xl when boxed, w-full when full width).
 */
export function PublicLayoutClient({ children }: { children: React.ReactNode }) {
    const pathname = usePathname() ?? '/';
    // These routes lay out their own full-bleed rows with ContentContainer; every other
    // page is placed on the same grid line as the header/footer here.
    const managesOwnWidth = pathname === '/' || OWN_WIDTH_ROUTES.includes(pathname.split('/')[1]);

    return (
        <div className={cn('public-site w-full', hasTabBar(pathname) && 'max-md:pb-[calc(4rem+env(safe-area-inset-bottom))]')}>
            <Navigation />
            <main>
                {managesOwnWidth ? (
                    children
                ) : (
                    <ContentContainer className="px-4">
                        <div data-public-page>{children}</div>
                    </ContentContainer>
                )}
            </main>
            <Footer />
            <MobileTabBar />
        </div>
    );
}
