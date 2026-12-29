import type { LocalFile } from '@/lib/upload';

const ENDINGS: Record<string, RegExp> = { 'image/jpeg': /\.jpe?g$/i, 'image/png': /\.png$/i, 'application/pdf': /\.pdf$/i };
export const PAPER_TYPES = Object.keys(ENDINGS);
const LIMIT = 10 * 1024 * 1024;

/** iPhones turn a HEIC photo into a JPEG but keep its old name, which the API refuses. */
export const named = (file: LocalFile): LocalFile =>
  ENDINGS[file.type] && !ENDINGS[file.type].test(file.name)
    ? { ...file, name: `${file.name.replace(/\.[^.]*$/, '')}.${file.type.split('/')[1].replace('jpeg', 'jpg')}` }
    : file;

/** What is wrong with a chosen file, if anything. */
export function fileProblem(file: LocalFile & { size?: number }, types = PAPER_TYPES): string | null {
  if (!types.includes(file.type)) return `${file.name} can't be used. Choose a JPG or PNG photo${types.includes('application/pdf') ? ' or a PDF' : ''}.`;
  return (file.size ?? file.file?.size ?? 0) > LIMIT ? `${file.name} is larger than 10 MB.` : null;
}
