import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Newspaper } from 'lucide-react';
import { formatDay } from '@/lib/tourDisplay';

/** One blog post in a grid. */
export function PostCard({ id, title, image, date, author, tags }: {
    id: string;
    title: string;
    image?: string | null;
    date?: string;
    author?: string;
    tags?: string[] | null;
}) {
    const byline = [author, formatDay(date)].filter(Boolean).join(' · ');
    return (
        <Link href={`/blog/${id}`} className="group flex flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="relative flex aspect-video items-center justify-center overflow-hidden bg-secondary">
                {image ? (
                    <Image src={image} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 410px" className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                ) : (
                    <Newspaper className="h-12 w-12 text-primary/50" aria-hidden="true" />
                )}
            </span>
            <span className="flex flex-1 flex-col gap-2 p-4">
                <h3 className="line-clamp-2 text-lg font-semibold leading-snug transition-colors group-hover:text-primary">{title}</h3>
                {byline && <span className="text-sm text-muted-foreground">{byline}</span>}
                {tags && tags.length > 0 && <span className="line-clamp-1 text-sm capitalize text-muted-foreground">{tags.slice(0, 3).join(' · ')}</span>}
                <span className="mt-auto inline-flex items-center gap-1.5 pt-1 text-sm font-semibold text-primary">
                    Read post <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
                </span>
            </span>
        </Link>
    );
}
