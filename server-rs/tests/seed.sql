-- Rows that exercise the awkward parts of the tour and home replies. For a throwaway database only:
-- every id starts with "cmp-" and the script can be run again.
begin;
delete from conversations where id like 'cmp-%' or from_user_id like 'cmp-%' or tour_id like 'cmp-%';
delete from bookings where id like 'cmp-%' or tour_id like 'cmp-%';
delete from notifications where recipient_id like 'cmp-%' or sender_id like 'cmp-%';
delete from itinerary_partner_requests where tour_id like 'cmp-%';
delete from tours where id like 'cmp-%' or id = '11111111-1111-4111-8111-111111111111';
delete from posts where id like 'cmp-%' or author_id like 'cmp-%';
delete from subscribers where id like 'cmp-%';
delete from business_partners where id like 'cmp-%';
delete from facts where id like 'cmp-%';
delete from global_categories where id like 'cmp-%';
delete from global_destinations where id like 'cmp-%';
delete from users where id like 'cmp-%';

insert into users (id, name, email, password, role, created_at) values
  ('cmp-user', 'Compare "Seller" é😀', 'compare@example.test', 'x', 'seller', '2026-10-01'),
  ('cmp-admin', 'Compare Admin', 'compare-admin@example.test', 'x', 'admin', '2026-10-02'),
  ('cmp-other', 'Other Seller', 'compare-other@example.test', 'x', 'seller', '2026-10-03'),
  ('cmp-buyer', 'Compare Buyer', 'compare-buyer@example.test', 'x', 'user', '2026-10-04');
insert into global_destinations (id, name, description, country, created_by, is_approved, is_active, approval_status, popularity)
  values ('cmp-dest', 'Pokhara', 'Lakes', 'Nepal', 'cmp-user', true, true, 'approved', 7);
insert into global_categories (id, name, description, slug, created_by, is_approved, approval_status, usage_count)
  values ('cmp-cat', 'Trekking', 'Walks', 'cmp-trekking', 'cmp-user', true, 'approved', 3),
         ('cmp-cat-hidden', 'Hidden', 'Not approved', 'cmp-hidden', 'cmp-user', false, 'pending', 9);
insert into faqs (id, user_id, question, answer) values ('cmp-faq', 'cmp-user', 'Is it cold?', 'Yes');
insert into notifications (id, recipient_id, sender_id, type, title, message, created_at) values
  ('cmp-note-1', 'cmp-user', 'cmp-admin', 'general', 'Hello', 'First', '2026-12-01'),
  ('cmp-note-2', 'cmp-user', null, 'general', 'Hello again', 'Second', '2026-12-02');
insert into subscribers (id, email, unsubscribe_token, unsubscribed_at, created_at) values
  ('cmp-sub-1', 'on@example.test', 'cmp-token-aaaaaaaaaaaaaaaa', null, '2026-12-01'),
  ('cmp-sub-2', 'left@example.test', 'cmp-token-bbbbbbbbbbbbbbbb', '2026-12-02', '2026-12-02');
insert into facts (id, user_id, name, field_type, icon) values ('cmp-fact', 'cmp-user', 'Season (live)', 'Multi Select', null);
insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status, average_rating, approved_review_count)
  values ('cmp-hotel', 'cmp-user', 'hotel', 'Live Lodge', 'cmp-live-lodge', true, 'approved', 4.5, 2),
         ('cmp-hotel-pending', 'cmp-user', 'hotel', 'Pending Lodge', 'cmp-pending-lodge', false, 'pending', 4, 1);

insert into tours (id, title, code, description, excerpt, outline, tour_status, destination_id, price, sale_enabled, sale_price,
    average_rating, review_count, is_special_offer, discount, tour_dates, price_lock_date, pricing_options, itinerary, facts, created_at)
