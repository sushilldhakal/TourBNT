import { PARTNER_TYPES, getBusinessPartnerBySlug, getToursFeaturingBusinessPartner } from '@/lib/api/businessPartners';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, listAll, pageData } from '@/lib/staticPages';
import { BusinessPartnerProfileClient } from './BusinessPartnerProfileClient';

export async function generateStaticParams() {
    const partners = await listAll('/business-partners');
    return [
        ...partners.flatMap(({ type, slug }) => (type && slug ? { type, slug } : [])),
        ...PARTNER_TYPES.map((type) => ({ type, slug: SHELL_ID })),
    ];
}

// Keys and arguments must match BusinessPartnerProfileClient's queries.
export default async function BusinessPartnerProfilePage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const state = slug === SHELL_ID ? undefined : await pageData(async (client) => {
        const business = await client.fetchQuery({ queryKey: ['business-partner', slug], queryFn: () => getBusinessPartnerBySlug(slug) });
        await client.fetchQuery({
            queryKey: ['business-partner-tours', business.id],
            queryFn: () => getToursFeaturingBusinessPartner(business.id),
        });
    });
    return <LivePage state={state}><BusinessPartnerProfileClient /></LivePage>;
}
