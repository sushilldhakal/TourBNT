'use client';

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
export const num = (n: number) => n.toLocaleString();

/** A headline number. Pass `href` to make the whole card a link; `tone` colours the value when it needs attention. */
export function StatCard({ icon: Icon, label, value, hint, href, tone }: {
    icon: LucideIcon; label: string; value: string | number; hint?: string; href?: string; tone?: 'warn' | 'bad' | 'good';
}) {
    const toneClass = tone === 'warn' ? 'text-warning' : tone === 'bad' ? 'text-destructive' : tone === 'good' ? 'text-success' : '';
    const body = (
        <Card className={`h-full gap-0 p-4 ${href ? 'transition-colors hover:border-foreground/25' : ''}`}>
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                {label}
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            </div>
            <div className={`mt-2 text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</div>
            {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </Card>
    );
    return href ? <Link href={href} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-ring">{body}</Link> : body;
}

export function Section({ title, action, children }: { title: string; action?: { label: string; href: string }; children: React.ReactNode }) {
    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">{title}</CardTitle>
                {action && <Link href={action.href} className="tap-area shrink-0 text-sm text-primary inline-flex items-center gap-1 hover:underline">{action.label}<ArrowRight className="h-3 w-3" /></Link>}
            </CardHeader>
            <CardContent>{children}</CardContent>
        </Card>
    );
}

export function Empty({ children }: { children: React.ReactNode }) {
    return <p className="text-sm text-muted-foreground py-2">{children}</p>;
}

const TONES: Record<string, string> = {
    pending: 'status-pill status-pill--pending',
    held: 'status-pill status-pill--held',
    countered: 'status-pill status-pill--countered',
    confirmed: 'status-pill status-pill--confirmed',
    approved: 'status-pill status-pill--approved',
    completed: 'status-pill status-pill--held',
    declined: 'status-pill status-pill--declined',
    rejected: 'status-pill status-pill--rejected',
    cancelled: 'status-pill status-pill--cancelled',
    expired: 'status-pill status-pill--expired',
    unpaid: 'status-pill status-pill--declined',
    partial: 'status-pill status-pill--pending',
    paid: 'status-pill status-pill--confirmed',
    refunded: 'status-pill status-pill--expired',
    published: 'status-pill status-pill--approved',
    draft: 'status-pill status-pill--expired',
    archived: 'status-pill status-pill--expired',
    live: 'status-pill status-pill--approved',
    active: 'status-pill status-pill--approved',
    sent: 'status-pill status-pill--approved',
    sending: 'status-pill status-pill--pending',
    failed: 'status-pill status-pill--declined',
    scheduled: 'status-pill status-pill--held',
    off: 'status-pill status-pill--expired',
    ended: 'status-pill status-pill--expired',
    inactive: 'status-pill status-pill--expired',
};

/** A status in words, coloured by meaning. `label` replaces the status word when it needs saying differently. */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
    return <Badge variant="outline" className={`${label ? '' : 'capitalize '}${TONES[status.toLowerCase()] ?? ''}`}>{label ?? status}</Badge>;
}
