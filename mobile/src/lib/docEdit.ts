import { toBlocks } from './richText';

/**
 * The website stores long texts as editor documents (Tiptap JSON). On a phone each paragraph, heading, list item or
 * picture is edited as one block, with light marks in the text: **bold**, *italic*, [words](https://link).
 * A block that wasn't changed is saved exactly as it was, and anything a phone can't edit (a table, a video) is kept.
 */
export type BlockKind = 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'number' | 'quote' | 'image' | 'fixed';
export interface EditBlock {
  id: string;
  kind: BlockKind;
  /** For a picture its address. */
  text: string;
  /** The stored form, used again while kind and text are as they were. */
  was?: { kind: BlockKind; text: string; node: DocNode };
}
export interface DocNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type?: string; attrs?: Record<string, unknown> }[];
  content?: DocNode[];
}

let last = 0;
const newId = () => `b${++last}`;
export const newBlock = (kind: BlockKind = 'text', text = ''): EditBlock => ({ id: newId(), kind, text });

const PLAIN = new Set(['bold', 'italic', 'link']);
/** Whether changing this block's text would lose something, such as a colour. */
export const hasExtraFormatting = (block: EditBlock): boolean => {
  const extra = (n: DocNode): boolean => !!n.marks?.some((m) => !PLAIN.has(m.type ?? '')) || !!n.content?.some(extra);
  return !!block.was && block.kind !== 'fixed' && block.kind !== 'image' && extra(block.was.node);
};

const escape = (text: string) => text.replace(/[\\*[\]]/g, '\\$&');
function toMarks(node: DocNode): string {
  if (node.type === 'hardBreak') return '\n';
  if (node.type !== 'text') return (node.content ?? []).map(toMarks).join('');
  const text = node.text ?? '';
  // Marks have to touch the words: "** a**" would not read as bold.
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  if (!core) return text;
  const has = (name: string) => node.marks?.find((m) => m.type === name);
  let out = escape(core);
  if (has('italic')) out = `*${out}*`;
  if (has('bold')) out = `**${out}**`;
  const href = has('link')?.attrs?.href;
  if (typeof href === 'string') out = `[${out}](${href})`;
  return before + out + after;
}

export function fromMarks(text: string): DocNode[] {
  const out: DocNode[] = [];
  let plain = '';
  const push = (value: string, marks: NonNullable<DocNode['marks']>) => {
    value.split('\n').forEach((line, i) => {
      if (i) out.push({ type: 'hardBreak' });
      if (line) out.push({ type: 'text', text: line, ...(marks.length ? { marks } : {}) });
    });
  };
  const read = (source: string, marks: NonNullable<DocNode['marks']>) => {
    const flush = () => {
      if (plain) push(plain, marks);
      plain = '';
    };
    let rest = source;
    while (rest) {
      const escaped = /^\\([\\*[\]])/.exec(rest);
      if (escaped) {
        plain += escaped[1];
        rest = rest.slice(2);
        continue;
      }
      const inner = '((?:\\\\[\\s\\S]|[^\\\\])+?)';
      const found = ([
        ['bold', new RegExp(`^\\*\\*(?=\\S)${inner}(?<=\\S)\\*\\*(?!\\*)`)],
        ['italic', new RegExp(`^\\*(?=[^\\s*])${inner}(?<=[^\\s])\\*(?!\\*)`)],
        ['link', new RegExp(`^\\[${inner}\\]\\(((?:https?:|mailto:|tel:)[^\\s)]*)\\)`, 'i')],
      ] as const).map(([type, pattern]) => ({ type, match: marks.some((m) => m.type === type) ? null : pattern.exec(rest) })).find((f) => f.match);
      if (found?.match) {
        flush();
        read(found.match[1], [...marks, found.type === 'link' ? { type: 'link', attrs: { href: found.match[2] } } : { type: found.type }]);
        rest = rest.slice(found.match[0].length);
      } else {
        plain += rest[0];
        rest = rest.slice(1);
      }
    }
    flush();
  };
  read(text, []);
  return out;
}

const inlineOnly = (node: DocNode) => (node.content ?? []).every((n) => n.type === 'text' || n.type === 'hardBreak');

function known(kind: BlockKind, text: string, node: DocNode): EditBlock {
  return { id: newId(), kind, text, was: { kind, text, node } };
}

function readNode(node: DocNode): EditBlock[] {
  if (node.type === 'paragraph' && inlineOnly(node)) return [known('text', toMarks(node), node)];
  if (node.type === 'heading' && inlineOnly(node)) {
    const level = Number(node.attrs?.level);
    if (level >= 1 && level <= 3) return [known(`h${level}` as BlockKind, toMarks(node), node)];
  }
  if (node.type === 'blockquote' && node.content?.length === 1 && node.content[0].type === 'paragraph' && inlineOnly(node.content[0])) return [known('quote', toMarks(node.content[0]), node)];
  if (node.type === 'image' && typeof node.attrs?.src === 'string') return [known('image', node.attrs.src, node)];
  if (node.type === 'bulletList' || (node.type === 'orderedList' && Number(node.attrs?.start ?? 1) === 1)) {
    const items = node.content ?? [];
    const simple = items.every((i) => i.type === 'listItem' && i.content?.length === 1 && i.content[0].type === 'paragraph' && inlineOnly(i.content[0]));
    if (simple) return items.map((i) => known(node.type === 'bulletList' ? 'bullet' : 'number', toMarks(i), i));
  }
  return [known('fixed', '', node)];
}

