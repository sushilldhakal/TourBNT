import { api, handleApiError, extractResponseData, extractList } from './apiClient';

export const PARTNER_TYPES = ['guide', 'hotel', 'guesthouse', 'restaurant', 'transport', 'advertiser'] as const;
export type BusinessPartnerType = (typeof PARTNER_TYPES)[number];

export interface BusinessPartner {
    id: string;
    ownerId: string;
    type: BusinessPartnerType;
    name: string;
    slug: string;
    description?: string | null;
    logo?: string | null;
    coverImage?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    address?: { address?: string; city?: string; state?: string; postalCode?: string; country?: string } | null;
    destinationId?: string | null;
    /** Extra destinations served besides the home `destinationId` (chains, guides, transport). */
    serviceDestinationIds?: string[];
    details?: Record<string, unknown> | null;
    isApproved: boolean;
    approvalStatus: 'pending' | 'approved' | 'rejected';
    approvalHoldReason?: string | null;
    rejectionReason?: string | null;
    isActive: boolean;
    averageRating: number;
    reviewCount: number;
    approvedReviewCount: number;
    views: number;
    documents?: Array<{ id: string; docType: string; url: string; originalFilename?: string }>;
    createdAt: string;
    updatedAt: string;
}

/** Submit a new business-partner application (multipart, supports document uploads). */
export const applyAsBusinessPartner = async (formData: FormData) => {
    try {
        const response = await api.post('/business-partners', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
        });
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'submitting business application');
    }
};

export const getMyBusinessPartners = async () => {
    try {
        const response = await api.get('/business-partners/me');
        // extractResponseData falls through to the whole {success, message,
        // data} wrapper when `data` is an array (its "is this nested or
        // direct" check treats arrays as direct data) — unwrap explicitly.
        return (response.data?.data ?? []) as BusinessPartner[];
    } catch (error) {
        throw handleApiError(error, 'fetching your businesses');
    }
};

export const getBusinessPartnerById = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}`);
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching business');
    }
};

export const getBusinessPartnerBySlug = async (slug: string) => {
    try {
        const response = await api.get(`/business-partners/slug/${slug}`);
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching business');
    }
};

export const searchBusinessPartners = async (params: { type?: BusinessPartnerType | BusinessPartnerType[]; destinationId?: string; q?: string; categoryId?: string; page?: number; limit?: number }) => {
    try {
        const response = await api.get('/business-partners', { params: { ...params, type: Array.isArray(params.type) ? params.type.join(',') : params.type } });
        // Backend uses sendPaginatedResponse, which puts the array under
        // `.items`, not `.data` — normalize to `.data` here for callers.
        const body = response.data as { success: boolean; items: BusinessPartner[]; pagination: { page: number; limit: number; totalItems: number; totalPages: number } };
        return { success: body.success, data: body.items ?? [], pagination: body.pagination };
    } catch (error) {
        throw handleApiError(error, 'searching businesses');
    }
};

export const updateMyBusinessPartner = async (businessPartnerId: string, formData: FormData) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
        });
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'updating business');
    }
};

/** What is left out stays as it is. Answers with the choice as it is now. */
export const updateBusinessPartnerTargeting = async (businessPartnerId: string, categoryIds?: string[], destinationIds?: string[]) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}/targeting`, { categoryIds, destinationIds });
        return extractResponseData<{ categories: Array<{ id: string }>; destinations: Array<{ id: string }> }>(response);
    } catch (error) {
        throw handleApiError(error, 'updating targeting preferences');
    }
};

export const getPendingBusinessPartners = async (page = 1, limit = 10) => {
    try {
        const response = await api.get('/business-partners/pending', { params: { page, limit } });
        // Backend uses sendPaginatedResponse, which puts the array under
        // `.items`, not `.data` — normalize to `.data` here for callers.
        const body = response.data as { success: boolean; items: BusinessPartner[]; pagination: { page: number; limit: number; totalItems: number; totalPages: number } };
        return { success: body.success, data: body.items ?? [], pagination: body.pagination };
    } catch (error) {
        throw handleApiError(error, 'fetching pending businesses');
    }
};

export const approveBusinessPartner = async (businessPartnerId: string) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}/approve`);
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'approving business');
    }
};

export const rejectBusinessPartner = async (businessPartnerId: string, reason: string) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}/reject`, { reason });
        return extractResponseData<BusinessPartner>(response);
    } catch (error) {
        throw handleApiError(error, 'rejecting business');
    }
};

