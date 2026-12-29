import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { apiErrorStatus } from '@/lib/api/apiClient';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';

/** Shown while a record loads, when it does not exist, and when it could not be loaded. */
export function RecordStatus({ error, name, back, backLabel }: { error: unknown; name: string; back: string; backLabel: string }) {
    if (!error) return <PageBody><LoadingState>Loading…</LoadingState></PageBody>;
    const missing = apiErrorStatus(error) === 404;
    return (
        <PageBody>
            {missing && <meta name="robots" content="noindex" />}
            <EmptyState
                icon={SearchX}
                title={missing ? `${name} not found` : 'This page could not be loaded'}
                text={missing ? 'It may have been removed, or the link might be wrong.' : 'Please try again in a moment.'}
            >
                <Button asChild><Link href={back}>{backLabel}</Link></Button>
            </EmptyState>
        </PageBody>
    );
}
