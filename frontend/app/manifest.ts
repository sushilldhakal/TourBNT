import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

/** The name and icon used when someone adds the website to a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'TourBnT',
        short_name: 'TourBnT',
        description: 'Book guided tours, treks and cultural trips in Nepal and beyond.',
        start_url: '/',
        display: 'browser',
        background_color: '#ffffff',
        theme_color: '#0a72b0',
        icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
    };
}
