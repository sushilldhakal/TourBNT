'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { joinStopLabels } from '@/lib/tourUtils';
import type { TourRouteDay, TourRouteStop } from '@/lib/api/tours';

const KIND = {
    location: { color: '#0f6cbd', label: 'Day location' },
    meal: { color: '#d97706', label: 'Meal' },
    stay: { color: '#15803d', label: 'Overnight stay' },
} as const;

/** Closest the map zooms when fitting the route: about town level, so a stay in one place still shows its area. */
const MAX_FIT_ZOOM = 12;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const pinIcon = (kind: TourRouteStop['kind'], label: string) =>
    L.divIcon({
        className: '',
        iconSize: [0, 0],
        html: `<div style="position:absolute;transform:translate(-50%,-50%);min-width:28px;height:28px;padding:0 7px;box-sizing:border-box;border-radius:9999px;background:${KIND[kind].color};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;white-space:nowrap;font:700 12px/1 system-ui,sans-serif">${escapeHtml(label)}</div>`,
    });

const describeStop = (stop: TourRouteStop) => {
    const lines = [`<strong>Day ${escapeHtml(stop.label)}</strong> · ${escapeHtml(stop.title || (stop.kind === 'location' ? '' : KIND[stop.kind].label) || stop.name)}`];
    if (stop.title || stop.kind !== 'location') lines.push(escapeHtml(stop.name));
    for (const partner of stop.partners ?? []) lines.push(`${KIND[partner.kind].label}: ${escapeHtml(partner.name)}`);
    if (stop.approximate) lines.push('<em>Approximate: shown at the nearest known place</em>');
    return lines.join('<br/>');
};

/**
 * Day-by-day route map (Leaflet + OpenStreetMap). Every stop gets a numbered pin (1, 2, 3, or 1A, 1B when a day has
 * several) and a line joins them in order. Stops at the same spot share one pin. Uses Leaflet directly: the map is created in an effect and
 * removed in its cleanup, so StrictMode / Fast Refresh remounts can't initialise a container twice.
 */
export default function ItineraryMap({ days }: { days: TourRouteDay[] }) {
    const [expanded, setExpanded] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const boundsRef = useRef<L.LatLngBounds | null>(null);

    useEffect(() => {
        const el = containerRef.current;
        const stops = days.flatMap((d) => d.stops);
        if (!el || stops.length === 0) return;

        const map = L.map(el, { scrollWheelZoom: false, zoomControl: false, attributionControl: true });
        L.control.zoom({ position: 'bottomright', zoomInText: '+', zoomOutText: '−' }).addTo(map); // always-visible + / − buttons
        mapRef.current = map;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);

        const latlngs = stops.map((s) => [s.lat, s.lng] as [number, number]);
        if (latlngs.length > 1) L.polyline(latlngs, { color: '#0f6cbd', weight: 3, opacity: 0.85, dashArray: '2 6', lineCap: 'round' }).addTo(map);
        const spots = new Map<string, TourRouteStop[]>();
        for (const stop of stops) {
            const spot = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
            spots.set(spot, [...(spots.get(spot) ?? []), stop]);
        }
        for (const here of spots.values()) {
            const { lat, lng } = here[0];
            const kind = here.some((s) => s.kind === 'location') ? 'location' : here[0].kind;
            L.marker([lat, lng], { icon: pinIcon(kind, joinStopLabels(here.map((s) => s.label))), zIndexOffset: kind === 'location' ? 200 : 0 })
                .bindTooltip(here.map(describeStop).join('<br/>'), { direction: 'top', offset: [0, -14] })
                .addTo(map);
        }

        const bounds = L.latLngBounds(latlngs);
        boundsRef.current = bounds;
        if (latlngs.length === 1) map.setView(latlngs[0], 9);
        // Cap the zoom: when every stop is in one town the bounds are tiny and would zoom right into a field.
        else map.fitBounds(bounds, { padding: [40, 40], maxZoom: MAX_FIT_ZOOM });

        return () => {
            map.remove();
            mapRef.current = null;
        };
    }, [days]);

    // Expand / collapse: re-measure and re-fit.
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        // The + / − buttons are always there; the mouse wheel only zooms once expanded (so it never hijacks page scroll).
        if (expanded) map.scrollWheelZoom.enable();
        else map.scrollWheelZoom.disable();
        map.invalidateSize();
        if (boundsRef.current && days.flatMap((d) => d.stops).length > 1) map.fitBounds(boundsRef.current, { padding: expanded ? [80, 80] : [40, 40], maxZoom: MAX_FIT_ZOOM });
    }, [expanded, days]);

    useEffect(() => {
        if (!expanded) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
    }, [expanded]);

    if (days.length === 0) return null;

    return (
        <div
            className={cn('relative overflow-hidden bg-muted', expanded ? 'fixed inset-0 z-[1000] rounded-none' : 'z-0 h-64 w-full rounded-2xl border sm:h-96')}
            role="region"
            aria-label="Tour route map"
        >
            <div ref={containerRef} className="h-full w-full" />
            <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Exit full screen map' : 'Expand map'}
                className="absolute right-3 top-3 z-[1001] flex h-10 w-10 items-center justify-center rounded-full bg-background/95 shadow-md ring-1 ring-border transition hover:bg-background"
            >
                {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <div className="absolute bottom-6 left-3 z-[1001] max-w-[70%] flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-background/95 px-3 py-1.5 text-xs shadow ring-1 ring-border">
                {Object.entries(KIND).filter(([kind]) => days.some((d) => d.stops.some((s) => s.kind === kind))).map(([, k]) => (
                    <span key={k.label} className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: k.color }} />{k.label}
                    </span>
                ))}
                {days.some((d) => d.stops.some((s) => s.approximate)) && (
                    <span className="basis-full text-[11px] text-muted-foreground">Some places are approximate.</span>
                )}
            </div>
        </div>
    );
}
