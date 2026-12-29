import type { ComponentType } from 'react';

export type IconComponent = ComponentType<{ size?: number | string; color?: string; className?: string; style?: React.CSSProperties }>;
export type IconLibrary = Record<string, IconComponent | undefined>;

// Each library is one to several MB, so it is downloaded only when one of its icons is shown.
const loaders: Record<string, () => Promise<unknown>> = {
    lucide: () => import('lucide-react').then((m) => m.icons),
    fa: () => import('react-icons/fa'),
    ai: () => import('react-icons/ai'),
    bi: () => import('react-icons/bi'),
    bs: () => import('react-icons/bs'),
    fi: () => import('react-icons/fi'),
    md: () => import('react-icons/md'),
    io: () => import('react-icons/io'),
    io5: () => import('react-icons/io5'),
    ri: () => import('react-icons/ri'),
    ti: () => import('react-icons/ti'),
    gi: () => import('react-icons/gi'),
    wi: () => import('react-icons/wi'),
    di: () => import('react-icons/di'),
    si: () => import('react-icons/si'),
    vsc: () => import('react-icons/vsc'),
    cg: () => import('react-icons/cg'),
    hi: () => import('react-icons/hi'),
    hi2: () => import('react-icons/hi2'),
    gr: () => import('react-icons/gr'),
    lu: () => import('react-icons/lu'),
    tb: () => import('react-icons/tb'),
};

const loaded = new Map<string, IconLibrary>();

/** The library if it has already been downloaded. */
export const loadedLibrary = (name: string) => loaded.get(name);

/** Downloads a library; null if there is none with this name. */
export async function loadLibrary(name: string): Promise<IconLibrary | null> {
    const loader = Object.hasOwn(loaders, name) ? loaders[name] : undefined;
    if (!loader) return null;
    const library = loaded.get(name) ?? ((await loader()) as IconLibrary);
    loaded.set(name, library);
    return library;
}
