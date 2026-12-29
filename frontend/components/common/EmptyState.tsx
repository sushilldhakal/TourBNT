import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Friendly "nothing here" panel with a way forward. */
export function EmptyState({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: ReactNode; children?: ReactNode }) {
    return (
        <div className="flex flex-col items-center rounded-xl border border-dashed bg-secondary/40 px-6 py-14 text-center">
            <Icon className="mb-3 h-10 w-10 text-primary" aria-hidden="true" />
            <p className="text-lg font-semibold">{title}</p>
            {text && <p className="mt-1 max-w-md text-muted-foreground">{text}</p>}
            {children && <div className="mt-5 flex flex-wrap justify-center gap-3">{children}</div>}
        </div>
    );
}
