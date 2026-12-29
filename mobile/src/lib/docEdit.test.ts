import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeDoc, type DocNode, fromMarks, hasExtraFormatting, openDoc, openLines, typed, newBlock } from './docEdit';

const t = (text: string, ...marks: (string | { type: string; attrs?: Record<string, unknown> })[]): DocNode =>
  ({ type: 'text', text, ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}) });
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });

const full = doc(
  { type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: [t('Day one')] },
  p(t('Bring '), t('warm', 'bold'), t(' and '), t('dry', 'italic'), t(' things: 2 * 3 [ok] '), t('shop', { type: 'link', attrs: { href: 'https://a.example/x', target: '_blank' } }), { type: 'hardBreak' }, t('red', { type: 'textStyle', attrs: { color: 'red' } })),
  { type: 'bulletList', attrs: { tight: true }, content: [{ type: 'listItem', content: [p(t('a'))] }, { type: 'listItem', content: [p(t('b', 'bold'))] }] },
  { type: 'table', content: [] },
  { type: 'image', attrs: { src: 'https://a.example/i.jpg', width: 300 } },
);

test('an unchanged document is saved as it was', () => {
  const saved = closeDoc(openDoc(JSON.stringify(full)));
  assert.deepEqual(saved.content!.filter((n) => n.type !== 'bulletList'), full.content!.filter((n) => n.type !== 'bulletList'));
  assert.deepEqual(saved.content![2].content, full.content![2].content);
});

test('a changed block keeps bold, italic, links and stars', () => {
  const blocks = openDoc(full);
  assert.equal(blocks[1].text, 'Bring **warm** and *dry* things: 2 \\* 3 \\[ok\\] [shop](https://a.example/x)\nred');
  assert.equal(hasExtraFormatting(blocks[1]), true);
  assert.equal(hasExtraFormatting(blocks[0]), false);
  blocks[1] = { ...blocks[1], text: `${blocks[1].text}!` };
  assert.deepEqual(closeDoc(blocks).content![1], p(
    t('Bring '), t('warm', 'bold'), t(' and '), t('dry', 'italic'), t(' things: 2 * 3 [ok] '), t('shop', { type: 'link', attrs: { href: 'https://a.example/x' } }), { type: 'hardBreak' }, t('red!'),
  ));
});

test('marks nest, and loose stars stay stars', () => {
  assert.deepEqual(fromMarks('***both***'), [t('both', 'bold', 'italic')]);
  assert.deepEqual(fromMarks('5 * 4 * 3 and **'), [t('5 * 4 * 3 and **')]);
  assert.deepEqual(fromMarks('[x](javascript:alert(1))'), [t('[x](javascript:alert(1))')]);
});

test('return splits a block and ends an empty list', () => {
  const [a, b] = typed({ ...newBlock('bullet', 'onetwo') }, 'one\ntwo');
  assert.deepEqual([a.text, b.text, b.kind], ['one', 'two', 'bullet']);
  assert.deepEqual(typed(newBlock('bullet', ''), '\n').map((x) => x.kind), ['text']);
  assert.deepEqual(typed(newBlock('h2', 'Title'), 'Title\n').map((x) => x.kind), ['h2', 'text']);
});

test('older HTML and lists of lines open too', () => {
  assert.deepEqual(openDoc('<p>Hi</p><ul><li>a</li></ul>').map((b) => [b.kind, b.text]), [['text', 'Hi'], ['bullet', 'a']]);
  assert.deepEqual(openDoc(['x', 'y']).map((b) => b.kind), ['bullet', 'bullet']);
  assert.deepEqual(closeDoc([]), { type: 'doc', content: [{ type: 'paragraph' }] });
});

test('written-out Markdown becomes blocks', () => {
  const blocks = openLines('## Plan\n\nGo **up**.\n- a\n1. b', newBlock('text', 'old'));
  assert.deepEqual(blocks.map((b) => [b.kind, b.text]), [['h2', 'Plan'], ['text', 'Go **up**.'], ['bullet', 'a'], ['number', 'b']]);
  assert.deepEqual(openLines('New', newBlock('h1', 'Old')).map((b) => b.kind), ['h1']);
});
