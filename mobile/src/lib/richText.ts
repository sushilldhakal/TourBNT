/** The website's editor stores text as a JSON document. Older tours have HTML, plain text or a list of lines. */
export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
}
export type Block =
  | { type: 'paragraph'; spans: Span[] }
  | { type: 'heading'; spans: Span[] }
  | { type: 'quote'; spans: Span[] }
  | { type: 'item'; spans: Span[]; marker: string; depth: number }
  | { type: 'image'; src: string; alt?: string };

interface Node {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type?: string; attrs?: { href?: unknown } }[];
  content?: Node[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text: string) =>
  text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });

/** Sellers write these links, so only web, mail and phone addresses may be opened. */
export const safeLink = (href: unknown): string | undefined =>
  typeof href === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(href.trim()) ? href.trim() : undefined;

function spansOf(node: Node): Span[] {
  if (node.type === 'text') {
    const has = (name: string) => node.marks?.some((m) => m.type === name) || undefined;
    return [{ text: node.text ?? '', bold: has('bold'), italic: has('italic'), href: safeLink(node.marks?.find((m) => m.type === 'link')?.attrs?.href) }];
  }
  if (node.type === 'hardBreak') return [{ text: '\n' }];
  return (node.content ?? []).flatMap(spansOf);
}

const hasText = (spans: Span[]) => spans.some((s) => s.text.trim());

function walk(node: Node, out: Block[], depth = 0): void {
  switch (node.type) {
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      node.content?.forEach((item, i) => {
        const [first, ...rest] = item.content ?? [];
        const spans = first ? spansOf(first) : [];
        if (hasText(spans)) out.push({ type: 'item', spans, marker: node.type === 'orderedList' ? `${i + 1}.` : '•', depth });
        rest.forEach((child) => walk(child, out, depth + 1));
      });
      return;
    case 'image': {
      const src = safeLink(node.attrs?.src);
      if (src?.startsWith('http')) out.push({ type: 'image', src, alt: typeof node.attrs?.alt === 'string' ? node.attrs.alt : undefined });
      return;
    }
    case 'heading':
    case 'paragraph':
    case 'codeBlock': {
      const spans = spansOf(node);
      if (hasText(spans)) out.push({ type: node.type === 'heading' ? 'heading' : 'paragraph', spans });
      return;
    }
    case 'blockquote': {
      const spans = spansOf(node);
      if (hasText(spans)) out.push({ type: 'quote', spans });
      return;
    }
    default:
      node.content?.forEach((child) => walk(child, out, depth));
  }
}

function fromMarkup(text: string): Block[] {
  if (!/<[a-z][^>]*>/i.test(text)) {
    return text.split(/\n+/).filter((l) => l.trim()).map((l) => ({ type: 'paragraph', spans: [{ text: decode(l.trim()) }] }));
  }
  const clean = text.replace(/<(script|style|iframe)\b[\s\S]*?(<\/\1>|$)/gi, '');
  return clean
    .replace(/<li\b[^>]*>/gi, '\n\u0001')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n\u0002')
    .replace(/<br\s*\/?>|<\/?(p|div|ul|ol|li|h[1-6]|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.replace(/[\u0001\u0002]/g, '').trim())
    .map((line): Block => {
      const spans = [{ text: decode(line.replace(/[\u0001\u0002]/g, '').trim()) }];
      if (line.startsWith('\u0001')) return { type: 'item', spans, marker: '•', depth: 0 };
      return { type: line.startsWith('\u0002') ? 'heading' : 'paragraph', spans };
    });
}

export function toBlocks(content: unknown): Block[] {
  if (!content) return [];
  if (Array.isArray(content)) {
    return content
      .map((line) => (typeof line === 'string' ? decode(line.replace(/<[^>]+>/g, '')).trim() : ''))
      .filter(Boolean)
      .map((text) => ({ type: 'item', spans: [{ text }], marker: '•', depth: 0 }));
  }
  if (typeof content === 'string') {
    if (content.trim().startsWith('{')) {
      try {
        return toBlocks(JSON.parse(content));
      } catch {
        return [];
      }
    }
    return fromMarkup(content);
  }
  if (typeof content !== 'object') return [];
  const out: Block[] = [];
  walk(content as Node, out);
  return out;
}

export const toPlainText = (content: unknown): string =>
  toBlocks(content).map((b) => ('spans' in b ? b.spans.map((s) => s.text).join('') : '')).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