values
 ('11111111-1111-4111-8111-111111111111', 'Annapurna 100% "Base_Camp" 😀', 'CMP1',
  '{"type":"doc","content":[{"type":"text","text":"Walk to the \"sanctuary\"\nand back"},{"type":"text","text":"caf\u00e9"}]}',
  null, 'outline-only-word', 'Published', 'cmp-dest', 1299.5, true, 999.99, 4.25, 4, true,
  '{"discountEnabled": true, "percentage": 10.0, "nested": [1.50, 2.0, 1e2]}',
  '{"departures": [{"id": "d1", "dateRange": {"from": "2027-03-01T00:00:00.000Z", "to": "2027-03-10T00:00:00.000Z"}}, {"dateRange": {"from": "", "to": null}}]}',
  null, '[{"id": "p1", "price": 100.0, "name": "Std"}]',
  '[{"id": "day1", "title": "Arrive", "partners": [
      {"role": "accommodation", "name": "Old name", "businessPartnerId": "cmp-hotel", "notes": "n"},
      {"role": "accommodation", "name": "Saved name", "businessPartnerId": "cmp-hotel-pending"},
      {"role": "guide", "name": "Gone", "businessPartnerId": "missing"},
      {"role": "meals", "name": "Plain", "businessPartnerId": ""}]},
    {"id": "day2", "title": "No partners"}, {"id": "day3", "partners": null}]',
  '[{"factId": "cmp-fact", "title": "Old", "value": [{"label": "Spring", "value": "spring"}, {"label": "Autumn", "value": "autumn"}]},
    {"factId": "missing", "title": "Kept", "value": ["a", "b"]}, {"title": "No id", "value": 2.0}]',
  '2026-12-20 10:00:00.123456+00'),
 ('cmp-range', 'Range tour', 'CMP2', '<p>Hello <b>there</b> &amp; more</p>', '<p>Short  text</p>', null, 'Published', 'cmp-dest', 50, false, null, 3, 1, false, null,
  '{"departures": [], "defaultDateRange": {"from": "2027-05-01", "to": "2027-05-31"}}', '2030-01-01', '[]', '[]', '[]', '2026-12-20 10:00:00.123+00'),
 ('cmp-locked', 'Locked price', 'CMP3', repeat('Long words here. ', 60), null, null, 'Published', null, null, false, null, 0, 0, false, '{"discountEnabled": false}',
  null, '2020-01-01', null, null, null, '2026-12-19 10:00:00+00'),
 ('cmp-draft', 'Secret draft', 'CMP4', 'draft', null, null, 'Draft', null, 1, false, null, 5, 5, true, '{"discountEnabled": true}', null, null, null, null, null, now()),
 ('cmp-archived', 'Old trip', 'CMP5', 'archived', null, null, 'Archived', null, 1, false, null, 5, 5, true, null, null, null, null, null, null, now());
insert into tour_authors (tour_id, user_id) values ('11111111-1111-4111-8111-111111111111', 'cmp-user'), ('cmp-range', 'cmp-user');
insert into tour_categories (tour_id, category_id) values ('11111111-1111-4111-8111-111111111111', 'cmp-cat'), ('cmp-range', 'cmp-cat');
insert into posts (id, title, content, author_id, tags, status, created_at) values
 ('cmp-post', 'News', '{"content":[{"text":"' || repeat('word 😀 ', 60) || '"}]}', 'cmp-user', '["a"]', 'Published', now()),
 ('cmp-post-draft', 'Hidden', '{}', 'cmp-user', null, 'Draft', now());
insert into bookings (id, booking_reference, tour_id, user_id, tour_title, tour_code, contact_name, contact_email, contact_phone, departure_date, status, participants, pricing)
  select 'cmp-book-' || n, 'CMP-' || n, '11111111-1111-4111-8111-111111111111', u, 'T', 'CMP1', 'C', 'c@example.test', '1', d::timestamptz, 'confirmed', '{"adults":1}', '{"totalPrice": 100}'
  from (values (1, 'cmp-buyer', '2026-01-01'), (2, 'cmp-other', '2030-03-01')) as b(n, u, d);
insert into reviews (id, tour_id, user_id, rating, comment, status, created_at) values
  ('cmp-review-1', '11111111-1111-4111-8111-111111111111', 'cmp-admin', 4.5, 'Good 100%', 'approved', '2026-12-01'),
  ('cmp-review-2', '11111111-1111-4111-8111-111111111111', 'cmp-other', 2, 'So so', 'pending', '2026-12-02');
insert into review_replies (id, review_id, user_id, comment) values ('cmp-reply-1', 'cmp-review-1', 'cmp-user', 'Thanks');
insert into business_reviews (id, business_partner_id, user_id, rating, comment, status, created_at) values
  ('cmp-breview-1', 'cmp-hotel', 'cmp-other', 4, 'Nice', 'approved', '2026-12-01'),
  ('cmp-breview-2', 'cmp-hotel', 'cmp-admin', 1, 'Bad', 'pending', '2026-12-02');
