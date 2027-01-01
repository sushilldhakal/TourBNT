'use client';

import { useMutation } from '@tanstack/react-query';
import { Eye, Loader2 } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { stopViewing } from '@/lib/api/users';
import useUserStore from '@/lib/store/useUserStore';
import { cn } from '@/lib/utils';

/**
 * Shown while the main admin looks at someone else's account; the server refuses every change until Stop.
 * A row above the page, or in the dashboard header on a wide screen, so it never covers anything.
 */
export function ViewAsBar({ inHeader = false }: { inHeader?: boolean }) {
    const inDashboard = usePathname()?.startsWith('/dashboard') ?? false;
    const user = useUserStore((s) => s.user);
    const stop = useMutation({
        mutationFn: stopViewing,
        // A full load, so nothing of this person stays in memory.
        onSuccess: () => window.location.assign('/dashboard/users'),
        onError: (e: Error) => toast({ title: 'Could not stop viewing', description: e.message, variant: 'destructive' }),
    });
    if (!user.viewed) return null;
    return (
        <div
            role="status"
            title={`Viewing as ${user.name || user.email}. You can look, but not change anything.`}
            className={cn(
                'flex min-w-0 items-center gap-2 bg-foreground text-background',
                inHeader ? 'ml-auto h-9 shrink-0 rounded-lg pl-2.5 pr-1 text-sm max-md:hidden' : 'w-full justify-center px-4 py-1.5 text-sm',
                !inHeader && inDashboard && 'md:hidden',
            )}
        >
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p className={cn('truncate font-semibold', inHeader && 'max-w-48')}>
                <span className={inHeader ? 'max-xl:sr-only' : undefined}>Viewing as </span>
                {user.name || user.email}
                {!inHeader && <span className="font-normal capitalize"> ({user.roles})</span>}
            </p>
            {!inHeader && <p className="hidden shrink-0 text-xs md:block">You can look, but not change anything.</p>}
            <Button size="sm" variant="secondary" className="h-8 shrink-0 px-3 text-xs" onClick={() => stop.mutate()} disabled={stop.isPending || stop.isSuccess}>
                {stop.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Stop
            </Button>
        </div>
    );
}
