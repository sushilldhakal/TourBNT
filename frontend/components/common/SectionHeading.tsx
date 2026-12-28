import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Section title with the blue icon used across the public pages. */
export function SectionHeading({ icon: Icon, children, id, as: Tag = 'h2', className }: {
    icon: LucideIcon;
    children: ReactNode;
    id?: string;
    as?: 'h2' | 'h3';
    className?: string;
}) {
    return (
        <Tag id={id} className={cn('flex items-center gap-2.5 font-bold', Tag === 'h2' ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl', className)}>
            <Icon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
            {children}
        </Tag>
    );
}