update global_categories set metadata = '{"parentCategory": "cmp-cat", "keywords": ["x"]}' where id = 'cmp-cat-hidden';
insert into tour_categories (tour_id, category_id) values ('11111111-1111-4111-8111-111111111111', 'cmp-cat') on conflict do nothing;
insert into global_categories (id, name, description, slug, created_by, is_approved, approval_status, submitted_at, created_at)
  values ('cmp-cat-2', 'Rafting', 'Water', 'cmp-rafting', 'cmp-other', true, 'approved', '2026-11-01', '2026-11-01'),
         ('cmp-cat-3', 'Free', 'Unused', 'cmp-free', 'cmp-admin', true, 'approved', '2026-11-02', '2026-11-02');
insert into global_destinations (id, name, description, country, city, created_by, is_approved, is_active, approval_status, submitted_at, created_at)
  values ('cmp-dest-2', 'Lukla', 'Airport', 'Nepal', 'Lukla', 'cmp-other', true, true, 'approved', '2026-11-01', '2026-11-01'),
         ('cmp-dest-3', 'Waiting', 'Not yet', 'Nepal', null, 'cmp-user', false, true, 'pending', '2026-11-02', '2026-11-02'),
         ('cmp-dest-4', 'Free', 'Unused', 'India', null, 'cmp-admin', true, true, 'approved', '2026-11-03', '2026-11-03');
update users set seller_info = '{"companyName": "Cmp", "category": [{"categoryId": "cmp-cat", "categoryName": "Trekking", "isActive": true, "approvalStatus": "approved"}, {"categoryId": "cmp-cat", "categoryName": "Twice"}, {"categoryId": "gone"}],
  "destination": [{"destinationId": "cmp-dest-3", "destinationName": "Waiting", "isActive": false, "approvalStatus": "pending", "addedAt": "2026-11-02T00:00:00.000Z"}]}' where id = 'cmp-user';
insert into seller_destination_preferences (id, seller_id, destination_id, sort_order) values ('cmp-pref-1', 'cmp-user', 'cmp-dest-2', 2), ('cmp-pref-2', 'cmp-user', 'cmp-dest', 1);
insert into seller_category_preferences (id, seller_id, category_id, is_favorite) values ('cmp-pref-3', 'cmp-user', 'cmp-cat', true);
insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status, destination_id, details, created_at, submitted_at) values
  ('cmp-lodge', 'cmp-other', 'hotel', 'Lake Lodge', 'cmp-lake-lodge', true, 'approved', 'cmp-dest', '{"latitude": 28.21, "longitude": 83.96}', '2026-11-01', '2026-11-01'),
  ('cmp-inn', 'cmp-other', 'guesthouse', 'Lake Inn', 'cmp-lake-inn', true, 'approved', 'cmp-dest', null, '2026-11-02', '2026-11-02'),
  ('cmp-guide', 'cmp-other', 'guide', 'Pema Guide', 'cmp-pema', true, 'approved', null, null, '2026-11-03', '2026-11-03'),
  ('cmp-guide-2', 'cmp-buyer', 'guide', 'Dawa Guide', 'cmp-dawa', true, 'approved', null, null, '2026-11-04', '2026-11-04'),
  ('cmp-bus', 'cmp-other', 'transport', 'Bus Co', 'cmp-bus', true, 'approved', null, null, '2026-11-05', '2026-11-05'),
  ('cmp-apply', 'cmp-buyer', 'restaurant', 'Momo House', 'cmp-momo', false, 'pending', null, null, '2026-11-06', '2026-11-06');
