import type { ReactNode } from 'react';
import Link from 'next/link';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { cn } from '@/lib/utils';

const POLICIES = [
    { href: '/terms', label: 'Terms of Service' },
    { href: '/privacy', label: 'Privacy Policy' },
    { href: '/cookies', label: 'Cookie Policy' },
    { href: '/refund-policy', label: 'Cancellation & Refund Policy' },
    { href: '/help', label: 'Help Center' },
];

/** Shared shell for the legal / policy pages: banner, links to the other policies, then the text. */
export function LegalPage({ title, updated, intro, children }: { title: string; updated: string; intro?: ReactNode; children: ReactNode }) {
    return (
        <>
            <PageBanner title={title} subtitle={`Last updated: ${updated}`} crumbs={[{ label: title }]} />
            <PageBody>
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
                    <nav aria-label="Related policies" className="lg:sticky lg:top-24 lg:self-start">
                        <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
                            {POLICIES.map(({ href, label }) => {
                                const current = label === title;
                                return (
                                    <li key={href}>
                                        <Link
                                            href={href}
                                            aria-current={current ? 'page' : undefined}
                                            className={cn(
                                                'block rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                                                current ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground hover:text-primary lg:bg-transparent lg:hover:bg-secondary',
                                            )}
                                        >
                                            {label}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </nav>
                    <article className="max-w-3xl">
                        {intro && <div className="mb-10 text-lg leading-relaxed text-muted-foreground">{intro}</div>}
                        <div className="space-y-10">{children}</div>
                    </article>
                </div>
            </PageBody>
        </>
    );
}

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
    return (
        <section id={id} className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-bold md:text-2xl">{title}</h2>
            <div className="space-y-3 text-muted-foreground leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_a]:text-primary [&_a:hover]:underline [&_strong]:text-foreground">
                {children}
            </div>
        </section>
    );
}
