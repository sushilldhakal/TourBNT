import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';
import { listAll } from '@/lib/staticPages';
import { PARTNER_TYPES } from '@/lib/api/businessPartners';

export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const [tours, destinations, categories, agencies, posts, partners] = await Promise.all([
        listAll('/tours'),
        listAll('/global/destinations/approved'),
        listAll('/global/categories/approved'),
        listAll('/agencies', 60),
        listAll('/posts'),
        listAll('/business-partners'),
    ]);

    const now = new Date();
    const entry = (path: string, changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>, priority: number, lastModified?: string | Date): MetadataRoute.Sitemap[number] => ({
        url: `${SITE_URL}${path}`,
        lastModified: lastModified ? new Date(lastModified) : now,
        changeFrequency,
        priority,
    });

    const statics: MetadataRoute.Sitemap = [
        entry('/', 'daily', 1),
        entry('/tours', 'daily', 0.9),
        entry('/destinations', 'weekly', 0.8),
        entry('/categories', 'weekly', 0.7),
        entry('/agencies', 'weekly', 0.7),
        ...PARTNER_TYPES.map((type) => entry(`/partners/${type}`, 'weekly', 0.6)),
        entry('/apply-partner', 'monthly', 0.5),
        entry('/apply-seller', 'monthly', 0.5),
        entry('/blog', 'weekly', 0.6),
        entry('/about', 'monthly', 0.4),
        entry('/contact', 'monthly', 0.4),
        entry('/help', 'monthly', 0.4),
        entry('/terms', 'yearly', 0.2),
        entry('/privacy', 'yearly', 0.2),
        entry('/cookies', 'yearly', 0.2),
        entry('/refund-policy', 'yearly', 0.2),
    ];

    return [
        ...statics,
        ...tours.filter((t) => t?.id).map((t) => entry(`/tours/${t.id}`, 'weekly', 0.9, t.updatedAt)),
        ...destinations.filter((d) => d?.id).map((d) => entry(`/destinations/${d.id}`, 'weekly', 0.7, d.updatedAt)),
        ...categories.filter((c) => c?.id).map((c) => entry(`/categories/${c.id}`, 'weekly', 0.6, c.updatedAt)),
        ...agencies.filter((a) => a?.id).map((a) => entry(`/agencies/${a.id}`, 'weekly', 0.6)),
        ...posts.filter((p) => p?.id).map((p) => entry(`/blog/${p.id}`, 'monthly', 0.5, p.updatedAt)),
        ...partners.filter((p) => p?.slug && p?.type).map((p) => entry(`/partners/${p.type}/${p.slug}`, 'weekly', 0.5, p.updatedAt)),
    ];
}
