import type { Tour } from '@tourbnt/shared';
import { api } from './client';
import type {
  AppNotification, Availability, Booking, BookingInput, Business, Conversation, HomeFeed, Invoice, Message, MyReview, Page, Place,
  PostComment, PostItem, Quote, QuoteInput, ReviewItem, SavedTour, SessionUser, TourCategory, TripDay,
} from './types';

export interface Data<T> {
  data: T;
}
export interface Paged<T> {
  items?: T[];
  data?: T[];
  pagination?: { page?: number; totalItems?: number | null; totalPages?: number | null };
}

/** Lists come as { items } or { data }, both with { pagination }. */
export function toPage<T>(body: Paged<T>, page: number): Page<T> {
  const items = body.items ?? body.data ?? [];
  return {
    items,
    page,
    totalPages: body.pagination?.totalPages ?? page,
    totalItems: body.pagination?.totalItems ?? items.length,
  };
}

export interface TourFilters {
  keyword?: string;
  destination?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  startDate?: string;
  endDate?: string;
}

export const getHome = async () => (await api.get<Data<HomeFeed>>('/home')).data;

export async function getTours(page: number, filters: TourFilters, signal?: AbortSignal): Promise<Page<Tour>> {
  const filtered = Object.values(filters).some((v) => v !== undefined && v !== '');
  const path = filtered ? '/tours/search' : '/tours';
  return toPage(await api.get<Paged<Tour>>(path, { ...filters, page, limit: 10 }, signal), page);
}

export const getTour = async (id: string) =>
  (await api.get<Data<{ tour: Tour }>>(`/tours/${id}`, { include: 'author,destination,categories' })).data.tour;
export const getTourBusiness = async (id: string) => (await api.get<Data<Business>>(`/tours/${id}/business`)).data;
export const getAvailability = async (id: string, date: string) =>
  (await api.get<Data<Availability>>(`/tours/${id}/availability`, { date })).data;

export async function getTourReviews(id: string, page: number): Promise<Page<ReviewItem>> {
  const { data } = await api.get<Data<{ reviews: ReviewItem[]; pagination: { totalPages: number; totalItems: number } }>>(
    `/tours/${id}/reviews`,
    { page, limit: 10 },
  );
  return { items: data.reviews, page, totalPages: data.pagination.totalPages, totalItems: data.pagination.totalItems };
}
export const getReviewEligibility = async (id: string) =>
  (await api.get<Data<{ canReview: boolean; message?: string }>>(`/tours/${id}/reviews/eligibility`)).data;
export const addReview = (id: string, rating: number, comment: string) => api.post(`/tours/${id}/reviews`, { rating, comment });

export const getDestinations = async (page = 1) =>
  toPage(await api.get<Paged<Place>>('/global/destinations', { page, limit: 100 }), page).items;
export const getCategories = async (page = 1) =>
  toPage(await api.get<Paged<TourCategory>>('/global/categories', { page, limit: 100 }), page).items;

export async function getAgencies(page: number): Promise<Page<Business>> {
  const { data } = await api.get<Data<{ items: Business[]; totalItems: number; totalPages: number }>>('/agencies', { page, limit: 20 });
  return { items: data.items, page, totalPages: data.totalPages, totalItems: data.totalItems };
}
export const getAgency = async (id: string) => (await api.get<Data<{ agency: Business; tours: Tour[] }>>(`/agencies/${id}`)).data;

export const getPosts = async (page: number) => toPage(await api.get<Paged<PostItem>>('/posts', { page, limit: 10 }), page);
export const getPost = async (id: string) => (await api.get<Data<{ post: PostItem }>>(`/posts/${id}`)).data.post;
export const getPostComments = async (id: string) =>
  toPage(await api.get<Paged<PostComment>>(`/posts/${id}/comments`, { page: 1, limit: 50 }), 1).items;
export const addPostComment = (id: string, text: string) => api.post(`/posts/${id}/comments`, { text });

export const quoteBooking = async (input: QuoteInput) => (await api.post<Data<Quote>>('/bookings/quote', input)).data;
export const createBooking = async (input: BookingInput) => (await api.post<Data<Booking>>('/bookings', input)).data;
export const getMyBookings = async () =>
  toPage(await api.get<Paged<Booking>>('/bookings/my-bookings', { page: 1, limit: 100 }), 1).items;
export const getBooking = async (id: string) => (await api.get<Data<Booking>>(`/bookings/${id}`)).data;
export const findBooking = async (reference: string, email: string) =>
  (await api.get<Data<Booking>>(`/bookings/reference/${encodeURIComponent(reference)}`, { email })).data;
export const getTripDays = async (id: string) => (await api.get<Data<TripDay[]>>(`/bookings/${id}/timeline`)).data;
export const getInvoice = async (id: string) => (await api.get<Data<Invoice>>(`/bookings/${id}/invoice`)).data;
export const cancelBooking = (id: string, reason: string) => api.delete(`/bookings/${id}`, { reason });

export const getSavedTours = async () => (await api.get<Data<SavedTour[]>>('/users/me/wishlist')).data;
export const saveTour = (tourId: string) => api.post('/users/me/wishlist', { tourId });
export const unsaveTour = (tourId: string) => api.delete(`/users/me/wishlist/${tourId}`);
export const getMyReviews = async () => (await api.get<Data<MyReview[]>>('/users/me/reviews')).data;

export const getConversations = async () =>
  toPage(await api.get<Paged<Conversation>>('/conversations', { page: 1, limit: 50 }), 1).items;
export const getConversation = async (id: string) => (await api.get<Data<Conversation>>(`/conversations/${id}`)).data;
export const getMessages = async (id: string) =>
  (await api.get<Data<{ messages: Message[] }>>(`/conversations/${id}/messages`)).data.messages;
export const sendMessage = async (id: string, content: string) =>
  (await api.post<Data<Message[]>>(`/conversations/${id}/messages`, { content })).data;
export const markRead = (id: string) => api.post(`/conversations/${id}/read`);
export const startConversation = (
  input: { type: 'contact' | 'enquiry'; subject: string; message: string; tourId?: string; guestName?: string; guestEmail?: string },
  turnstileToken?: string | null,
) => api.post('/conversations', input, turnstileToken);

export const getNotifications = () => api.get<{ items: AppNotification[]; unreadCount: number }>('/notifications', { limit: 50 });
export const readNotification = (id: string) => api.patch(`/notifications/${id}/read`);

export const getMe = async () => (await api.get<Data<SessionUser>>('/users/me')).data;
export const login = async (email: string, password: string, turnstileToken: string | null) =>
  (await api.post<Data<{ user: SessionUser }>>('/auth/login', { email, password, keepMeSignedIn: true }, turnstileToken)).data.user;
export const register = (input: { name: string; email: string; phone: string; password: string }, turnstileToken: string | null) =>
  api.post<{ message?: string; data?: unknown }>('/auth/register', input, turnstileToken);
export const forgotPassword = (email: string, turnstileToken: string | null) =>
  api.post<{ message?: string }>('/auth/forgot-password', { email }, turnstileToken);
export const logout = () => api.post('/users/logout');
export const updateMe = (input: { name: string; phone: string; email: string }) => api.patch('/users/me', input);
export const changePassword = (currentPassword: string, newPassword: string) =>
  api.patch('/users/me/password', { currentPassword, newPassword });
export const deleteAccount = (id: string) => api.delete(`/users/${id}`);
