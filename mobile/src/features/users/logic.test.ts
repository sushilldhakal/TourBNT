import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkConversation } from '@/api/work/messages';
import { chatName, inBox } from '../chat/logic';
import { addTags, fileSize } from '../gallery/logic';
import { factText, fieldName, fromSeller, readDocuments, splitEmails, userTitle } from './logic';

test('field names read like words', () => {
  assert.equal(fieldName('priceFromUSD'), 'Price from USD');
  assert.equal(fieldName('tax_certificate'), 'Tax certificate');
  assert.equal(fieldName('idVerification'), 'ID verification');
  assert.equal(factText(['Spa', 'Gym']), 'Spa, Gym');
  assert.equal(factText({ open: '09:00', closeTime: '21:00' }), 'Open 09:00, Close time 21:00');
  assert.equal(factText(false), 'No');
});

test('seller documents are read in both stored shapes', () => {
  assert.deepEqual(readDocuments([{ type: 'business_license', url: 'https://x/a.pdf' }, { type: 'none' }]), [{ label: 'Business license', name: undefined, url: 'https://x/a.pdf' }]);
  assert.deepEqual(readDocuments({ taxRegistration: [{ secure_url: 'https://x/t.png', original_filename: 't.png' }], idVerification: [] }), [{ label: 'Tax registration', name: 't.png', url: 'https://x/t.png' }]);
  assert.deepEqual(readDocuments(null), []);
});

test('a seller application knows its status', () => {
  const base = { id: '1', name: 'Asha', email: 'a@b.co', phone: '1', createdAt: '2027-01-01T00:00:00Z' };
  assert.equal(fromSeller({ ...base, sellerInfo: { companyName: 'Treks' } }).status, 'pending');
  assert.equal(fromSeller({ ...base, sellerInfo: { rejectedAt: 'x' } }).status, 'rejected');
  assert.equal(fromSeller({ ...base, sellerInfo: { isApproved: true, rejectionReason: 'old' } }).status, 'approved');
});

test('businesses go by their business name, people by their own', () => {
  assert.equal(userTitle({ role: 'hotel', name: 'Asha', businessName: 'Inn' }), 'Inn');
  assert.equal(userTitle({ role: 'guide', name: 'Asha', businessName: 'Asha Guiding' }), 'Asha');
});

test('a pasted list becomes addresses', () => {
  assert.deepEqual(splitEmails('A@b.co, a@b.co;\nbad  c@d.org', (e) => e.includes('@')), { good: ['a@b.co', 'c@d.org'], bad: ['bad'] });
});

test('tags and sizes', () => {
  assert.deepEqual(addTags(['Trek'], 'trek, nepal,'), ['Trek', 'nepal']);
  assert.equal(fileSize(48437), '47 KB');
  assert.equal(fileSize(5 * 1024 * 1024), '5 MB');
});

test('conversations: names and boxes', () => {
  const c = { id: '1', type: 'direct', subject: 'Hello', status: 'open', createdAt: '', fromUserId: { id: 'me', name: 'Me' } } as WorkConversation;
  assert.equal(chatName(c, 'me'), 'Hello');
  assert.equal(chatName(c, 'you'), 'Me');
  assert.equal(inBox({ ...c, isArchived: true, unreadCount: 2 }, 'unread'), false);
  assert.equal(inBox({ ...c, type: 'group' }, 'groups'), true);
});
