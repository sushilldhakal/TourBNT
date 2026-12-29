/** Makes `%` and `_` ordinary letters in a LIKE/ILIKE pattern, so a search for "50%" doesn't match everything. */
export const escapeLike = (text: string): string => text.replace(/[%_\\]/g, '\\$&');

/** The ILIKE pattern for "contains `text`". */
export const containsPattern = (text: string): string => `%${escapeLike(text)}%`;
