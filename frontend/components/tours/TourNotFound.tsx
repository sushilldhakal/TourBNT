import Link from 'next/link';
import { Compass, Search } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';

export function TourNotFound() {
    return (
        <PageBody>
            <EmptyState icon={Compass} title="We can't find this tour" text="It may have been removed, or the address may be wrong.">
                <Button asChild><Link href="/tours"><Search className="mr-2 h-4 w-4" aria-hidden="true" />Browse all tours</Link></Button>
                <Button asChild variant="outline"><Link href="/">Back to home</Link></Button>
            </EmptyState>
        </PageBody>
    );
}
