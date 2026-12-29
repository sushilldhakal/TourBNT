import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { HomePageContent } from '@/components/home/HomePageContent';
import { queryKeys } from '@/lib/queries/queryKeys';
import type { HomeFeed } from '@/lib/api/home';
import { SERVER_BACKEND_URL } from '@/lib/config/backendUrl';
import { jsonLdString, organizationJsonLd, websiteJsonLd } from '@/lib/seo';
import { mockCompanyInfo as company } from '@/lib/api/companyApi';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: { absolute: 'TourBNT | Book tours and treks in Nepal and beyond' },
    description: 'Compare and book guided tours, treks, safaris and cultural trips from trusted local operators. Real itineraries, clear prices, verified traveller reviews.',
    alternates: { canonical: '/' },
};

async function loadHomeFeed(): Promise<HomeFeed> {
    const response = await fetch(`${SERVER_BACKEND_URL}/api/v1/home`);
    if (!response.ok) throw new Error(`/home answered ${response.status}`);
    return (await response.json()).data;
}

export default async function HomePage() {
    const state = await pageData((client) => client.fetchQuery({ queryKey: queryKeys.home.feed(), queryFn: loadHomeFeed }));

    return (
        <LivePage state={state}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: jsonLdString([
                        organizationJsonLd({ name: company.companyName, description: company.description, email: company.contactEmail }),
                        websiteJsonLd(company.companyName),
                    ]),
                }}
            />
            <HomePageContent />
        </LivePage>
    );
}
