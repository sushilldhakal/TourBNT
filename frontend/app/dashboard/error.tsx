'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('Dashboard error:', error);
    }, [error]);

    return (
        <div role="alert" className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-bold">This page couldn&apos;t open</h1>
            <p className="mt-1 max-w-md text-muted-foreground">Try again. If it keeps happening, go back to the dashboard and tell TourBNT support which page it was.</p>
            {error.digest && <p className="mt-2 text-xs text-muted-foreground">Error code {error.digest}</p>}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />Try again</Button>
                <Button variant="outline" asChild><Link href="/dashboard">Go to dashboard</Link></Button>
            </div>
        </div>
    );
}