function parse(value: unknown): DocNode | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return (value as DocNode).type === 'doc' ? (value as DocNode) : null;
  if (typeof value !== 'string' || !value.trim().startsWith('{')) return null;
  try {
    return parse(JSON.parse(value));
  } catch {
    return null;
  }
}

/** Reads a stored text; older tours have HTML or plain lines instead of a document. */
export function openDoc(value: unknown): EditBlock[] {
  const doc = parse(value);
  if (doc) return (doc.content ?? []).flatMap(readNode);
  return toBlocks(value).map((b): EditBlock => {
    if (b.type === 'image') return newBlock('image', b.src);
    const kind = ({ paragraph: 'text', heading: 'h2', quote: 'quote', item: 'bullet' } as const)[b.type];
    return newBlock(kind, b.spans.map((s) => toMarks({ type: 'text', text: s.text, marks: [s.bold && { type: 'bold' }, s.italic && { type: 'italic' }, s.href && { type: 'link', attrs: { href: s.href } }].filter((m) => !!m) })).join(''));
  });
}

function writeNode(block: EditBlock): DocNode {
  if (block.was && block.was.kind === block.kind && block.was.text === block.text) return block.was.node;
  const content = fromMarks(block.text);
  const paragraph: DocNode = { type: 'paragraph', ...(content.length ? { content } : {}) };
  switch (block.kind) {
    case 'h1':
    case 'h2':
    case 'h3':
      return { type: 'heading', attrs: { level: Number(block.kind[1]) }, ...(content.length ? { content } : {}) };
    case 'quote':
      return { type: 'blockquote', content: [paragraph] };
    case 'bullet':
    case 'number':
      return { type: 'listItem', content: [paragraph] };
    case 'image':
      return { type: 'image', attrs: { src: block.text } };
    default:
      return paragraph;
  }
}

/** The document to store. */
export function closeDoc(blocks: EditBlock[]): DocNode {
  const content: DocNode[] = [];
  let list: BlockKind | null = null;
  for (const block of blocks) {
    const node = writeNode(block);
    if (block.kind === 'bullet' || block.kind === 'number') {
      if (list !== block.kind) content.push({ type: block.kind === 'bullet' ? 'bulletList' : 'orderedList', content: [] });
      content[content.length - 1].content!.push(node);
      list = block.kind;
    } else {
      content.push(node);
      list = null;
    }
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

export const isBlank = (blocks: EditBlock[]) => blocks.every((b) => b.kind !== 'image' && b.kind !== 'fixed' && !b.text.trim());

/** Typing or pasting a new line starts a new block. Returns the blocks that replace the edited one. */
export function typed(block: EditBlock, next: string): EditBlock[] {
  let start = 0;
  while (start < block.text.length && start < next.length && block.text[start] === next[start]) start++;
  let end = 0;
  while (end < block.text.length - start && end < next.length - start && block.text[block.text.length - 1 - end] === next[next.length - 1 - end]) end++;
  const added = next.slice(start, next.length - end);
  if (!added.includes('\n')) return [{ ...block, text: next }];
  const [first, ...rest] = added.split('\n');
  // Return on an empty list item ends the list.
  if (!block.text && (block.kind === 'bullet' || block.kind === 'number') && !added.trim()) return [{ ...block, kind: 'text' }];
  const follows: BlockKind = block.kind === 'bullet' || block.kind === 'number' ? block.kind : 'text';
  return [
    { ...block, text: next.slice(0, start) + first },
    ...rest.map((line, i) => newBlock(follows, line + (i === rest.length - 1 ? next.slice(next.length - end) : ''))),
  ];
}

/** Written-out Markdown as blocks. The first line keeps the kind of the block it replaces, unless it says otherwise. */
export function openLines(text: string, into?: EditBlock): EditBlock[] {
  return text.split(/\n+/).filter((l) => l.trim()).map((line, i) => {
    const [, sign = '', words] = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s)?(.*)$/.exec(line)!;
    const kind: BlockKind = sign.startsWith('#') ? (`h${Math.min(3, sign.trim().length)}` as BlockKind) : sign.startsWith('>') ? 'quote' : /^\d/.test(sign) ? 'number' : sign ? 'bullet' : 'text';
    return i === 0 && into ? { ...into, kind: sign ? kind : into.kind, text: words } : newBlock(kind, words);
  });
}
