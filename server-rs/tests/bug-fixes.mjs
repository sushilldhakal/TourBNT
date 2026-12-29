// Bugs that both APIs once had, checked against one of them (RUST_URL can be the Node API's address too) on a throwaway database with tests/seed.sql.
//   RUST_URL=... RUST_DB=postgres://... JWT_SECRET=... node tests/bug-fixes.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';

const { RUST_URL, RUST_DB, JWT_SECRET } = process.env;
if (![RUST_URL, RUST_DB].every((url) => url && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname))) {
  throw new Error('RUST_URL and RUST_DB must point at this machine: this changes data');
}
const sql = (text) => execFileSync('psql', [RUST_DB, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', text], { encoding: 'utf8' }).trim();
const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const token = (sub, extra) => {
  const text = `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub, iat: now, exp: now + 600, ...extra })}`;
  return `${text}.${createHmac('sha256', JWT_SECRET).update(text).digest('base64url')}`;
};
const call = async (as, method, path, body) => {
  const headers = { 'Content-Type': 'application/json', ...(as && { Cookie: `token=${token(as)}` }) };
  const response = await fetch(`${RUST_URL}/api/v1${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { ...(await response.json()), status: response.status };
};
const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
const checks = {
  'a booking that is no longer payable leaves the unsent payout': async () => {
    sql(`insert into payouts (id, seller_id, amount, booking_count) values ('fix-pay', '${seller}', 315, 2);
      update bookings set payout_id = 'fix-pay', status = 'completed', payment_status = 'paid' where id in ('cmp-book-3', 'cmp-book-7')`);
    const payout = () => sql("select amount, booking_count from payouts where id = 'fix-pay'");
    assert.equal((await call(admin, 'PATCH', '/bookings/cmp-book-3/payment', { paymentStatus: 'paid' })).status, 200);
    assert.equal(payout(), '315|2');
    assert.equal((await call(admin, 'PATCH', '/bookings/cmp-book-3/payment', { paymentStatus: 'refunded' })).data.payoutId, null);
    assert.equal(payout(), '180|1');
    assert.equal((await call(admin, 'PATCH', '/bookings/cmp-book-7/status', { status: 'cancelled' })).status, 200);
    assert.equal(payout(), '');
  },
  'a rejected business cannot approve itself': async () => {
    const status = () => sql("select approval_status, approval_hold_reason from business_partners where id = 'cmp-bus'");
    const explain = () => call(other, 'POST', '/business-partners/cmp-bus/withdrawal-evidence', { explanation: 'The road was closed by a landslide, so our bus could not reach the village on that day. '.repeat(3) });
    const hold = "approval_hold_reason = 'insufficient_withdrawal_evidence'";
    sql(`update business_partners set approval_status = 'pending', is_approved = false, ${hold} where id = 'cmp-bus'`);
    assert.equal((await call(admin, 'PATCH', '/business-partners/cmp-bus/reject', { reason: 'No licence' })).status, 200);
    assert.equal(status(), 'rejected|');
    sql(`update business_partners set ${hold} where id = 'cmp-bus'`);
    assert.equal((await explain()).status, 400);
    assert.match(status(), /^rejected/);
    sql("update business_partners set approval_status = 'pending' where id = 'cmp-bus'");
    assert.equal((await explain()).status, 200);
    assert.equal(status(), 'approved|');
  },
  'a verification link only works for the address it was sent to': async () => {
    const verify = (email) => call(null, 'POST', '/auth/verify-email', { token: token(buyer, { purpose: 'verify-email', email }) });
    sql(`update users set verified = false where id = '${buyer}'`);
    assert.equal((await verify('old@example.test')).status, 400);
    assert.equal((await verify()).status, 400);
    assert.equal((await verify(sql(`select email from users where id = '${buyer}'`))).status, 200);
  },
  'a long conversation shows its newest messages': async () => {
    sql(`insert into conversations (id, type, subject, from_user_id) select 'fix-chat', type, 'Long', '${buyer}' from conversations limit 1;
      insert into conversation_participants (conversation_id, user_id) values ('fix-chat', '${buyer}') on conflict do nothing;
      insert into conversation_messages (conversation_id, sender_id, role, content, created_at)
        select 'fix-chat', '${buyer}', (select role from conversation_messages limit 1), 'm' || n, now() - interval '1 day' + n * interval '1 second' from generate_series(1, 250) n`);
    const { data } = await call(admin, 'POST', '/conversations/fix-chat/messages', { content: 'newest' });
    assert.equal(data.length, 200);
    assert.deepEqual([data[0].content, data.at(-2).content, data.at(-1).content], ['m52', 'm250', 'newest']);
  },
  'only insiders see a review that is not approved': async () => {
    for (const [as, status] of [[null, 404], [buyer, 404], [other, 200], [seller, 200], [admin, 200]]) {
      assert.equal((await call(as, 'GET', '/reviews/cmp-review-2')).status, status, `as ${as}`);
    }
  },
  'values the database refuses are the sender\'s mistake': async () => {
    assert.equal((await call(buyer, 'PATCH', '/users/me', { name: 'a\0b' })).status, 400);
    for (const day of ['+262000-12-31', '9999-12-31', '-200000-01-01']) {
      const { status } = await call(null, 'GET', `/tours/cmp-flex/availability?date=${encodeURIComponent(day)}`);
      assert.ok(status < 500, `${day}: ${status}`);
    }
  },
  'an admin cannot set a one-letter password, and a wildcard is just a letter': async () => {
    assert.equal((await call(admin, 'PATCH', `/users/${buyer}`, { password: 'x' })).status, 400);
    assert.equal((await call(null, 'GET', '/business-partners?q=%25')).items.length, 0);
    assert.equal((await call(null, 'GET', '/tours/search?keyword=%25')).status, 200);
  },
  'an account with bookings is kept, and says why': async () => {
    assert.equal((await call(admin, 'DELETE', `/users/${buyer}`)).status, 409);
    assert.equal(sql(`select count(*) from users where id = '${buyer}'`), '1');
  },
  'the same category twice counts once': async () => {
    const reply = await call(other, 'PATCH', '/business-partners/cmp-bus/targeting', { categoryIds: ['cmp-cat', 'cmp-cat'] });
    assert.deepEqual([reply.status, reply.data?.categories.length], [200, 1]);
  },
};
for (const [name, check] of Object.entries(checks)) {
  try { await check(); console.log(`ok   ${name}`); } catch (error) { process.exitCode = 1; console.log(`FAIL ${name}: ${error.message}`); }
}
