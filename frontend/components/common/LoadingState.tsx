import { Loader2 } from 'lucide-react';

export function LoadingState({ children }: { children: string }) {
    return (
        <p role="status" className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />{children}
        </p>
    );
}
