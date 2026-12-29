import type { WorkConversation } from '@/api/work/messages';

export type Box = 'all' | 'unread' | 'enquiry' | 'contact' | 'direct' | 'groups' | 'archive';
export const BOXES: { value: Box; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'enquiry', label: 'Tour questions' },
  { value: 'contact', label: 'Contact form' },
  { value: 'direct', label: 'Direct' },
  { value: 'groups', label: 'Groups' },
  { value: 'archive', label: 'Archive' },
];
export const isGroup = (c: WorkConversation) => !!c.isBroadcast || c.type === 'group' || c.type === 'broadcast';
export function inBox(c: WorkConversation, box: Box): boolean {
  if (box === 'archive') return !!c.isArchived;
  if (c.isArchived) return false;
  if (box === 'all') return true;
  if (box === 'unread') return !!c.unreadCount;
  if (box === 'groups') return isGroup(c);
  return c.type === box && !isGroup(c);
}

/** Who (or what) a conversation is with, for this person. */
export function chatName(c: WorkConversation, me: string | undefined): string {
  return c.groupName || c.contactName || c.guestName || (c.fromUserId && c.fromUserId.id !== me ? c.fromUserId.name : '') || c.subject || 'Conversation';
}
export function chatKind(c: WorkConversation): string {
  if (c.isBroadcast || c.type === 'broadcast') return 'Announcement';
  if (c.type === 'group') return 'Group';
  if (c.type === 'enquiry') return c.tourId?.title ?? 'Tour question';
  return c.type === 'contact' ? 'Contact form' : 'Direct message';
}
export const AUDIENCES = [
  { value: 'all', label: 'Customers and sellers', name: 'All users & sellers' },
  { value: 'users', label: 'Customers', name: 'All users' },
  { value: 'sellers', label: 'Sellers', name: 'All sellers' },
] as const;

/** The calendar day of a moment on this phone, to put a line between days. */
export const sameDay = (a: string | undefined, b: string | undefined) => !!a && !!b && new Date(a).toDateString() === new Date(b).toDateString();
