'use client';

import { FC, createElement, useEffect, useState } from 'react';
import { loadLibrary, loadedLibrary, type IconLibrary } from '@/lib/iconLibraries';

interface IconProps {
    name: string;
    color?: string;
    size?: number | string;
    className?: string;
}

// Fallback icon to display when an icon can't be found
const FallbackIcon = () => (
    <div
        style={{
            width: '24px',
            height: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px dashed #ccc',
            borderRadius: '4px',
            fontSize: '10px',
            color: '#666'
        }}
    >
        icon
    </div>
);

/** Names look like "fa:FaHiking" or "fa/FaHiking"; a name without a prefix is a Lucide icon. */
function parseName(name: string): [library: string, icon: string] {
    const [prefix, icon] = name.split(name.includes(':') ? ':' : '/');
    return icon === undefined ? ['lucide', prefix] : [prefix, icon];
}

const Icon: FC<IconProps> = ({ name, color, size, className }) => {
    const [libraryName, iconName] = parseName(name || '');
    // undefined: still downloading; null: no such library, or the download failed.
    const [fetched, setFetched] = useState<{ name: string; library: IconLibrary | null }>();
    useEffect(() => {
        let current = true;
        loadLibrary(libraryName)
            .catch(() => null)
            .then((library) => { if (current) setFetched({ name: libraryName, library }); });
        return () => { current = false; };
    }, [libraryName]);

    const iconSize = size || 24;
    const library = fetched?.name === libraryName ? fetched.library : fetched && loadedLibrary(libraryName);
    if (library === undefined) return <span className={className} style={{ display: 'inline-block', width: iconSize, height: iconSize }} />;

    const component = library?.[iconName];
    if (!component) return <FallbackIcon />;
    return createElement(component, {
        size: iconSize,
        color: color || undefined,
        className,
        style: libraryName === 'lucide' ? undefined : { verticalAlign: 'middle' },
    });
};

export default Icon;
