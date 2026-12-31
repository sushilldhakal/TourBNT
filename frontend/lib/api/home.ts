import { api, extractResponseData, handleApiError } from './apiClient';
import type { CategoryData, Destination, Post, Review, Tour } from '@/types/types';

/** A tour on the home page, with its trip types and length. */
export type HomeTour = Tour & { days?: number | null; categoryIds?: string[] };

/** A destination with where it is. */
export type Place = Destination & { city?: string | null; region?: string | null };

export interface HomeFeed {
    tours: HomeTour[];
    categories: CategoryData[];
    destinations: Place[];
    reviews: Review[];
    posts: Array<Post & { excerpt?: string; commentCount?: number }>;
}

export async function getHomeFeed(): Promise<HomeFeed> {
    try {
        const response = await api.get('/home');
        return extractResponseData<HomeFeed>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching the home page');
    }
}
