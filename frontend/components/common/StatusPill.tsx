import { cn } from '@/lib/utils';

const GOOD = 'border-green-700/30 bg-green-600/10 text-green-800 dark:text-green-300';
const WAITING = 'border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300';
const STOPPED = 'border-red-600/30 bg-red-500/10 text-red-800 dark:text-red-300';
const NEUTRAL = 'border-border bg-secondary text-secondary-foreground';

const TONES: Record<string, string> = {
    confirmed: GOOD, completed: GOOD, paid: GOOD, replied: GOOD, visible: GOOD, approved: GOOD,
    pending: WAITING, unpaid: WAITING, partial: WAITING, open: WAITING,
    cancelled: STOPPED, rejected: STOPPED,
};

/** A booking, payment, review or enquiry status in words, coloured by meaning. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
    const text = label ?? status.replace(/_/g, ' ');
    return (
        <span className={cn('inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-medium first-letter:uppercase', TONES[status] ?? NEUTRAL)}>
            {text}
        </span>
    );
}
