'use client';

import { useEffect } from 'react';
import { HydrationBoundary, useQueryClient, type DehydratedState } from '@tanstack/react-query';

/** Shows a page with the data it was built with, then loads anything older than five minutes again. */
export function LivePage({ state, children }: { state?: DehydratedState; children: React.ReactNode }) {
    return (
        <HydrationBoundary state={state}>
            {children}
            <RefreshOldData />
        </HydrationBoundary>
    );
}

function RefreshOldData() {
    const client = useQueryClient();
    useEffect(() => {
        void client.refetchQueries({ type: 'active', stale: true });
    }, [client]);
    return null;
}
