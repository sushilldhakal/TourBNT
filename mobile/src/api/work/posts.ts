import type { Data, Paged } from '..';
import { toPage } from '..';
import { api } from '../client';
import type { Page, Person } from '../types';

export type PostStatus = 'Draft' | 'Published' | 'Archived';

export interface WorkPost {
  id: string;
  title: string;
  content?: string;
  image: string | null;
  tags: string[] | null;
  status: PostStatus;
  views: number;
  likes?: number;
  commentsCount?: number;
  enableComments: boolean;
  author?: Person | null;
  createdAt: string;
  updatedAt?: string;
}

export interface PostInput {
  title: string;
  content: string;
  status: PostStatus;
  image: string;
  tags: string[];
  enableComments: boolean;
}

export interface WorkComment {
  id: string;
  postId?: string;
  parentId: string | null;
  text: string;
  approve: boolean;
  likes: number;
  views: number;
  createdAt: string;
  user?: Person | null;
  post?: { id: string; title: string } | null;
  replies?: WorkComment[];
}

/** An admin's list has everyone's posts, a seller's only their own. */
export const getMyPosts = async () => (await api.get<Data<WorkPost[]>>('/posts/user')).data;
export const getWorkPost = async (id: string) => (await api.get<Data<{ post: WorkPost }>>(`/posts/${id}`)).data.post;
export async function savePost(id: string | null, input: PostInput): Promise<string> {
  const { data } = id ? await api.patch<Data<WorkPost & { post?: WorkPost }>>(`/posts/${id}`, input) : await api.post<Data<WorkPost & { post?: WorkPost }>>('/posts', input);
  return id ?? data.post?.id ?? data.id;
}
export const deletePost = (id: string) => api.delete(`/posts/${id}`);

export const getComments = async (page: number, q: string, signal?: AbortSignal): Promise<Page<WorkComment>> =>
  toPage(await api.get<Paged<WorkComment>>('/comments', { q, page, limit: 20 }, signal), page);
export const getCommentsOf = async (postId: string, page: number): Promise<Page<WorkComment>> =>
  toPage(await api.get<Paged<WorkComment>>(`/posts/${postId}/comments`, { page, limit: 50 }), page);
export const showComment = (id: string, approve: boolean) => api.patch(`/posts/comment/${id}`, { approve });
export const deleteComments = (ids: string[]) => api.delete(`/posts/comment/${ids.join(',')}`);
export const replyTo = async (id: string, text: string) => (await api.post<Data<WorkComment>>(`/comments/${id}/replies`, { text })).data;
export const likeComment = async (id: string) => (await api.post<Data<{ likes: number; isLiked: boolean }>>(`/comments/${id}/likes`)).data;
