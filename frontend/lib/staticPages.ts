/**
 * The website is built as static files (`output: 'export'`) and served by Cloudflare; see cloudflare/worker.js.
 * Pages with an id in the address are built for every record that exists at build time, plus one empty page
 * built with SHELL_ID. The worker serves that one for any other id, with SHELL_ID replaced by the real id.
 */
import { QueryClient, dehydrate, type DehydratedState } from '@tanstack/react-query';
import { SERVER_BACKEND_URL } from '@/lib/config/backendUrl';

export const SHELL_ID = '__id__';

/** A record in a public list; only the fields the build reads. */
export interface ListedRow {
    id?: string;
    slug?: string;
    type?: string;
    updatedAt?: string;
}

interface ListJson {
    items?: ListedRow[];
    data?: ListedRow[] | { items?: ListedRow[]; totalPages?: number };
    pagination?: { totalPages?: number | null };
}

async function getJson(path: string): Promise<ListJson> {
    const res = await fetch(`${SERVER_BACKEND_URL}/api/v1${path}`);
    // Stop the build: publishing without these pages would take them off the live site.
    if (!res.ok) throw new Error(`${path} answered ${res.status}`);
    return res.json();
}

/** Every record of a public list, page by page. */
export async function listAll(path: string, pageSize = 100): Promise<ListedRow[]> {
    const all: ListedRow[] = [];
    for (let page = 1; ; page++) {
        const json = await getJson(`${path}?page=${page}&limit=${pageSize}`);
        const batch = json.items ?? (Array.isArray(json.data) ? json.data : json.data?.items) ?? [];
        all.push(...batch);
        const totalPages = json.pagination?.totalPages ?? (Array.isArray(json.data) ? undefined : json.data?.totalPages);
        if (batch.length < pageSize || (totalPages && page >= totalPages)) return all;
    }
}

/** generateStaticParams for a page that shows public records. */
export async function idsOf(path: string, pageSize?: number): Promise<string[]> {
    const rows = await listAll(path, pageSize);
    return [...rows.flatMap((row) => row.id ?? []), SHELL_ID];
}

/** Fetches a page's data while building. A failure stops the build, so a broken page is never published. */
export async function pageData(load: (client: QueryClient) => Promise<unknown>): Promise<DehydratedState> {
    const client = new QueryClient({ defaultOptions: { queries: { retry: 2 } } });
    await load(client);
    return dehydrate(client);
}
