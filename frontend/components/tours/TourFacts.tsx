'use client';

import { Info, ListChecks } from 'lucide-react';
import { renderFactValue } from '@/lib/tourUtils';
import Icon from '@/components/Icon';
import { SectionHeading } from '@/components/common/SectionHeading';

/** A fact as copied onto a tour (the editor stores `title`; older copies have `name`). */
interface TourFact {
    id?: string;
    name?: string;
    title?: string;
    icon?: string;
    field_type?: 'Plain Text' | 'Single Select' | 'Multi Select';
    value?: string | string[] | Array<{ label?: string; value?: string }>;
}

interface TourFactsProps {
    facts?: TourFact[];
}

export function TourFacts({ facts }: TourFactsProps) {
    const shown = (facts ?? []).map((fact) => ({ fact, value: renderFactValue(fact) })).filter(({ value }) => value);
    if (shown.length === 0) return null;

    return (
        <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="tour-facts-heading">
            <SectionHeading icon={ListChecks} id="tour-facts-heading" className="mb-5">Tour Facts</SectionHeading>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-3">
                {shown.map(({ fact, value }, index) => (
                    <div key={fact.id || fact.name || index} className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                            {fact.icon ? <Icon name={fact.icon} size={20} /> : <Info className="h-5 w-5" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                            <dt className="text-sm text-muted-foreground">{fact.title || fact.name}</dt>
                            <dd className="break-words font-semibold leading-snug">{value}</dd>
                        </div>
                    </div>
                ))}
            </dl>
        </section>
    );
}
