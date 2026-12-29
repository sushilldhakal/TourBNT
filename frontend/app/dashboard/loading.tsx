import { Skeleton } from '@/components/ui/skeleton';

/** The shape of a dashboard page: title, numbers, list. */
export default function DashboardLoading() {
    return (
        <div role="status" aria-label="Loading" className="space-y-6">
            <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-xl" />
                <div className="space-y-2">
                    <Skeleton className="h-6 w-40" />
                    <Skeleton className="h-4 w-56" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
            </div>
            <Skeleton className="h-72 rounded-xl" />
        </div>
    );
}
