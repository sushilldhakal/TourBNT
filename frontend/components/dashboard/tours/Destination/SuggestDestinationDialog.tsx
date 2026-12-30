'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { addDestination } from '@/lib/api/destinations';
import type { LatLng } from './LocationPicker';
import { PlaceSearch } from './PlaceSearch';

// Leaflet needs the browser.
const LocationPicker = dynamic(() => import('./LocationPicker'), { ssr: false, loading: () => <div className="h-64 w-full animate-pulse rounded-lg bg-muted" /> });

const EMPTY = { name: '', city: '', region: '', country: '', description: '' };

/** For a business whose place isn't listed yet. It is usable at once; others see it after an admin approves it. */
export function SuggestDestinationDialog({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; onAdded: (place: { id: string; name: string }) => void }) {
    const [form, setForm] = useState(EMPTY);
    const [position, setPosition] = useState<LatLng | null>(null);
    const missing = [!position && 'the pin on the map', !form.name.trim() && 'name', !form.country.trim() && 'country', !form.description.trim() && 'description'].filter(Boolean);

    const save = useMutation({
        mutationFn: () => {
            const data = new FormData();
            Object.entries(form).forEach(([name, value]) => data.append(name, value.trim()));
            data.append('latitude', String(position!.latitude));
            data.append('longitude', String(position!.longitude));
            return addDestination(data) as Promise<{ id: string; name: string }>;
        },
        onSuccess: (place) => {
            onAdded(place);
            onOpenChange(false);
            setForm(EMPTY);
            setPosition(null);
        },
    });
    const field = (name: keyof typeof EMPTY) => ({
        id: `place-${name}`,
        value: form[name],
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [name]: e.target.value })),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Add your destination</DialogTitle>
                    <DialogDescription>You can use it right away. Others see it once our team has approved it.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <PlaceSearch
                        onSelect={(place) => {
                            setForm((f) => ({ ...f, name: f.name || place.name, city: place.city, region: place.region, country: place.country }));
                            setPosition({ latitude: place.lat, longitude: place.lng });
                        }}
                    />
                    <LocationPicker value={position} onChange={setPosition} />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5"><Label htmlFor="place-name">Name *</Label><Input {...field('name')} /></div>
                        <div className="space-y-1.5"><Label htmlFor="place-country">Country *</Label><Input {...field('country')} /></div>
                        <div className="space-y-1.5"><Label htmlFor="place-city">City</Label><Input {...field('city')} /></div>
                        <div className="space-y-1.5"><Label htmlFor="place-region">Region</Label><Input {...field('region')} /></div>
                    </div>
                    <div className="space-y-1.5"><Label htmlFor="place-description">What is there to see? *</Label><Textarea rows={3} {...field('description')} /></div>
                    {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
                    {missing.length > 0 && <p className="text-sm text-muted-foreground">Still needed: {missing.join(', ')}</p>}
                    <Button type="button" className="w-full" disabled={missing.length > 0 || save.isPending} onClick={() => save.mutate()}>
                        {save.isPending ? 'Adding...' : 'Add destination'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
