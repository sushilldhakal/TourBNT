'use client';

import { useState, type ReactNode } from 'react';
import Image, { type ImageProps } from 'next/image';

/** A picture that shows `fallback` when there is none or it fails to load. */
export function CoverImage({ src, fallback, ...props }: Omit<ImageProps, 'src'> & { src?: string | null; fallback: ReactNode }) {
    const [failed, setFailed] = useState(false);
    return src && !failed ? <Image {...props} src={src} onError={() => setFailed(true)} /> : fallback;
}