export const deleteBusinessPartner = async (businessPartnerId: string) => {
    try {
        await api.delete(`/business-partners/${businessPartnerId}`);
    } catch (error) {
        throw handleApiError(error, 'deleting business');
    }
};

// Business reviews (nested + top-level, mirrors lib/api/reviews.ts)
/** A review of a business partner, with its author and replies. */
export interface BusinessReview {
    id: string;
    rating: number;
    comment: string;
    status?: 'pending' | 'approved' | 'rejected';
    likes?: number;
    isLiked?: boolean;
    createdAt?: string;
    user?: { id?: string; name?: string | null; avatar?: string | null } | null;
    replies?: Array<{ id: string; comment: string; user?: { name?: string | null } | null }>;
}

export interface BusinessReviewsPage {
    reviews: BusinessReview[];
    pagination?: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number };
    averageRating?: number;
    reviewCount?: number;
    approvedReviewCount?: number;
}

export const getBusinessReviews = async (businessPartnerId: string, status?: string): Promise<BusinessReviewsPage> => {
    try {
        const url = status ? `/business-partners/${businessPartnerId}/reviews?status=${status}` : `/business-partners/${businessPartnerId}/reviews`;
        const response = await api.get(url);
        return extractResponseData<BusinessReviewsPage>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching business reviews');
    }
};

export const addBusinessReview = async (businessPartnerId: string, rating: number, comment: string) => {
    try {
        const response = await api.post(`/business-partners/${businessPartnerId}/reviews`, { rating, comment });
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'submitting business review');
    }
};

export const getPendingBusinessReviews = async () => {
    try {
        const response = await api.get('/business-reviews/pending');
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'fetching pending business reviews');
    }
};

export const updateBusinessReviewStatus = async (reviewId: string, status: 'approved' | 'rejected') => {
    try {
        const response = await api.patch(`/business-reviews/${reviewId}/status`, { status });
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'updating business review status');
    }
};

export const addBusinessReviewReply = async (reviewId: string, comment: string) => {
    try {
        const response = await api.post(`/business-reviews/${reviewId}/replies`, { comment });
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'replying to business review');
    }
};

export const getToursFeaturingBusinessPartner = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/tours`);
        // Same extractResponseData array-unwrapping flaw as getMyBusinessPartners.
        return (response.data?.data ?? []) as Array<{ id: string; title: string; code: string; coverImage?: string; price?: number; averageRating: number }>;
    } catch (error) {
        throw handleApiError(error, 'fetching tours featuring this business');
    }
};

export const toggleBusinessReviewLike = async (reviewId: string) => {
    try {
        const response = await api.post(`/business-reviews/${reviewId}/likes`);
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'liking business review');
    }
};

// Capacity & per-date itinerary-request confirmation.

export interface BusinessPartnerCapacity {
    businessPartnerId: string;
    unitLabel: string;
    defaultDailyCapacity: number;
}

export interface BusinessPartnerCapacityOverride {
    id: string;
    businessPartnerId: string;
    date: string;
    capacity: number;
}

export type ItineraryRequestStatus = 'pending' | 'held' | 'confirmed' | 'countered' | 'declined' | 'expired';

export interface ItineraryPartnerRequest {
    id: string;
    tourId: string;
    tourItineraryPartnerId: string;
    businessPartnerId: string;
    role: 'transport' | 'accommodation' | 'guide' | 'meals' | 'other';
    serviceDate: string;
    serviceTime?: string | null;
    serviceEndTime?: string | null;
    headcount: number;
    unitsRequested: number;
    unitTypeId?: string | null;
    status: ItineraryRequestStatus;
    capacityConfirmed?: number | null;
    responseNotes?: string | null;
    holdExpiresAt?: string | null;
    respondByAt?: string | null;
    counterUnits?: number | null;
    counterDate?: string | null;
    counterTime?: string | null;
    counterNotes?: string | null;
    sourceDepartureDate?: string | null;
    tour: { id: string; title: string };
    createdAt: string;
    updatedAt: string;
}

export const getMyCapacity = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/capacity`);
        return extractResponseData<BusinessPartnerCapacity>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching capacity');
    }
};