insert into business_documents (id, business_partner_id, doc_type, url, public_id, original_filename) values ('cmp-doc', 'cmp-apply', 'other', 'https://files.test/a.pdf', 'admin/a.pdf', 'a.pdf');
insert into business_partner_capacity (business_partner_id, unit_label, default_daily_capacity) values ('cmp-lodge', 'room', 10), ('cmp-bus', 'seat', 20), ('cmp-guide', 'slot', 8);
insert into business_partner_capacity_overrides (id, business_partner_id, date, capacity) values ('cmp-over', 'cmp-lodge', '2027-06-02', 3);
insert into business_partner_unit_types (id, business_partner_id, name, total_units, sort_order) values ('cmp-unit', 'cmp-lodge', 'Deluxe', 5, 1), ('cmp-unit-2', 'cmp-lodge', 'Twin', 4, 2);
insert into business_partner_unit_type_blocks (id, unit_type_id, date, channel, blocked_count) values ('cmp-block', 'cmp-unit', '2027-06-01', 'direct', 2);
insert into business_partner_availability_blocks (id, business_partner_id, date, start_time, end_time) values ('cmp-busy', 'cmp-guide', '2027-06-01', '13:00', '15:00');
update global_destinations set latitude = 28.2096, longitude = 83.9856 where id = 'cmp-dest';
update global_destinations set latitude = 27.6869, longitude = 86.7297 where id = 'cmp-dest-2';
update users set seller_info = seller_info || '{"isApproved": true, "businessDescription": "Treks", "phone": "", "businessAddress": {"city": "Pokhara", "country": "Nepal"}}' where id = 'cmp-user';
insert into tours (id, title, code, description, tour_status, destination_id, price, max_size, tour_dates, itinerary, created_at) values
 ('cmp-trip', 'Lake trip', 'CMP6', 'Lakes and hills', 'Published', 'cmp-dest', 100, 6,
  '{"scheduleType": "multiple", "departures": [{"id": "a", "dateRange": {"from": "2027-06-01T00:00:00.000Z", "to": "2027-06-03T00:00:00.000Z"}, "capacity": 4}, {"id": "b", "dateRange": {"from": "2027-07-01T00:00:00.000Z", "to": "2027-07-03T00:00:00.000Z"}}]}',
  '[{"id": "d1", "day": "Day 1", "title": "Arrive", "destination": "Pokhara", "partners": [{"role": "accommodation", "name": "Lake Lodge", "businessPartnerId": "cmp-lodge", "unitsRequested": 2},
      {"role": "guide", "name": "Pema Guide", "businessPartnerId": "cmp-guide", "time": "09:00", "endTime": "12:00"}, {"role": "meals", "name": "Any cafe"}]},
    {"id": "d2", "day": "Day 2", "title": "Walk", "destination": "", "partners": [{"role": "guide", "name": "Open for any guide", "openForAll": true, "time": "08:00", "endTime": "10:00"}, {"role": "transport", "name": "Bus Co", "businessPartnerId": "cmp-bus"}]},
    {"id": "d3", "day": "Day 3", "title": "Fly", "destination": "Lukla", "partners": []}]', '2026-11-10'),
 ('cmp-flex', 'Any day trip', 'CMP7', 'Go when you like', 'Published', 'cmp-dest-2', 200, 5, '{"scheduleType": "flexible", "days": 2}',
  '[{"id": "f1", "title": "Stay", "partners": [{"role": "accommodation", "name": "Lake Lodge", "businessPartnerId": "cmp-lodge", "unitTypeId": "cmp-unit"}]}]', '2026-11-11');
insert into tour_authors (tour_id, user_id) values ('cmp-trip', 'cmp-user'), ('cmp-flex', 'cmp-user');
insert into tour_itinerary_partners (id, tour_id, day_id, role, business_partner_id, name, open_for_all, units_requested, unit_type_id, sort_order) values
 ('cmp-link-stay', 'cmp-trip', 'd1', 'accommodation', 'cmp-lodge', 'Lake Lodge', false, 2, null, 0), ('cmp-link-guide', 'cmp-trip', 'd1', 'guide', 'cmp-guide', 'Pema Guide', false, null, null, 1),
 ('cmp-link-meal', 'cmp-trip', 'd1', 'meals', null, 'Any cafe', false, null, null, 2), ('cmp-link-open', 'cmp-trip', 'd2', 'guide', null, 'Open for any guide', true, null, null, 0),
 ('cmp-link-bus', 'cmp-trip', 'd2', 'transport', 'cmp-bus', 'Bus Co', false, null, null, 1), ('cmp-link-flex', 'cmp-flex', 'f1', 'accommodation', 'cmp-lodge', 'Lake Lodge', false, null, 'cmp-unit', 0);
insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, service_time, service_end_time, headcount, units_requested, status, capacity_confirmed, source_departure_date, respond_by_at, hold_expires_at, created_at) values
 ('cmp-req-1', 'cmp-trip', 'cmp-link-stay', 'cmp-lodge', 'accommodation', '2027-06-01', null, null, 4, 2, 'pending', null, '2027-06-01', '2027-01-20', null, '2026-12-01'),
 ('cmp-req-2', 'cmp-trip', 'cmp-link-stay', 'cmp-lodge', 'accommodation', '2027-07-01', null, null, 6, 2, 'confirmed', 2, '2027-07-01', null, null, '2026-12-01'),
 ('cmp-req-3', 'cmp-trip', 'cmp-link-guide', 'cmp-guide', 'guide', '2027-06-01', '09:00', '12:00', 4, 4, 'pending', null, '2027-06-01', '2027-01-20', null, '2026-12-01'),
 ('cmp-req-4', 'cmp-trip', 'cmp-link-guide', 'cmp-guide', 'guide', '2027-07-01', '09:00', '12:00', 6, 6, 'declined', null, '2027-07-01', null, null, '2026-12-01'),
 ('cmp-req-5', 'cmp-trip', 'cmp-link-bus', 'cmp-bus', 'transport', '2027-06-02', null, null, 4, 4, 'pending', null, '2027-06-01', '2027-01-20', null, '2026-12-01'),
 ('cmp-req-6', 'cmp-trip', 'cmp-link-bus', 'cmp-bus', 'transport', '2027-07-02', null, null, 6, 6, 'expired', null, '2027-07-01', null, null, '2026-12-01');
insert into bookings (id, booking_reference, tour_id, user_id, tour_title, tour_code, contact_name, contact_email, contact_phone, departure_date, status, participants, pricing, payment_status, paid_amount, seller_id, commission_rate, commission_amount, seller_earning, created_at) values
  ('cmp-book-3', 'CMP-3', 'cmp-trip', 'cmp-buyer', 'Lake trip', 'CMP6', 'Bee', 'b@example.test', '1', '2027-06-01', 'confirmed', '{"adults": 1, "children": 1, "infants": 1}', '{"basePrice": 100, "adultPrice": 100, "childPrice": 50, "infantPrice": 0, "totalPrice": 150, "currency": "USD", "amountDueNow": 150, "amountDueLater": 0}', 'paid', 150, 'cmp-user', 10, 15, 135, '2026-12-03'),
  ('cmp-book-4', 'CMP-4', 'cmp-trip', null, 'Lake trip', 'CMP6', 'Gus', 'g@example.test', '2', '2027-06-01', 'pending', '{"adults": 1, "children": 0, "infants": 0}', '{"basePrice": 100, "adultPrice": 100, "childPrice": 50, "infantPrice": 0, "totalPrice": 100, "currency": "USD", "amountDueNow": 20, "amountDueLater": 80, "depositPercentage": 20}', 'partial', 20, 'cmp-user', 10, 10, 90, '2026-12-04'),
  ('cmp-book-5', 'CMP-5', 'cmp-trip', 'cmp-other', 'Lake trip', 'CMP6', 'Cee', 'c@example.test', '3', '2027-07-01', 'cancelled', '{"adults": 2, "children": 0, "infants": 0}', '{"totalPrice": 200, "currency": "USD"}', 'unpaid', 0, 'cmp-user', 10, 20, 180, '2026-12-05'),
  ('cmp-book-6', 'CMP-6', 'cmp-flex', 'cmp-buyer', 'Any day trip', 'CMP7', 'Bee', 'b@example.test', '1', '2027-06-03', 'pending', '{"adults": 2, "children": 0, "infants": 0}', '{"totalPrice": 400, "currency": "USD"}', 'unpaid', 0, 'cmp-user', null, 0, 0, '2026-12-06'),
  ('cmp-book-7', 'CMP-7', 'cmp-trip', 'cmp-buyer', 'Lake trip', 'CMP6', 'Bee', 'b@example.test', '1', '2026-05-01', 'completed', '{"adults": 2, "children": 0, "infants": 0}', '{"basePrice": 100, "adultPrice": 100, "totalPrice": 200, "currency": "USD"}', 'paid', 200, 'cmp-user', 10, 20, 180, '2026-04-01');
