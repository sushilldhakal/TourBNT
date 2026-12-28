import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ContentContainer } from '@/components/layout/PublicLayoutClient';
import { cn } from '@/lib/utils';

/** The map photo the tours page has always used, sized for a full-width banner. */
export const DEFAULT_BANNER = 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=2000&h=700&fit=crop';

export interface Crumb {
    label: string;
    href?: string;
}

interface PageBannerProps {
    title: ReactNode;
    subtitle?: ReactNode;
    /** Full-width photo behind the title. */
    image?: string | null;
    /** Steps after "Home"; the last one is the current page. */
    crumbs: Crumb[];
    /** Extra content under the title (rating, facts, buttons). */
    children?: ReactNode;
    /** `center` for list and information pages, `start` for a single tour or place. */
    align?: 'center' | 'start';
    size?: 'default' | 'tall';
}

/** Photo banner with the page title, and the breadcrumb strip under it. Every public page opens with this. */
export function PageBanner({ title, subtitle, image = DEFAULT_BANNER, crumbs, children, align = 'center', size = 'default' }: PageBannerProps) {
    const centered = align === 'center';
    return (
        <>
            <div className={cn('relative isolate flex w-full overflow-hidden bg-slate-800', size === 'tall' ? 'min-h-[260px] md:min-h-[340px]' : 'min-h-[180px] md:min-h-[230px]')}>
                {image && <Image src={image} alt="" fill priority sizes="100vw" className="-z-10 object-cover" />}
                <div
                    aria-hidden="true"
                    className={cn('absolute inset-0 -z-10', centered ? 'bg-black/55' : 'bg-gradient-to-t from-black/85 via-black/45 to-black/25')}
                />
                <ContentContainer className={cn('flex w-full flex-col px-4 py-8 text-white', centered ? 'items-center justify-center text-center' : 'justify-end')}>
                    <h1 className="max-w-3xl text-balance break-words text-3xl font-bold leading-tight md:text-4xl lg:text-5xl">{title}</h1>
                    {subtitle && <div className="mt-2 max-w-2xl text-base text-white/90 md:text-lg">{subtitle}</div>}
                    {children}
                </ContentContainer>
            </div>
            <div className="border-b border-border bg-background">
                <ContentContainer className="px-4 py-3">
                    <nav aria-label="Breadcrumb">
                        <ol className="flex min-w-0 items-center gap-2 text-sm">
                            {[{ label: 'Home', href: '/' }, ...crumbs].map((crumb, i, all) => {
                                const current = i === all.length - 1;
                                return (
                                    <li key={`${crumb.label}-${i}`} aria-current={current ? 'page' : undefined} className={cn('flex items-center gap-2', current ? 'min-w-0' : 'shrink-0')}>
                                        {i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                                        {current || !crumb.href ? (
                                            <span className="truncate font-medium text-foreground">{crumb.label}</span>
                                        ) : (
                                            <Link href={crumb.href} className="text-muted-foreground transition-colors hover:text-foreground">{crumb.label}</Link>
                                        )}
                                    </li>
                                );
                            })}
                        </ol>
                    </nav>
                </ContentContainer>
            </div>
        </>
    );
}

/** The content under a PageBanner, on the same grid line as the header and footer. */
export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
    return <ContentContainer className={cn('px-4 py-10 md:py-14', className)}>{children}</ContentContainer>;
}