export const updateMyCapacity = async (businessPartnerId: string, data: { unitLabel?: string; defaultDailyCapacity?: number }) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}/capacity`, data);
        return extractResponseData<BusinessPartnerCapacity>(response);
    } catch (error) {
        throw handleApiError(error, 'updating capacity');
    }
};

export const getCapacityOverrides = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/capacity/overrides`);
        // Same extractResponseData array-unwrapping flaw as getMyBusinessPartners.
        return (response.data?.data ?? []) as BusinessPartnerCapacityOverride[];
    } catch (error) {
        throw handleApiError(error, 'fetching capacity overrides');
    }
};

export const setCapacityOverride = async (businessPartnerId: string, date: string, capacity: number) => {
    try {
        const response = await api.put(`/business-partners/${businessPartnerId}/capacity/overrides/${date}`, { capacity });
        return extractResponseData<BusinessPartnerCapacityOverride>(response);
    } catch (error) {
        throw handleApiError(error, 'saving capacity override');
    }
};

export const getAvailableCapacityForDate = async (businessPartnerId: string, date: string, unitTypeId?: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/capacity/available`, { params: { date, unitTypeId } });
        return extractResponseData<{ date: string; available: number }>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching available capacity');
    }
};

export const getMyItineraryRequests = async (businessPartnerId: string, params?: { status?: ItineraryRequestStatus; page?: number; limit?: number }) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/requests`, { params });
        // Backend uses sendPaginatedResponse, which puts the array under
        // `.items`, not `.data` — normalize to `.data` here for callers.
        const body = response.data as { success: boolean; items: ItineraryPartnerRequest[]; pagination: { page: number; limit: number; totalItems: number; totalPages: number } };
        return { success: body.success, data: body.items ?? [], pagination: body.pagination };
    } catch (error) {
        throw handleApiError(error, 'fetching itinerary requests');
    }
};

export const respondToItineraryRequest = async (
    businessPartnerId: string,
    requestId: string,
    action: 'hold' | 'confirm' | 'decline' | 'counter',
    params?: { units?: number; notes?: string; counterUnits?: number; counterDate?: string; counterTime?: string },
) => {
    try {
        const response = await api.patch(`/business-partners/${businessPartnerId}/requests/${requestId}`, { action, ...params });
        return extractResponseData<ItineraryPartnerRequest>(response);
    } catch (error) {
        throw handleApiError(error, 'responding to itinerary request');
    }
};

export interface PartnerOpenSlot {
    linkId: string;
    tourId: string;
    tourTitle: string;
    role: string;
    dayLabel: string;
    serviceDate: string;
    unitsRequested: number | null;
    unitType: string | null;
    serviceTime: string | null;
    serviceEndTime: string | null;
}

export const getPartnerOpenSlots = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/open-slots`);
        return extractList<PartnerOpenSlot>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching open dates');
    }
};

export const applyToOpenSlot = async (businessPartnerId: string, linkId: string, body: { serviceDate: string; message?: string; unitsOffered?: number }) => {
    try {
        const response = await api.post(`/business-partners/${businessPartnerId}/open-slots/${linkId}/apply`, body);
        return extractResponseData(response);
    } catch (error) {
        throw handleApiError(error, 'applying for an open date');
    }
};

export interface WithdrawalResult {
    evidenceSufficient: boolean;
    accountPending: boolean;
    warning: string;
}

export const withdrawConfirmedRequest = async (businessPartnerId: string, requestId: string, explanation: string) => {
    try {
        const response = await api.post(`/business-partners/${businessPartnerId}/requests/${requestId}/withdraw`, { explanation });
        return extractResponseData<WithdrawalResult>(response);
    } catch (error) {
        throw handleApiError(error, 'withdrawing an approved deal');
    }
};

export interface WithdrawalStatus {
    holdReason: string | null;
    warning: string | null;
    evidenceSufficient: boolean | null;
    latestExplanation: string | null;
}

export const getWithdrawalStatus = async (businessPartnerId: string) => {
    try {
        const response = await api.get(`/business-partners/${businessPartnerId}/withdrawal-status`);
        return extractResponseData<WithdrawalStatus>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching withdrawal status');
    }
};

export const submitWithdrawalEvidence = async (businessPartnerId: string, explanation: string) => {
    try {
        const response = await api.post(`/business-partners/${businessPartnerId}/withdrawal-evidence`, { explanation });
        return extractResponseData<{ restored: boolean; warning: string }>(response);
    } catch (error) {
        throw handleApiError(error, 'submitting a cancellation explanation');
    }
};
