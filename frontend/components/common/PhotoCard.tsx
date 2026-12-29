import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';

/** Photo tile with its name on the picture, used for destinations and tour categories. */
export function PhotoCard({ href, title, image, meta, description, sizes }: {
    href: string;
    title: string;
    image?: string | null;
    meta?: ReactNode;
    description?: string;
    sizes: string;
}) {
    return (
        <Link
            href={href}
            className="group relative isolate flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-xl bg-gradient-to-br from-sky-700 to-slate-900 p-5 text-white shadow-sm transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
            {image ? (
                <Image
                    src={image}
                    alt=""
                    fill
                    sizes={sizes}
                    className="-z-10 object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                />
            ) : (
                <MapPin className="absolute left-1/2 top-1/3 -z-10 h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-white/30" aria-hidden="true" />
            )}
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
            <h2 className="text-xl font-bold leading-snug">{title}</h2>
            {meta && <span className="mt-0.5 text-sm text-white/90">{meta}</span>}
            {description && <span className="mt-1 line-clamp-2 text-sm text-white/90">{description}</span>}
            <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold">
                View tours <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
            </span>
        </Link>
    );
}
