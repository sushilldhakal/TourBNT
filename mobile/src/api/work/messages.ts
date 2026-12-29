import type { Data, Paged } from '..';
import { toPage } from '..';
import { api } from '../client';
import type { Conversation } from '../types';

export type WorkConversation = Omit<Conversation, 'fromUserId' | 'tourId'> & {
  fromUserId?: { id: string; name?: string; email?: string } | null;
  tourId?: { id: string; title?: string; code?: string; coverImage?: string } | null;
  assignedTo?: { id: string; name?: string; email?: string } | string | null;
  guestName?: string;
  guestEmail?: string;
  contactRole?: string;
  broadcastAudience?: Audience;
  isArchived?: boolean;
};

export type Audience = 'users' | 'sellers' | 'all';

export interface ChatPerson {
  id: string;
  name: string;
  email?: string;
  phone?: string | null;
  avatar?: string | null;
  role: string;
  verified?: boolean;
  company?: string | null;
  businesses?: { name: string; type: string }[];
  website?: string | null;
  location?: string | null;
  memberSince?: string;
}

export interface ChatPeople {
  isBroadcast: boolean;
  recipientCount: number;
  people: ChatPerson[];
  others?: ChatPerson[];
  guest?: { name?: string; email?: string } | null;
}

/** Every conversation, so that they can be searched and counted on the phone. */
export async function getAllConversations(): Promise<WorkConversation[]> {
  const all: WorkConversation[] = [];
  for (let page = 1; ; page++) {
    const next = toPage(await api.get<Paged<WorkConversation>>('/conversations', { page, limit: 100 }), page);
    all.push(...next.items);
    if (page >= next.totalPages || !next.items.length) return all;
  }
}
export const getWorkConversation = async (id: string) => (await api.get<Data<WorkConversation>>(`/conversations/${id}`)).data;
export const getPeople = async (id: string) => (await api.get<Data<ChatPeople>>(`/conversations/${id}/people`)).data;
export const archiveConversation = (id: string) => api.patch(`/conversations/${id}/archive`);
export const deleteConversation = (id: string) => api.delete(`/conversations/${id}`);

export interface DirectoryGroup {
  key: string;
  label: string;
  total: number;
  items: { id: string; name: string; email: string; avatar?: string | null; role: string }[];
}
export const getDirectory = async (q: string, signal?: AbortSignal) =>
  (await api.get<Data<{ groups: DirectoryGroup[] }>>('/users/directory', { q, limit: 20 }, signal)).data.groups;

type Started = Data<WorkConversation>;
export const startDirect = async (targetUserId: string, message: string) =>
  (await api.post<Started>('/conversations/direct', { targetUserId, subject: 'Direct message from admin', message })).data;
export const startGroup = async (input: { groupName: string; participantIds: string[]; message: string }) =>
  (await api.post<Started>('/conversations/group', { ...input, subject: input.groupName })).data;
export const startBroadcast = async (input: { groupName: string; broadcastAudience: Audience; message: string; allowParticipantReplies: boolean }) =>
  (await api.post<Started>('/conversations/broadcast', { ...input, subject: input.groupName })).data;
export const addPeople = (id: string, userIds: string[]) => api.post(`/conversations/${id}/participants`, { userIds });
export const assignTo = (id: string, userId: string) => api.patch(`/conversations/${id}/assign`, { userId });
