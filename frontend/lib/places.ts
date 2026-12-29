export interface PlaceHit {
    label: string;
    name: string;
    city: string;
    region: string;
    country: string;
    lat: number;
    lng: number;
}

interface NominatimRow {
    display_name?: string;
    lat?: string;
    lon?: string;
    name?: string;
    address?: { city?: string; town?: string; village?: string; municipality?: string; state?: string; country?: string };
}

/** City, region, and country search through OpenStreetMap Nominatim. No key needed. */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
    const query = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '5', 'accept-language': 'en', q });
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`);
    if (!response.ok) return [];
    const rows = (await response.json()) as NominatimRow[];
    return rows.flatMap((row) => {
        const lat = Number(row.lat);
        const lng = Number(row.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
        const address = row.address ?? {};
        const city = address.city || address.town || address.village || address.municipality || row.name || '';
        return [{
            label: row.display_name || city,
            name: row.name || city,
            city,
            region: address.state || '',
            country: address.country || '',
            lat,
            lng,
        }];
    });
}
