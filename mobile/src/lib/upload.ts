import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from '@/api/client';

/** A file chosen on the phone, not uploaded yet. */
export interface LocalFile {
  uri: string;
  name: string;
  type: string;
  /** Only in a browser. */
  file?: File;
}

export async function pickPhotos(options: { many?: boolean; video?: boolean } = {}): Promise<LocalFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: options.video ? ['images', 'videos'] : ['images'],
    allowsMultipleSelection: !!options.many,
    // Phone photos are far larger than a page needs.
    quality: 0.8,
  });
  if (result.canceled) return [];
  return result.assets.map((a, i) => {
    const type = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
    return { uri: a.uri, name: a.fileName ?? `photo-${i + 1}.${type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'}`, type, file: a.file };
  });
}

export async function pickFiles(options: { many?: boolean; types?: string[] } = {}): Promise<LocalFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: options.types ?? '*/*', multiple: !!options.many, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return result.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? 'application/octet-stream', file: a.file }));
}

/** Adds a chosen file to a form. A phone takes { uri, name, type }, a browser a real file. */
export async function appendFile(form: FormData, field: string, file: LocalFile): Promise<void> {
  if (Platform.OS === 'web') form.append(field, file.file ?? (await (await fetch(file.uri)).blob()), file.name);
  else form.append(field, { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
}

interface StoredFile {
  id: string;
  url?: string | null;
  secureUrl?: string | null;
}

/** Puts files in the person's gallery and returns their addresses. */
export async function uploadToGallery(files: LocalFile[], field: 'imageList' | 'video' | 'pdf' = 'imageList'): Promise<string[]> {
  const form = new FormData();
  for (const file of files) await appendFile(form, field, file);
  const { data } = await api.post<{ data: { items?: StoredFile[] } }>('/gallery', form);
  return (data.items ?? []).map((item) => item.secureUrl || item.url || '').filter(Boolean);
}
