'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ImageIcon } from 'lucide-react';

/** A list row's cover picture, or a neutral tile when there is none (or it fails to load). */
export function CoverThumb({ src }: { src?: string | null }) {
    const [failed, setFailed] = useState(false);
    return (
        <span className="relative flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground">
            {src && !failed
                ? <Image src={src} alt="" fill sizes="56px" className="object-cover" onError={() => setFailed(true)} />
                : <ImageIcon className="h-4 w-4" aria-hidden="true" />}
        </span>
    );
}
