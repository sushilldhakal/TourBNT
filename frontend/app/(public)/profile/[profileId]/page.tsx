'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { LoadingState } from '@/components/common/LoadingState';
import { PageBody } from '@/components/layout/PageBanner';
import { useAuth } from '@/lib/hooks/useAuth';

/**
 * People have no public profile (it would show their email and phone), only tour operators do. This keeps old links
 * working: your own opens your profile settings, anyone else's the operator page, which says so if there is none.
 */
export default function ProfilePage() {
    const { profileId } = useParams<{ profileId: string }>();
    const router = useRouter();
    const { user, isHydrated } = useAuth();

    useEffect(() => {
        if (isHydrated) router.replace(user.id === profileId ? '/dashboard/profile' : `/agencies/${profileId}`);
    }, [isHydrated, user.id, profileId, router]);

    return <PageBody><LoadingState>Loading profile…</LoadingState></PageBody>;
}
