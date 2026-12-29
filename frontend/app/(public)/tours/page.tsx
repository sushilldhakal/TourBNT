import {
    toursInfiniteOptions,
    approvedCategoriesOptions,
    approvedDestinationsOptions,
} from '@/lib/queries/publicQueryOptions';
import { LivePage } from '@/components/LivePage';
import { pageData } from '@/lib/staticPages';
import { ToursClient } from './ToursClient';

// The first page of tours and the filter lists are built into the HTML. Filters and infinite scroll
// stay client-side, using the same query definitions.
export default async function ToursPage() {
    const state = await pageData((client) => Promise.all([
        client.fetchInfiniteQuery(toursInfiniteOptions(12)),
        client.fetchQuery(approvedCategoriesOptions()),
        client.fetchQuery(approvedDestinationsOptions()),
    ]));
    return <LivePage state={state}><ToursClient /></LivePage>;
}
