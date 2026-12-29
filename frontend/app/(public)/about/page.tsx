import Link from 'next/link';
import { BookOpen, CalendarCheck, DollarSign, Headphones, HeartHandshake, Target, UserCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getAgencies, getTours } from '@/lib/api/tours';
import { getAllDestinations } from '@/lib/api/destinations';
import { listFrom } from '@/lib/api/apiClient';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { SectionHeading } from '@/components/common/SectionHeading';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
    title: 'About Us | TourBNT',
    description: 'Who we are, what we care about, and why travellers book with TourBNT.',
    alternates: { canonical: '/about' },
};

// Serve cached HTML and refresh it in the background at most once a minute (ISR).
export const revalidate = 60;

const REASONS = [
    { icon: UserCheck, title: 'Expert Guides', text: 'Local experts who know every corner of the destinations' },
    { icon: DollarSign, title: 'Best Prices', text: 'Competitive pricing without compromising on quality' },
    { icon: Headphones, title: '24/7 Support', text: 'Round-the-clock assistance for all your travel needs' },
    { icon: CalendarCheck, title: 'Flexible Booking', text: 'Easy cancellation and modification policies' },
];

/** What is on the site right now, so these numbers are always true. One that can't be loaded is left out. */
async function getCounts() {
    const [tours, destinations, agencies] = await Promise.allSettled([
        getTours({ limit: 1 }),
        getAllDestinations(),
        getAgencies({ page: 1, limit: 1 }),
    ]);
    const counts: [number, string, string][] = [
        [tours.status === 'fulfilled' ? tours.value.totalTours : 0, 'Tours Available', '/tours'],
        [destinations.status === 'fulfilled' ? listFrom(destinations.value, 'data', 'items').length : 0, 'Destinations', '/destinations'],
        [agencies.status === 'fulfilled' ? agencies.value.totalItems ?? 0 : 0, 'Local Operators', '/agencies'],
    ];
    return counts.filter(([n]) => n > 0);
}

export default async function AboutPage() {
    const counts = await getCounts();

    return (
        <>
            <PageBanner
                title="About TourBNT"
                subtitle="Your trusted partner in creating unforgettable travel experiences around the world."
                crumbs={[{ label: 'About Us' }]}
            />
            <PageBody className="space-y-12">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <section className="rounded-xl border bg-card p-6 sm:p-8">
                        <SectionHeading icon={BookOpen} className="mb-4">Our Story</SectionHeading>
                        <div className="space-y-4 leading-relaxed text-muted-foreground">
                            <p>
                                Founded in 2020, TourBNT has been dedicated to making travel accessible, enjoyable, and memorable for everyone.
                                We believe that travel is not just about visiting new places, but about creating lasting memories and connections.
                            </p>
                            <p>
                                Our team of experienced travel professionals works tirelessly to curate the best tours and experiences,
                                ensuring that every journey with us is exceptional.
                            </p>
                        </div>
                    </section>
                    <section className="rounded-xl border bg-card p-6 sm:p-8">
                        <SectionHeading icon={Target} className="mb-4">Our Mission</SectionHeading>
                        <p className="leading-relaxed text-muted-foreground">
                            To inspire and enable people to explore the world, discover new cultures, and create meaningful connections
                            through carefully crafted travel experiences that are sustainable, authentic, and transformative.
                        </p>
                    </section>
                </div>

                {counts.length > 0 && (
                    <ul className="grid grid-cols-1 divide-y rounded-xl bg-primary text-primary-foreground sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none sm:divide-x sm:divide-y-0 divide-white/25">
                        {counts.map(([count, label, href]) => (
                            <li key={label}>
                                <Link href={href} className="block p-6 text-center underline-offset-4 hover:underline sm:p-8">
                                    <strong className="block text-4xl font-bold">{count}</strong>{label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}

                <section>
                    <SectionHeading icon={HeartHandshake} className="mb-6">Why Choose Us?</SectionHeading>
                    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                        {REASONS.map(({ icon: Icon, title, text }) => (
                            <li key={title} className="rounded-xl border bg-secondary/60 p-6">
                                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><Icon className="h-6 w-6" aria-hidden="true" /></span>
                                <h3 className="mb-1 text-lg font-semibold">{title}</h3>
                                <p className="text-muted-foreground">{text}</p>
                            </li>
                        ))}
                    </ul>
                </section>

                <div className="flex flex-wrap justify-center gap-3">
                    <Button asChild size="lg"><Link href="/tours">Browse Tours</Link></Button>
                    <Button asChild size="lg" variant="outline"><Link href="/contact">Contact Us</Link></Button>
                </div>
            </PageBody>
        </>
    );
}
