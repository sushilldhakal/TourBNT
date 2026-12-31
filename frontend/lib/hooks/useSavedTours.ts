'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/use-toast';
import { addWishlistTour, getWishlist, removeWishlistTour } from '@/lib/api/account';
import { useRole } from '@/lib/hooks/useRole';
import { signInLink } from '@/lib/signInRedirect';

const wishlistKey = ['account', 'wishlist'] as const;

/** The signed-in traveller's bookmarks. Saving while signed out asks the visitor to sign in, then brings them back. */
export function useSavedTours() {
    const router = useRouter();
    const pathname = usePathname() ?? '/';
    const { toast } = useToast();
    const { isAuthenticated, isHydrated } = useRole();
    const queryClient = useQueryClient();
    const wishlist = useQuery({ queryKey: wishlistKey, queryFn: getWishlist, enabled: isHydrated && isAuthenticated });
    const isSaved = (tourId: string) => (wishlist.data ?? []).some((tour) => tour.tourId === tourId);

    const change = useMutation({
        mutationFn: async (tourId: string) => {
            const saved = isSaved(tourId);
            await (saved ? removeWishlistTour(tourId) : addWishlistTour(tourId));
            return saved;
        },
        onSuccess: (wasSaved) => {
            toast({ title: wasSaved ? 'Removed from bookmarks' : 'Saved to bookmarks' });
            return queryClient.invalidateQueries({ queryKey: wishlistKey });
        },
        onError: (error: Error) => toast({ title: 'Could not update bookmarks', description: error.message, variant: 'destructive' }),
    });

    return {
        isSaved,
        isPending: change.isPending,
        toggle: (tourId: string) => (isAuthenticated ? change.mutate(tourId) : router.push(signInLink(pathname))),
    };
}
