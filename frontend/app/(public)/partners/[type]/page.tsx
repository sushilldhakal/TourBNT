import { PARTNER_TYPES, searchBusinessPartners, type BusinessPartnerType } from '@/lib/api/businessPartners';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { PartnerDirectoryClient } from './PartnerDirectoryClient';

export function generateStaticParams() {
    return PARTNER_TYPES.map((type) => ({ type }));
}

// Key and arguments must match PartnerDirectoryClient's query.
export default async function PartnerDirectoryPage({ params }: { params: Promise<{ type: string }> }) {
    const { type } = await params;
    const state = await pageData((client) => client.fetchQuery({
        queryKey: ['partners-directory', type, '', 1],
        queryFn: () => searchBusinessPartners({ type: type as BusinessPartnerType, q: undefined, page: 1, limit: 24 }),
    }));
    return <LivePage state={state}><PartnerDirectoryClient /></LivePage>;
}
