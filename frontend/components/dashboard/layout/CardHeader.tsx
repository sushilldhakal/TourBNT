import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

interface DashboardCardHeaderProps {
    title: string;
    description?: string;
    actions?: ReactNode;
    backButton?: { label?: string; onClick: () => void };
}

/** The title row of a dashboard page: name and one line on the left, its buttons on the right. */
export function DashboardCardHeader({ title, description, actions, backButton }: DashboardCardHeaderProps) {
    return (
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-2">
                {backButton && (
                    <Button variant="ghost" size="icon" className="-ml-2 h-8 w-8 shrink-0" onClick={backButton.onClick} aria-label={backButton.label || 'Go back'}>
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                )}
                <div className="min-w-0">
                    <h1 className="text-2xl font-semibold leading-8 text-balance">{title}</h1>
                    {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
                </div>
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}
