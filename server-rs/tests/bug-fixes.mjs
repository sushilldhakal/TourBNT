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
  'a guide asked twice for the same time can accept one, and only one': async () => {
    const day = sql("select current_date + 40");
    sql(`insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status) values ('fix-guide', '${other}', 'guide', 'Fix guide', 'fix-guide', true, 'approved');
      insert into tour_itinerary_partners (id, tour_id, day_id, role, business_partner_id, name) select 'fix-link', tour_id, 'fix-day', 'guide', 'fix-guide', 'Fix guide' from tour_itinerary_partners limit 1;
      insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, service_time, service_end_time, headcount, units_requested, status, respond_by_at)
        select 'fix-ask-' || n, tour_id, id, 'fix-guide', 'guide', '${day}', '0' || n || ':00', '17:00', 2, 2, 'pending', now() + interval '1 day' from tour_itinerary_partners, generate_series(8, 9) n where id = 'fix-link'`);
    const confirm = async (id) => (await call(other, 'PATCH', `/business-partners/fix-guide/requests/${id}`, { action: 'confirm', units: 2 })).status;
    assert.deepEqual([await confirm('fix-ask-8'), await confirm('fix-ask-9')], [200, 400]);
  },
  'replacing a supplier asks the new one for coming dates the old one turned down': async () => {
    sql(`insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status) values ('fix-guide-2', '${other}', 'guide', 'Second guide', 'fix-guide-2', true, 'approved');
      update itinerary_partner_requests set status = 'declined' where id = 'fix-ask-9';
      insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, headcount, units_requested, status)
        select 'fix-ask-old', tour_id, id, 'fix-guide', 'guide', current_date - 3, 2, 2, 'expired' from tour_itinerary_partners where id = 'fix-link'`);
    const tour = sql("select tour_id from tour_itinerary_partners where id = 'fix-link'");
    assert.equal((await call(admin, 'PATCH', `/tours/${tour}/itinerary-partners/fix-link/replace`, { businessPartnerId: 'fix-guide-2', name: 'Second guide' })).status, 200);
    const asked = sql("select id, business_partner_id, status from itinerary_partner_requests where id like 'fix-ask-%' order by id");
    assert.equal(asked, 'fix-ask-8|fix-guide|confirmed\nfix-ask-9|fix-guide-2|pending\nfix-ask-old|fix-guide|expired');
  },
  'sellers edit only their own destinations, and admins switch any on or off': async () => {
    sql(`insert into global_destinations (id, name, description, country, created_by, is_approved, is_active, approval_status) values ('fix-place', 'Fix place', 'Text', 'Nepal', '${seller}', true, true, 'approved')`);
    const edit = async (as) => (await call(as, 'PATCH', '/global/destinations/fix-place', { name: 'Fix place', description: 'New', country: 'Nepal' })).status;
    assert.deepEqual([await edit(other), await edit(buyer), await edit(seller)], [403, 403, 200]);
    assert.equal(sql("select approval_status from global_destinations where id = 'fix-place'"), 'pending');
    const { status, data } = await call(admin, 'PATCH', '/global/destinations/fix-place/toggle-active');
    assert.deepEqual([status, data.isActive], [200, false]);
  },
  'a business that changes its name keeps its requests when the tour is saved': async () => {
    const asked = () => sql("select count(*) from itinerary_partner_requests where tour_itinerary_partner_id = 'cmp-link-stay'");
    const before = asked();
    sql("update business_partners set name = 'Lake Lodge and Spa' where id = 'cmp-lodge'");
    const { data } = await call(null, 'GET', '/tours/cmp-trip');
    const { itinerary } = data.tour ?? data;
    assert.equal(itinerary[0].partners[0].name, 'Lake Lodge and Spa');
    assert.equal((await call(seller, 'PATCH', '/tours/cmp-trip', { itinerary })).status, 200);
    assert.deepEqual([before > 0, asked()], [true, before]);
  },
};
for (const [name, check] of Object.entries(checks)) {
  try { await check(); console.log(`ok   ${name}`); } catch (error) { process.exitCode = 1; console.log(`FAIL ${name}: ${error.message}`); }
}
