import { getAgencies } from '@/lib/api/tours';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { AgenciesClient } from './AgenciesClient';

// Key and arguments must match AgenciesClient's query.
export default async function AgenciesPage() {
    const state = await pageData((client) => client.fetchQuery({
        queryKey: ['agencies', { q: '', page: 1 }],
        queryFn: () => getAgencies({ search: undefined, page: 1, limit: 24 }),
    }));
    return <LivePage state={state}><AgenciesClient /></LivePage>;
}