insert into advertisements (id, business_partner_id, title, description, image_url, cta_label, cta_url, placement_slot, campaign_status, start_date, end_date, is_approved, approval_status, impression_count, click_count, is_paid, billing_model, duration_months, view_quota, price_amount, submitted_at, created_at) values
  ('cmp-ad', 'cmp-lodge', 'Stay by the lake', 'Rooms', 'https://files.test/ad.png', 'Book', 'https://lodge.test/', 'tour_sidebar', 'active', '2026-12-01', '2029-06-01', true, 'approved', 40, 3, true, 'monthly', 3, null, 15000, '2026-12-01', '2026-12-01'),
  ('cmp-ad-views', 'cmp-bus', 'Ride with us', null, null, null, 'https://bus.test/', 'search_results', 'active', '2026-12-01', '2029-06-01', true, 'approved', 98, 0, true, 'per_view', 1, 100, 50, '2026-12-02', '2026-12-02'),
  ('cmp-ad-new', 'cmp-guide-2', 'Walk with me', null, null, null, 'https://dawa.test/', 'tour_detail', 'draft', null, null, false, 'pending', 0, 0, false, 'monthly', 2, null, 10000, '2026-12-03', '2026-12-03'),
  ('cmp-ad-old', 'cmp-inn', 'Sleep well', null, null, null, 'https://inn.test/', 'homepage', 'paused', null, null, false, 'rejected', 0, 0, false, 'per_view', 1, 500, 0, '2026-12-04', '2026-12-04'),
  ('cmp-ad-hotel', 'cmp-inn', 'Come in', null, null, null, 'https://inn.test/', 'hotel_page', 'active', '2026-01-01', '2026-02-01', true, 'approved', 5, 1, true, 'monthly', 1, null, 5000, '2026-01-01', '2026-01-01');
insert into ad_category_targets (ad_id, category_id) values ('cmp-ad-views', 'cmp-cat');
insert into ad_destination_targets (ad_id, destination_id) values ('cmp-ad-views', 'cmp-dest'), ('cmp-ad-new', 'cmp-dest-2');
insert into ad_daily_stats (ad_id, date, impressions, clicks) values ('cmp-ad', current_date - 1, 30, 2), ('cmp-ad', current_date - 100, 10, 1);
insert into conversations (id, type, subject, status, from_user_id, guest_name, guest_email, tour_id, assigned_to, last_message_at, created_at, updated_at) values
  ('cmp-talk', 'enquiry', 'Is it steep?', 'open', 'cmp-buyer', null, null, 'cmp-trip', 'cmp-user', '2026-12-05', '2026-12-05', '2026-12-05'),
  ('cmp-guest', 'contact', 'Hello', 'open', null, 'Gus', 'g@example.test', null, null, '2026-12-04', '2026-12-04', '2026-12-04'),
  ('cmp-direct', 'direct', 'A word', 'replied', 'cmp-admin', null, null, null, 'cmp-other', '2026-12-06', '2026-12-06', '2026-12-06');
insert into conversations (id, type, subject, from_user_id, assigned_to, is_broadcast, broadcast_audience, allow_participant_replies, last_message_at, created_at, updated_at) values ('cmp-news', 'broadcast', 'News', 'cmp-admin', 'cmp-admin', true, 'all', false, '2026-12-03', '2026-12-03', '2026-12-03');
insert into conversation_participants (id, conversation_id, user_id, last_read_at) values ('cmp-in-1', 'cmp-talk', 'cmp-user', null), ('cmp-in-2', 'cmp-direct', 'cmp-admin', '2026-12-06'), ('cmp-in-3', 'cmp-direct', 'cmp-other', null), ('cmp-in-4', 'cmp-news', 'cmp-admin', null), ('cmp-in-5', 'cmp-news', 'cmp-buyer', null);
insert into conversation_messages (id, conversation_id, sender_id, role, content, created_at) values ('cmp-say-1', 'cmp-talk', 'cmp-buyer', 'customer', 'How steep?', '2026-12-05'), ('cmp-say-2', 'cmp-guest', null, 'customer', 'Hi there', '2026-12-04'), ('cmp-say-3', 'cmp-direct', 'cmp-admin', 'customer', 'Call me', '2026-12-06'), ('cmp-say-4', 'cmp-news', 'cmp-admin', 'customer', 'We moved', '2026-12-03');
insert into media_assets (id, user_id, kind, url, secure_url, public_id, title, description, uploaded_at) values
  ('cmp-pic', 'cmp-user', 'image', 'https://files.test/p.png', 'https://files.test/p.png', 'tour-media/cmp/p.png', 'Lake', 'Blue', '2026-12-01'), ('cmp-pic-2', 'cmp-other', 'image', 'https://files.test/q.png', 'https://files.test/q.png', 'tour-media/cmp/q.png', 'Hill', null, '2026-12-02'),
  ('cmp-paper', 'cmp-user', 'pdf', 'https://files.test/p.pdf', 'https://files.test/p.pdf', 'tour-media/cmp/p.pdf', null, null, '2026-12-03');
commit;
