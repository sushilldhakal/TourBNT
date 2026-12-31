'use client';

import { useMutation } from '@tanstack/react-query';
import { Eye, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { stopViewing } from '@/lib/api/users';
import useUserStore from '@/lib/store/useUserStore';

/** On every page while the main admin looks at someone else's account. The server refuses every change until then. */
export function ViewAsBar() {
    const user = useUserStore((s) => s.user);
    const stop = useMutation({
        mutationFn: stopViewing,
        // A full load, so nothing of this person stays in memory.
        onSuccess: () => window.location.assign('/dashboard/users'),
        onError: (e: Error) => toast({ title: 'Could not stop viewing', description: e.message, variant: 'destructive' }),
    });
    if (!user.viewed) return null;
    return (
        // Above the phone's tab bar.
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex justify-center px-3 md:bottom-4">
            <div role="status" className="pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border bg-foreground py-2 pl-4 pr-2 text-background shadow-lg">
                <Eye className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 text-sm">
                    <p className="truncate font-semibold">Viewing as {user.name || user.email} <span className="font-normal capitalize">({user.roles})</span></p>
                    <p className="text-xs">You can look, but not change anything.</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => stop.mutate()} disabled={stop.isPending || stop.isSuccess}>
                    {stop.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Stop
                </Button>
            </div>
        </div>
    );
}
