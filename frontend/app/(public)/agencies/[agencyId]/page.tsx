import { getAgencyById } from '@/lib/api/tours';
import { LivePage } from '@/components/LivePage';
import { SHELL_ID, idsOf, pageData } from '@/lib/staticPages';
import { AgencyView } from './AgencyView';

export async function generateStaticParams() {
    return (await idsOf('/agencies', 60)).map((agencyId) => ({ agencyId }));
}

export default async function Page({ params }: { params: Promise<{ agencyId: string }> }) {
    const { agencyId } = await params;
    const state = agencyId === SHELL_ID ? undefined : await pageData((client) =>
        client.fetchQuery({ queryKey: ['public-agency', agencyId], queryFn: () => getAgencyById(agencyId) }));
    return <LivePage state={state}><AgencyView agencyId={agencyId} /></LivePage>;
}
