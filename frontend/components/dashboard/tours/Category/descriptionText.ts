import type { JSONContent } from 'novel';

/** The words in an editor document, without its formatting, so a length limit counts what the seller typed. */
export function descriptionText(content: JSONContent | string | null | undefined): string {
    if (!content) return '';
    if (typeof content === 'string') return content;
    return `${content.text ?? ''}${(content.content ?? []).map((node) => descriptionText(node)).join('')}`;
}
