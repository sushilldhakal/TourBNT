'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        // Log the error to an error reporting service
        console.error('Tour detail page error:', error);
    }, [error]);

    return (
        <PageBody>
            <EmptyState
                icon={AlertTriangle}
                title="This tour couldn't load"
                text={<>Try again. If it keeps happening, contact us and tell us which tour it was.{error.digest && <span className="mt-2 block text-sm">Error code {error.digest}</span>}</>}
            >
                <Button onClick={reset}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again</Button>
                <Button asChild variant="outline"><Link href="/tours">Browse all tours</Link></Button>
            </EmptyState>
        </PageBody>
    );
}
