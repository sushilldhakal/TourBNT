import type { User } from '@tourbnt/shared';

export type {
    Category,
    DateRange,
    Departure,
    Destination,
    Discount,
    Itinerary,
    ItineraryPartner,
    Location,
    PaxRange,
    PricingGroup,
    PricingOption,
    RecurrencePattern,
    Reply,
    Review,
    RichText,
    Tour,
    TourAuthor,
    TourDates,
    TourFact,
    TourFaq,
    TourGalleryImage,
    TourPaymentOptions,
    User,
} from '@tourbnt/shared';

export interface Author {
    id: string;
    name: string;
    email?: string;
    profilePicture?: string;
    avatar?: string;
}

// Blog/Post types
export interface Post {
    id: string;
    title: string;
    content: string;
    author: Author;
    tags: string[];
    image: string;
    status: 'draft' | 'published' | 'archived';
    likes: number;
    comments: Comment[];
    commentsCount?: number;
    enableComments: boolean;
    views: number;
    createdAt: string;
    updatedAt: string;
    liked?: boolean;
    __v: number;
}

export interface Comment {
    id: string;
    user: User;
    text: string;
    post: Post;
    createdAt: string;
    status: "pending" | "approved" | "rejected";
    approve: boolean;
    created_at: string;
}

export interface CategoryData {
    id: string;
    /** Set by normalizeCategories (useCategories.ts); the user-category id the dashboard edits by. */
    _id?: string;
    /** The global category a seller's row points at (absent on admin rows, which are global). */
    categoryId?: string;
    submittedAt?: string;
    name: string;
    description: string;
    imageUrl?: string;
    isActive?: boolean;
    userId: string;
    isApproved: boolean;
    approvalStatus: 'pending' | 'approved' | 'rejected';
    rejectionReason?: string; // Reason for rejection (when approvalStatus is 'rejected')
    rejectedAt?: string; // Timestamp when category was rejected
    rejectedBy?: string; // ID of admin who rejected the category
    usageCount?: number;
    featuredTours?: string[];
    reason?: string; // Add this field
    createdBy?: string;
}

export interface DestinationTypes {
    approvalStatus: string;
    /** The global destination a seller's row points at (absent on admin rows, which are global). */
    destinationId?: string;
    _id?: string; // MongoDB _id
    id?: string; // API response id (normalized to _id)
    name: string;
    description: string;
    coverImage: string;
    country: string;
    region?: string;
    city?: string;
    isActive: boolean;
    featuredTours?: string[];
    popularity?: number;
    createdAt: string;
    userId?: string;
    reason?: string;
    submittedAt?: string;
    createdBy?: string | { name?: string };
    rejectionReason?: string; // Reason for rejection (when approvalStatus is 'rejected')
    rejectedAt?: string; // Timestamp when destination was rejected
    rejectedBy?: string; // ID of admin who rejected the destination
}

// Destination component types
export interface TourTitle {
    id: string;
    title: string;
    code?: string;
}

export interface TourObject {
    _id?: string;
    id?: string;
    title?: string;
}

export interface DescriptionContent {
    type?: string;
    content?: Array<{
        type?: string;
        content?: Array<{
            type?: string;
            text?: string;
        }>;
    }>;
}

export interface DestinationGridViewProps {
    destinations: DestinationTypes[];
    isLoading?: boolean;
    onRefresh?: () => void;
}

export interface DestinationTableViewProps {
    destinations: DestinationTypes[];
    isLoading?: boolean;
    onRefresh?: () => void;
}

export interface EditDestinationDialogProps {
    destinationId: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess: () => void;
}

// Gallery types
export interface GalleryItem {
    _id?: string;
    id?: string;
    image: string;
    alt?: string;
    sortOrder?: number;
    isFeatured?: boolean;
    public_id?: string;
    url?: string;
    width?: number;
    height?: number;
    format?: string;
    resource_type?: string;
    created_at?: string | Date;
    bytes?: number;
    secure_url?: string;
}

/** Tour gallery carousel item (image or video) */
export interface TourGalleryItem {
    image: string;
    alt: string;
    type: 'image' | 'video';
}

// Fact types – canonical in facts.ts
export type { FactData } from './facts';

// FAQ types – canonical in faq.ts
export type { FaqData } from './faq';

// Tour pricing calculation result
export interface TourPricing {
    originalPrice: number;
    displayPrice: number;
    hasDiscount: boolean;
    discountPercentage: number;
}

// ADD these interfaces that exist in server but not frontend

/** Minimal tour for relatedData.similarTours. */
export interface SimilarTourRelated {
    id: string;
    title: string;
    slug?: string;
    coverImage?: string;
    price?: number;
    averageRating?: number;
    reviewCount?: number;
    tourStatus?: string;
}

/** Optional related sections from GET /tours/:id?include=... */
export interface RelatedData {
    author?: Array<{ id: string; name: string; email?: string }>;
    destination?: { id: string; name: string; country?: string; region?: string; description?: string };
    destinations?: Array<{ id: string; name: string }>;
    categories?: Array<{ id: string; name: string; description?: string }>;
    similarTours?: SimilarTourRelated[];
    pricingInsights?: Record<string, unknown>;
    availability?: Record<string, unknown>;
}
