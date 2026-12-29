import { getDestinationById } from '@/lib/api/destinations';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, idsOf, pageData } from '@/lib/staticPages';
import { DestinationView } from './DestinationView';

export async function generateStaticParams() {
    return (await idsOf('/global/destinations/approved')).map((destinationId) => ({ destinationId }));
}

export default async function Page({ params }: { params: Promise<{ destinationId: string }> }) {
    const { destinationId } = await params;
    const state = destinationId === SHELL_ID ? undefined : await pageData((client) =>
        client.fetchQuery({ queryKey: ['public-destination', destinationId], queryFn: () => getDestinationById(destinationId) }));
    return <LivePage state={state}><DestinationView destinationId={destinationId} /></LivePage>;
}
