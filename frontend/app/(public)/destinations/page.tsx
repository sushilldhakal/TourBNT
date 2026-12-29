import { getAllDestinations } from '@/lib/api/destinations';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { DestinationsView } from './DestinationsView';

export default async function DestinationsPage() {
    const state = await pageData((client) => client.fetchQuery({ queryKey: ['public-destinations'], queryFn: getAllDestinations }));
    return <LivePage state={state}><DestinationsView /></LivePage>;
}
