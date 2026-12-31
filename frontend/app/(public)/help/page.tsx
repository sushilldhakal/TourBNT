import type { Metadata } from 'next';
import Link from 'next/link';
import { HelpFaq } from '@/components/help/HelpFaq';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';
import { FAQ_GROUPS } from '@/lib/help/faqs';

export const metadata: Metadata = {
    title: 'Help Center | TourBnT',
    description: 'Answers about booking tours, payments, cancellations and refunds, travel preparation and your TourBnT account.',
    alternates: { canonical: '/help' },
};

export default function HelpPage() {
    // FAQPage structured data lets search engines show these answers directly in results.
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FAQ_GROUPS.flatMap((g) => g.items).map((i) => ({
            '@type': 'Question',
            name: i.q,
            acceptedAnswer: { '@type': 'Answer', text: i.a },
        })),
    };

    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
            <PageBanner title="Help Center" subtitle="Quick answers to the things travellers and tour operators ask us most." crumbs={[{ label: 'Help Center' }]} />
            <PageBody>
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
                    <nav aria-label="Help topics" className="lg:sticky lg:top-24 lg:self-start">
                        <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
                            {FAQ_GROUPS.map((g) => (
                                <li key={g.id}>
                                    <a href={`#${g.id}`} className="block rounded-lg bg-secondary px-3.5 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:text-primary lg:bg-transparent lg:hover:bg-secondary">{g.title}</a>
                                </li>
                            ))}
                        </ul>
                    </nav>
                    <div className="max-w-3xl">
                        <HelpFaq />

                        <div className="mt-12 rounded-xl border bg-secondary/60 p-6 text-center sm:p-8">
                            <h2 className="mb-2 text-xl font-bold">Still need help?</h2>
                            <p className="mb-5 text-muted-foreground">Send us a message and we will get back to you. Include your booking reference if you have one.</p>
                            <Button asChild size="lg"><Link href="/contact">Contact us</Link></Button>
                        </div>
                        <p className="mt-8 text-sm text-muted-foreground">
                            See also: <Link className="text-primary hover:underline" href="/terms">Terms</Link> · <Link className="text-primary hover:underline" href="/privacy">Privacy</Link> · <Link className="text-primary hover:underline" href="/cookies">Cookies</Link> · <Link className="text-primary hover:underline" href="/refund-policy">Cancellation &amp; Refund Policy</Link>
                        </p>
                    </div>
                </div>
            </PageBody>
        </>
    );
}
