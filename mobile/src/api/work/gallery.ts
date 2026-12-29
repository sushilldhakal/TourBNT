import type { Paged } from '..';
import { toPage } from '..';
import { api } from '../client';
import type { Page } from '../types';
import { appendFile, type LocalFile } from '@/lib/upload';

export type MediaKind = 'image' | 'video' | 'pdf';

export interface Media {
  id: string;
  userId: string;
  kind: MediaKind;
  url: string;
  secureUrl: string | null;
  publicId: string | null;
  originalFilename: string | null;
  displayName?: string | null;
  title: string | null;
  description: string | null;
  tags: string[] | null;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  pages?: number | null;
  uploadedAt: string;
}

/** The API has a word of its own for each kind in each place. */
const LISTED = { image: 'images', video: 'videos', pdf: 'pdfs' } as const;
const EDITED = { image: 'image', video: 'video', pdf: 'raw' } as const;
const DELETED = { image: 'images', video: 'videos', pdf: 'PDF' } as const;

export const getMedia = async (kind: MediaKind, page: number, signal?: AbortSignal): Promise<Page<Media>> =>
  toPage(await api.get<Paged<Media>>('/gallery', { mediaType: LISTED[kind], page, limit: 30 }, signal), page);
const FIELDS = { image: 'imageList', video: 'video', pdf: 'pdf' } as const;
export async function uploadMedia(kind: MediaKind, file: LocalFile, title: string, description: string) {
  const form = new FormData();
  if (title) form.append('title', title);
  if (description) form.append('description', description);
  await appendFile(form, FIELDS[kind], file);
  return api.post('/gallery', form);
}
export const updateMedia = (item: Media, fields: { title: string; description: string; tags: string[] }) =>
  api.patch(`/gallery/${item.id}?mediaType=${EDITED[item.kind]}`, fields);
export async function deleteMedia(items: Media[]): Promise<void> {
  const { data, results } = await api.delete<{ data?: { results?: { failed?: unknown[] } }; results?: { failed?: unknown[] } }>('/gallery', {
    imageIds: items.map((i) => i.publicId ?? i.id),
    mediaType: DELETED[items[0].kind],
  });
  const failed = (data?.results ?? results)?.failed?.length ?? 0;
  if (failed) throw new Error(failed === 1 ? 'One file could not be deleted.' : `${failed} files could not be deleted.`);
}
