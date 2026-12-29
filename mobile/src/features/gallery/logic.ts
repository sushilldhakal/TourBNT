import type { Media, MediaKind } from '@/api/work/gallery';

export const KINDS: { value: MediaKind; label: string; one: string; many: string }[] = [
  { value: 'image', label: 'Images', one: 'image', many: 'images' },
  { value: 'video', label: 'Videos', one: 'video', many: 'videos' },
  { value: 'pdf', label: 'PDFs', one: 'PDF', many: 'PDFs' },
];
/** What the API takes. */
export const ACCEPTED: Record<MediaKind, string[]> = { image: ['image/jpeg', 'image/png'], video: ['video/mp4'], pdf: ['application/pdf'] };
export const ACCEPTED_HINT: Record<MediaKind, string> = { image: 'JPG or PNG, up to 50 MB each.', video: 'MP4, up to 50 MB each.', pdf: 'PDF, up to 50 MB each.' };

export const mediaUrl = (m: Media) => m.secureUrl || m.url;
export const mediaName = (m: Media) => m.title || m.displayName || m.originalFilename || 'Untitled';

export function fileSize(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** Adds what was typed ("trek, nepal") to the tags, each once whatever its capitals. */
export function addTags(tags: string[], typed: string): string[] {
  const next = [...tags];
  for (const tag of typed.split(',').map((t) => t.trim()).filter(Boolean)) {
    if (!next.some((t) => t.toLowerCase() === tag.toLowerCase())) next.push(tag);
  }
  return next;
}
