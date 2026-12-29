import Link from 'next/link';
import { apiErrorStatus } from '@/lib/api/apiClient';

/** Shown while a record loads, when it does not exist, and when it could not be loaded. */
export function RecordStatus({ error, name, back, backLabel }: { error: unknown; name: string; back: string; backLabel: string }) {
    if (!error) {
        return (
            <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
            </div>
        );
    }
    const missing = apiErrorStatus(error) === 404;
    return (
        <div className="w-full mx-auto px-4 py-16">
            {missing && <meta name="robots" content="noindex" />}
            <div className="max-w-4xl mx-auto text-center">
                <p className="text-muted-foreground mb-4">{missing ? `${name} not found` : 'This page could not be loaded. Please try again in a moment.'}</p>
                <Link href={back} className="text-primary hover:text-primary/80">← {backLabel}</Link>
            </div>
        </div>
    );
}
