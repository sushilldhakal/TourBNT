'use client';

import Link from 'next/link';
import { User } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { Button } from '@/components/ui/button';
import { useParams } from 'next/navigation';
import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/hooks/useAuth';
import { getUserById, updateUser } from '@/lib/api/users';
import { useToast } from '@/components/ui/use-toast';

interface ProfileUser {
    id?: string;
    _id?: string;
    name?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    country?: string;
    bio?: string;
    createdAt?: string;
}

export default function ProfilePage() {
    const params = useParams();
    const profileId = typeof params.profileId === 'string' ? params.profileId : '';
    const { user: currentUser } = useAuth();
    const { toast } = useToast();

    const [profile, setProfile] = useState<ProfileUser | null>(null);
    const [loading, setLoading] = useState(!!profileId);
    const [error, setError] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        country: '',
        bio: '',
    });

    const isOwnProfile = !!currentUser?.id && (currentUser.id === profileId || currentUser.id === profile?.id);

    useEffect(() => {
        if (!profileId) return;
        let cancelled = false;
        getUserById(profileId)
            .then((raw) => {
                if (cancelled) return;
                const data = raw as ProfileUser;
                setProfile(data);
                const u = data as Record<string, unknown>;
                setFormData({
                    name: (u.name as string) ?? '',
                    email: (u.email as string) ?? '',
                    phone: (u.phone as string) ?? '',
                    address: (u.address as string) ?? '',
                    city: (u.city as string) ?? '',
                    country: (u.country as string) ?? '',
                    bio: (u.bio as string) ?? '',
                });
            })
            .catch(() => {
                if (!cancelled) setError('Profile not found');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, [profileId]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!profileId || !isOwnProfile) return;
        setSaving(true);
        try {
            const form = new FormData();
            form.append('name', formData.name);
            form.append('email', formData.email);
            if (formData.phone) form.append('phone', formData.phone);
            if (formData.address) form.append('address', formData.address);
            if (formData.city) form.append('city', formData.city);
            if (formData.country) form.append('country', formData.country);
            if (formData.bio) form.append('bio', formData.bio);
            await updateUser(profileId, form);
            setProfile((prev) => (prev ? { ...prev, ...formData } : null));
            setIsEditing(false);
            toast({ title: 'Profile updated' });
        } catch (err: unknown) {
            toast({ variant: 'destructive', title: 'Error', description: (err as Error)?.message ?? 'Failed to update profile' });
        } finally {
            setSaving(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value,
        });
    };

    if (loading) return <PageBody><LoadingState>Loading profile…</LoadingState></PageBody>;
    if (error || !profile) {
        return (
            <PageBody>
                <EmptyState icon={User} title={error ?? 'Profile not found'}>
                    <Button asChild><Link href="/">Back to Home</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

    const displayName = profile.name ?? 'User';
    const displayEmail = profile.email ?? '';
    const memberYear = profile.createdAt ? new Date(profile.createdAt).getFullYear() : '';

    return (
        <>
            <PageBanner title={displayName} subtitle={memberYear ? `Member since ${memberYear}` : undefined} crumbs={[{ label: 'Profile' }]} />
            <PageBody>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
                    <aside className="self-start rounded-xl border bg-secondary/60 p-6 text-center">
                        <span className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-primary text-4xl font-bold text-primary-foreground" aria-hidden="true">
                            {displayName.trim().charAt(0).toUpperCase() || 'U'}
                        </span>
                        <h2 className="text-xl font-bold">{displayName}</h2>
                        <p className="break-words text-muted-foreground">{displayEmail}</p>
                        {isOwnProfile && (
                            <Button type="button" variant={isEditing ? 'outline' : 'default'} className="mt-5 h-11 w-full" onClick={() => setIsEditing(!isEditing)}>
                                {isEditing ? 'Cancel' : 'Edit Profile'}
                            </Button>
                        )}
                    </aside>

                    {/* Profile Content */}
                    <div className="lg:col-span-2">
                        {isEditing ? (
                            <form onSubmit={handleSubmit} className="rounded-xl border bg-card p-5 sm:p-6">
                                <h2 className="mb-6 text-xl font-bold">Edit Profile</h2>
                                <div className="space-y-4">
                                    <div>
                                        <label htmlFor="profile-name" className="block text-sm font-medium mb-2">Full Name</label>
                                        <input
                                            type="text"
                                            id="profile-name"
                                            name="name"
                                            value={formData.name}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-email" className="block text-sm font-medium mb-2">Email</label>
                                        <input
                                            type="email"
                                            id="profile-email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-phone" className="block text-sm font-medium mb-2">Phone</label>
                                        <input
                                            type="tel"
                                            id="profile-phone"
                                            name="phone"
                                            value={formData.phone}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-address" className="block text-sm font-medium mb-2">Address</label>
                                        <input
                                            type="text"
                                            id="profile-address"
                                            name="address"
                                            value={formData.address}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label htmlFor="profile-city" className="block text-sm font-medium mb-2">City</label>
                                            <input
                                                type="text"
                                                id="profile-city"
                                            name="city"
                                                value={formData.city}
                                                onChange={handleChange}
                                                className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor="profile-country" className="block text-sm font-medium mb-2">Country</label>
                                            <select
                                                id="profile-country"
                                            name="country"
                                                value={formData.country}
                                                onChange={handleChange}
                                                className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <option value="">Select Country</option>
                                                <option value="AU">Australia</option>
                                                <option value="US">United States</option>
                                                <option value="UK">United Kingdom</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label htmlFor="profile-bio" className="block text-sm font-medium mb-2">Bio</label>
                                        <textarea
                                            id="profile-bio"
                                            name="bio"
                                            rows={4}
                                            value={formData.bio}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                                        />
                                    </div>
                                    <Button type="submit" size="lg" disabled={saving} className="h-12 w-full text-base font-semibold">
                                        {saving ? 'Saving…' : 'Save Changes'}
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <div className="rounded-xl border bg-card p-5 sm:p-6">
                                <h2 className="mb-6 text-xl font-bold">Profile Information</h2>
                                <div className="space-y-4">
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-1">Full Name</p>
                                        <p className="font-medium">{profile.name ?? '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-1">Email</p>
                                        <p className="font-medium">{profile.email ?? '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-1">Phone</p>
                                        <p className="font-medium">{profile.phone ?? '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-1">Address</p>
                                        <p className="font-medium">{profile.address ?? '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-1">Bio</p>
                                        <p className="font-medium">{profile.bio ?? '-'}</p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </PageBody>
        </>
    );
}
