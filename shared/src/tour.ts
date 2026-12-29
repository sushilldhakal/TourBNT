/** Tours as the /tours API returns them, and the pieces stored inside a tour. */
import type { Role, User } from './user';

/** Roles an itinerary partner can play on a day. */
export const ITINERARY_ROLES = ['transport', 'accommodation', 'guide', 'meals', 'other'] as const;
export type ItineraryRole = (typeof ITINERARY_ROLES)[number];
export const isItineraryRole = (value: unknown): value is ItineraryRole =>
  typeof value === 'string' && (ITINERARY_ROLES as readonly string[]).includes(value);

export interface Reply {
  id: string;
  comment: string;
  user: User;
  createdAt: string;
  likes: number;
  views: number;
  replies?: Reply[]; // Support nested replies
}

export interface Review {
  id: string;
  rating: number;
  title: string;
  comment: string;
  user?: User;
  name?: string; // For non-authenticated users
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  likes: number;
  views: number;
  replies?: Reply[];
  tour: string;
  tourId?: string;
  tourTitle?: string;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  image?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Destination {
  id: string;
  name: string;
  description: string;
  coverImage: string;
  country: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
  featuredTours?: Tour[];
  popularity?: number;
  usageCount?: number;
}

// Control presence with discountEnabled, not with type: 'none'
/** A discount as the API stores it on a tour or on one of its pricing options. */
export interface Discount {
  discountEnabled?: boolean;
  /** true = percentage off (discountPercentage), false = fixed amount off (discountPrice). */
  percentageOrPrice?: boolean;
  discountPercentage?: number;
  discountPrice?: number;
  discountDateRange?: { from?: string; to?: string };
  discountCode?: string;
  description?: string;
}

export interface ItineraryPartner {
  role: ItineraryRole;
  businessPartnerId?: string;
  name: string;
  notes?: string;
  // Enriched at read time from the live business record when businessPartnerId is set.
  businessPartnerSlug?: string;
  businessPartnerType?: string;
  businessPartnerRating?: number;
  businessPartnerReviewCount?: number;
  openForAll?: boolean;
}

/** One itinerary day. Dates arrive from the API as ISO strings. */
export interface Itinerary {
  id?: string;
  day?: string;
  title: string;
  description: string;
  dateTime?: Date | string;
  date?: string | Date;
  time?: string;
  destination?: string;
  /** The listed place of this day, when one was chosen. */
  destinationId?: string;
  outline?: string;
  partners?: ItineraryPartner[];
}

export interface DateRange {
  from: string;
  to: string;
}

export type RecurrencePattern = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

export interface Departure {
  id?: string;
  label: string;
  dateRange: DateRange;
  capacity?: number;
  selectedPricingOptions?: string[];
  pricingCategory?: string[];
  isRecurring?: boolean;
  recurrencePattern?: RecurrencePattern;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
}

export interface TourDates {
  scheduleType: 'flexible' | 'fixed' | 'multiple' | 'recurring';
  days?: number;
  nights?: number;
  /** The fixed date range (scheduleType 'fixed'). */
  defaultDateRange?: DateRange;
  departures?: Departure[];
  isRecurring?: boolean;
  recurrencePattern?: RecurrencePattern;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  selectedPricingOptions?: string[];
  pricingCategory?: string[];
}

export interface PaxRange {
  minPax: number;
  maxPax: number;
}

export interface PricingOption {
  id?: string;
  /** Only on legacy rows; use `id`. */
  _id?: string;
  name: string;
  price: number;
  category: 'adult' | 'child' | 'senior' | 'student' | 'custom';
  customCategory?: string;
  description?: string;
  maxTravelers?: number;
  paxRange?: PaxRange;
  /** Legacy rows keep the flag here; current ones keep it in `discount.discountEnabled`. */
  discountEnabled?: boolean;
  discount?: Discount;
  isActive?: boolean;
}

export interface PricingGroup {
  label: string;
  options: PricingOption[];
}

export interface Location {
  name?: string;
  map?: string;
  placeId?: string;
  position?: {
    lat: number;
    lng: number;
  };
  street?: string;
  city?: string;
  state?: string;
  country?: string;
  zip?: string;
  formatted_address?: string;
  lat?: number;
  lng?: number;
}

/** Rich text as the editor stores it (a JSON document), or older plain-text / HTML / list content. */
export type RichText = string | string[] | { type: string; content?: unknown[] };

/** A fact copied onto a tour. The editor stores `title`; older copies have `name`. */
export interface TourFact {
  id?: string;
  factId?: string;
  name?: string;
  title?: string;
  icon?: string;
  field_type?: 'Plain Text' | 'Single Select' | 'Multi Select';
  value?: string | string[] | Array<{ label?: string; value?: string }>;
}

export interface TourFaq {
  id?: string;
  faqId?: string;
  question: string;
  answer: string;
}

export interface TourGalleryImage {
  id?: string;
  image: string;
  caption?: string;
  sortOrder?: number;
  isFeatured?: boolean;
}

export interface TourAuthor {
  id: string;
  name: string;
  email?: string;
  roles?: Role;
}

export interface TourPaymentOptions {
  fullPaymentEnabled: boolean;
  depositEnabled: boolean;
  depositPercentage: number;
  payOnArrivalEnabled: boolean;
}

/** A tour exactly as GET /tours/:id (and the tour lists) return it. The one Tour type in the app. */
export interface Tour {
  id: string;
  title: string;
  code: string;
  description?: string;
  excerpt?: string | null;
  tourStatus: 'Draft' | 'Published' | 'Archived';
  coverImage?: string | null;
  file?: string | null;
  outline?: string | null;
  destinationId?: string | null;
  /** Present when the request asked for related data. */
  destination?: string | Destination;
  author?: TourAuthor[];
  category?: Category[];

  itinerary?: Itinerary[];
  include?: RichText;
  exclude?: RichText;
  facts?: TourFact[];
  faqs?: TourFaq[];
  gallery?: TourGalleryImage[];
  location?: Location;
  map?: string;

  price: number;
  pricePerPerson?: boolean;
  minSize?: number;
  maxSize?: number;
  groupSize?: number | null;
  saleEnabled?: boolean;
  salePrice?: number;
  originalPrice?: number;
  priceLockDate?: string | null;
  discountEnabled?: boolean;
  discount?: Discount;
  pricingOptionsEnabled?: boolean;
  pricingOptions?: PricingOption[];
  pricingGroups?: PricingGroup[];
  paymentOptions?: TourPaymentOptions;

  tourDates?: TourDates;
  fixedDeparture?: boolean;
  multipleDates?: boolean;
  /** Days, where a list shows a duration. */
  duration?: number;

  reviews?: Review[];
  averageRating?: number;
  reviewCount?: number;
  approvedReviewCount?: number;
  views?: number;
  bookingCount?: number;
  isSpecialOffer?: boolean;
  enquiry?: boolean;

  createdAt: string;
  updatedAt: string;
}
