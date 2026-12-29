import type { Data, Paged } from '..';
import { toPage } from '..';
import { api } from '../client';

export interface Subscriber {
  id: string;
  email: string;
  subscribedAt?: string | null;
  unsubscribedAt?: string | null;
  createdAt: string;
}

export interface Newsletter {
  id: string;
  subject: string;
  body: string;
  status: 'sending' | 'sent' | 'failed';
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  sentAt: string | null;
  createdAt: string;
}

/** Everyone, because the API can't search this list. */
export async function getSubscribers(): Promise<Subscriber[]> {
  const all: Subscriber[] = [];
  for (let page = 1; ; page++) {
    const next = toPage(await api.get<Paged<Subscriber>>('/subscribers', { page, limit: 100 }), page);
    all.push(...next.items);
    if (page >= next.totalPages || !next.items.length) return all;
  }
}
export const addSubscriber = (email: string) => api.post('/subscribers', { email });
export const removeSubscriber = (email: string) => api.delete(`/subscribers/${encodeURIComponent(email)}`);

export const getNewsletters = async () => (await api.get<Data<{ items: Newsletter[]; activeSubscribers: number }>>('/newsletters')).data;
/** With `testEmail` only that address gets it, and nothing is recorded. */
export const sendNewsletter = (input: { subject: string; body: string; testEmail?: string }) => api.post<{ message?: string }>('/newsletters', input);
