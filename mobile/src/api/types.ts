import type { Category, Destination, Tour } from '@tourbnt/shared';

export interface Page<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
}

export interface Person {
  id: string;
  name?: string;
  avatar?: string | null;
}

export type TourCategory = Category & { imageUrl?: string | null; slug?: string };
export type TourListItem = Tour;
export type Place = Destination & { region?: string | null; city?: string | null };

export interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  user?: Person | null;
  tourId?: string;
  tourTitle?: string;
  replies?: { id: string; comment: string; user?: Person | null }[];
}

export interface PostItem {
  id: string;
  title: string;
  content?: string;
  excerpt?: string;
  image?: string | null;
  tags?: string[];
  createdAt: string;
  enableComments?: boolean;
  author?: Person | null;
}

export interface PostComment {
  id: string;
  text: string;
  approve: boolean;
  createdAt: string;
  user?: Person | null;
  replies?: PostComment[];
}

export interface HomeFeed {
  tours: Tour[];
  categories: TourCategory[];
  destinations: Place[];
  reviews: ReviewItem[];
  posts: PostItem[];
}

export interface Business {
  id: string;
  name: string;
  description: string | null;
  phone: string | null;
  email: string;
  website: string | null;
  location: string | null;
  rating: number | null;
  reviewCount: number;
  tourCount: number;
}

export interface Availability {
  available: boolean;
  remainingCapacity: number;
  reason?: 'sold_out' | 'logistics_pending';
}

export type PaymentType = 'full_payment' | 'deposit_percentage' | 'pay_on_arrival';
export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export interface Participants {
  adults: number;
  children: number;
  infants?: number;
}

export interface Quote {
  adultPrice: number;
  childPrice: number;
  totalPrice: number;
  currency: string;
  amountDueNow: number;
  amountDueLater: number;
  depositPercentage?: number;
  promo?: { code: string; amount: number };
}

export interface QuoteInput {
  tourId: string;
  participants: Participants;
  paymentType: PaymentType;
  pricingOptionId?: string;
  promoCode?: string;
}

export interface BookingInput extends QuoteInput {
  /** YYYY-MM-DD */
  departureDate: string;
  contactInfo: { fullName: string; email: string; phone: string };
  specialRequests?: string;
}

export interface Booking {
  id: string;
  bookingReference: string;
  tourId: string;
  tourTitle: string;
  tourCode: string;
  departureDate: string;
  participants: Participants;
  pricing: Partial<Quote>;
  paymentType: PaymentType;
  paymentStatus: PaymentStatus;
  paidAmount: number;
  status: BookingStatus;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  specialRequests?: string | null;
  cancellationReason?: string | null;
  createdAt: string;
  tour?: { id: string; title: string; coverImage?: string | null; location?: unknown } | null;
}

export interface TripPartner {
  role: 'transport' | 'accommodation' | 'guide' | 'meals' | 'other';
  businessPartnerName: string | null;
  unitType: string | null;
  status: 'pending' | 'held' | 'confirmed' | 'countered' | 'declined' | 'expired' | 'unscheduled';
  serviceTime: string | null;
}

export interface TripDay {
  dayId: string | null;
  dayIndex: number;
  date: string | null;
  title: string;
  description: string;
  destination: string | null;
  partners: TripPartner[];
}

export interface Invoice {
  invoiceNumber: string;
  issuedAt: string;
  bookingReference: string;
  paymentStatus: PaymentStatus;
  currency: string;
  tour: { title: string; code: string | null };
  departureDate: string;
  billTo: { name: string; email: string; phone: string; country: string | null };
  seller: { name: string; email: string; phone: string | null; taxId: string | null; address: string | null } | null;
  lines: { description: string; quantity: number; unitPrice: number; amount: number }[];
  subtotal: number;
  promo: { code: string; amount: number } | null;
  total: number;
  amountPaid: number;
  balanceDue: number;
}

export interface SavedTour {
  tourId: string;
  title: string;
  coverImage: string | null;
  price: number | null;
  savedAt: string;
}

export interface Conversation {
  id: string;
  type: 'contact' | 'enquiry' | 'broadcast' | 'direct' | 'group';
  subject: string;
  status: 'open' | 'replied' | 'closed';
  contactName?: string;
  groupName?: string;
  isBroadcast?: boolean;
  allowParticipantReplies?: boolean;
  unreadCount?: number;
  lastMessage?: string;
  lastMessageAt?: string;
  lastMessageFromMe?: boolean;
  tourId?: { id: string; title?: string; coverImage?: string } | null;
  fromUserId?: { id: string };
  createdAt: string;
}

export interface Message {
  id?: string;
  role: 'customer' | 'support';
  content: string;
  createdAt: string;
  senderId?: { id: string; name?: string } | null;
}

export interface AppNotification {
  id: string;
  type?: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface MyReview {
  id: string;
  rating: number;
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  tourId: string;
  tourTitle: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  roles: string;
  phone?: string | null;
  avatar?: string | null;
  verified?: boolean;
}
