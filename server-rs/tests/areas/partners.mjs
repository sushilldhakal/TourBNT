// Supplier requests, open slots and business listings.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const B = '/api/v1/business-partners';
  const T = '/api/v1/tours/cmp-trip';
  const get = (as, ...paths) => paths.map((path) => ({ as, path }));
  const send = (method, as, path, ...bodies) => bodies.map((body) => ({ as, method, path, body }));
  const patch = (...args) => send('PATCH', ...args);
  const post = (...args) => send('POST', ...args);
  const answer = (as, partner, request, ...bodies) => patch(as, `${B}/${partner}/requests/${request}`, ...bodies);
  const enough = 'The road was closed by a landslide near the village and no vehicle could pass for four whole days.';
  const pdf = { name: 'a.pdf', type: 'application/pdf' };
  const everyone = [undefined, buyer, other, seller, admin];
  return [
    ...get(undefined, B, `${B}?type=hotel,guide`, `${B}?q=lake&limit=1`, `${B}?destinationId=cmp-dest`, `${B}?categoryId=cmp-cat`, `${B}?type=nope&page=2`, `${B}/slug/cmp-pema`, `${B}/slug/cmp-momo`, `${B}/slug/none`),
    ...everyone.flatMap((as) => get(as, `${B}/me`, `${B}/pending`, `${B}/application-counts`, `${B}/cmp-lodge`, `${B}/cmp-apply`, `${B}/none`, `${B}/cmp-lodge/tours`, `${B}/cmp-lodge/capacity`, `${B}/cmp-guide-2/capacity`,
      `${B}/cmp-lodge/capacity/overrides`, `${B}/cmp-lodge/capacity/available`, `${B}/cmp-lodge/capacity/available?date=2027-06-01`, `${B}/cmp-lodge/capacity/available?date=2027-06-02`, `${B}/cmp-lodge/capacity/available?date=2027-06-01&unitTypeId=cmp-unit`,
      `${B}/cmp-lodge/requests`, `${B}/cmp-lodge/requests?status=pending`, `${B}/cmp-guide-2/open-slots`, `${B}/cmp-guide/open-slots`, `${B}/cmp-apply/open-slots`, `${B}/cmp-lodge/withdrawal-status`, `${B}/cmp-lodge/unit-types`,
      `${B}/cmp-lodge/unit-types/cmp-unit/inventory`, `${B}/cmp-lodge/unit-types/cmp-unit/inventory?from=2027-05-31&to=2027-06-03`, `${B}/cmp-lodge/unit-types/none/inventory?from=2027-05-31&to=2027-06-03`, `${B}/cmp-lodge/unit-types/cmp-unit/blocks`,
      `${B}/cmp-lodge/unit-types/cmp-unit/blocks?date=2027-06-02`, `${B}/cmp-guide/availability-blocks`, `${B}/cmp-guide/availability-blocks?date=2027-06-01`)),
    ...get(admin, `${B}/pending?status=all&type=guide`, `${B}/pending?status=approved&q=lake&limit=1&page=2`, `${B}/pending?status=rejected`),
    ...everyone.flatMap((as) => get(as, `${T}/logistics-status`, `${T}/open-slots`, '/api/v1/tours/none/logistics-status', `${T}/route-map`, '/api/v1/tours/cmp-flex/route-map', '/api/v1/tours/none/route-map')),
    // Listings
    ...post(undefined, B, {}), ...post(buyer, B, {}, { type: 'hotel' }, { type: 'x', name: 'A' }, { type: 'hotel', name: 'Lake Inn!', address: { city: 'P' }, destinationId: '' }, { type: 'guide', name: '***', details: '{"a":1}' }),
    { as: buyer, method: 'POST', path: B, form: [['type', 'restaurant'], ['name', 'Thali'], ['address', '{"city":"Pokhara"}'], ['idVerification', 'x', pdf], ['other', 'y', pdf], ['other', 'z', pdf]], save: { mine: 'data.id' } },
    ...patch(other, `${B}/{mine}`, { name: 'Mine now' }), ...patch(buyer, `${B}/none`, {}),
    ...patch(buyer, `${B}/{mine}`, { name: 'Thali House', phone: '1', address: '{bad', details: '{"seats":4}', isActive: 'false', destinationId: 'cmp-dest', email: null }, {}),
    { as: buyer, method: 'PATCH', path: `${B}/{mine}`, form: [['isActive', 'true'], ['businessLicense', 'q', pdf]] },
    ...patch(other, `${B}/cmp-inn/targeting`, { destinationIds: ['cmp-dest-2'] }, { destinationIds: ['cmp-dest'], categoryIds: ['cmp-cat'] }), ...patch(buyer, `${B}/cmp-inn/targeting`, {}), ...patch(other, `${B}/cmp-lodge/targeting`, { destinationIds: ['cmp-dest', 'cmp-dest-2'], categoryIds: ['cmp-cat'] }, {}, { categoryIds: [] }),
    ...patch(other, `${B}/cmp-inn`, { destinationId: 'cmp-dest-2' }), ...get(other, `${B}/me`),
    ...[buyer, admin, admin].flatMap((as) => patch(as, `${B}/{mine}/approve`, {})), ...patch(admin, `${B}/none/approve`, {}), ...patch(admin, `${B}/{mine}/reject`, {}, { reason: 'Blurry "papers"' }), ...patch(seller, `${B}/{mine}/reject`, { reason: 'x' }), ...patch(admin, `${B}/none/reject`, { reason: 'x' }),
    { as: other, method: 'DELETE', path: `${B}/{mine}` }, { as: buyer, method: 'DELETE', path: `${B}/{mine}` }, { as: buyer, method: 'DELETE', path: `${B}/{mine}` },
    // Capacity
    ...patch(buyer, `${B}/cmp-lodge/capacity`, { defaultDailyCapacity: 5 }), ...patch(other, `${B}/cmp-lodge/capacity`, { defaultDailyCapacity: -1 }, { defaultDailyCapacity: '5' }, { unitLabel: 'bed' }, { defaultDailyCapacity: 9 }), ...patch(buyer, `${B}/cmp-guide-2/capacity`, { defaultDailyCapacity: 3 }),
    ...send('PUT', other, `${B}/cmp-lodge/capacity/overrides/2027-06-05`, {}, { capacity: 1 }, { capacity: 2 }), ...send('PUT', buyer, `${B}/cmp-lodge/capacity/overrides/2027-06-05`, { capacity: 1 }),
    ...post(other, `${B}/cmp-lodge/unit-types`, {}, { name: ' Suite ', totalUnits: 2, defaultTime: '14:00' }, { name: 'Suite' }, { name: 'Bad', totalUnits: -2 }), ...post(buyer, `${B}/cmp-lodge/unit-types`, { name: 'x' }),
    ...patch(other, `${B}/cmp-lodge/unit-types/cmp-unit-2`, { name: 'Deluxe' }, { totalUnits: 'x' }, { name: ' Twin bed ', description: '', isActive: false }), ...patch(other, `${B}/cmp-lodge/unit-types/none`, {}), ...patch(other, `${B}/cmp-guide/unit-types/cmp-unit`, {}),
    { as: other, method: 'DELETE', path: `${B}/cmp-lodge/unit-types/cmp-unit` }, { as: other, method: 'DELETE', path: `${B}/cmp-lodge/unit-types/cmp-unit-2` }, { as: other, method: 'DELETE', path: `${B}/cmp-lodge/unit-types/cmp-unit-2` },
    ...send('PUT', other, `${B}/cmp-lodge/unit-types/cmp-unit/blocks/2027-06-01`, {}, { channel: 'direct' }, { channel: 'direct', blockedCount: 1, notes: 'VIP' }, { channel: 'private', blockedCount: 4 }), ...get(other, `${B}/cmp-lodge/unit-types/cmp-unit/inventory?from=2027-06-01&to=2027-06-01`),
    ...post(other, `${B}/cmp-guide/availability-blocks`, {}, { date: '2027-06-03', startTime: '10:00', endTime: '09:00' }, { date: '2027-06-03', startTime: '09:00', endTime: '10:00', reason: 'Class' }), { as: other, method: 'DELETE', path: `${B}/cmp-guide/availability-blocks/none` },
    // Requests
    ...answer(other, 'cmp-lodge', 'cmp-req-1', {}, { action: 'hold' }, { action: 'hold', units: 99 }, { action: 'counter' }), ...answer(buyer, 'cmp-lodge', 'cmp-req-1', { action: 'hold', units: 1 }), ...answer(other, 'cmp-lodge', 'none', { action: 'decline' }),
    ...answer(other, 'cmp-lodge', 'cmp-req-1', { action: 'hold', units: '2', notes: 'Holding' }, { action: 'hold', units: 2 }, { action: 'confirm', units: 2 }, { action: 'decline' }),
    ...answer(other, 'cmp-guide', 'cmp-req-3', { action: 'confirm', units: 9 }, { action: 'counter', counterDate: '2027-06-02', counterTime: '10:00', notes: 'Later?' }), ...get(seller, `${T}/logistics-status`),
    ...patch(seller, `${T}/itinerary-requests/cmp-req-3/counter-response`, {}, { accept: true }, { accept: true }), ...patch(buyer, `${T}/itinerary-requests/cmp-req-3/counter-response`, { accept: true }), ...patch(seller, `${T}/itinerary-requests/none/counter-response`, { accept: true }),
    ...answer(other, 'cmp-bus', 'cmp-req-5', { action: 'counter', counterUnits: 3 }), ...patch(seller, `${T}/itinerary-requests/cmp-req-5/counter-response`, { accept: false }),
    ...post(seller, `${T}/itinerary-requests/cmp-req-5/reopen`, {}, {}), ...post(other, `${T}/itinerary-requests/cmp-req-6/reopen`, {}), ...answer(other, 'cmp-bus', 'cmp-req-5', { action: 'counter', counterUnits: 25 }), ...patch(admin, `${T}/itinerary-requests/cmp-req-5/counter-response`, { accept: true }),
    ...post(seller, `${T}/itinerary-partners/cmp-link-stay/request`, {}, { serviceDate: '2027-06-01' }, { serviceDate: '2027-06-09' }), ...post(seller, `${T}/itinerary-partners/cmp-link-meal/request`, { serviceDate: '2027-06-01' }), ...post(seller, `${T}/itinerary-partners/none/request`, { serviceDate: '2027-06-01' }), ...post(buyer, `${T}/itinerary-partners/cmp-link-stay/request`, { serviceDate: '2027-06-08' }),
    ...patch(seller, `${T}/itinerary-partners/cmp-link-bus/replace`, {}, { businessPartnerId: 'cmp-bus', name: 'x' }, { businessPartnerId: 'cmp-guide', name: 'x' }, { businessPartnerId: 'cmp-apply', name: 'x' }), ...patch(seller, `${T}/itinerary-partners/cmp-link-stay/replace`, { businessPartnerId: 'cmp-inn', name: 'Lake Inn' }),
    ...get(seller, `${T}/logistics-status`),
    // Open slots
    ...post(buyer, `${B}/cmp-guide-2/open-slots/cmp-link-open/apply`, {}, { serviceDate: 'x' }, { serviceDate: '2027-06-01' }, { serviceDate: '2027-06-02', unitsOffered: -1 }), { as: buyer, method: 'POST', path: `${B}/cmp-guide-2/open-slots/cmp-link-open/apply`, body: { serviceDate: '2027-06-02', message: ' Hello ', unitsOffered: 2 }, save: { app: 'data.id' } },
    ...post(buyer, `${B}/cmp-guide-2/open-slots/cmp-link-open/apply`, { serviceDate: '2027-06-02' }), ...post(other, `${B}/cmp-guide/open-slots/cmp-link-open/apply`, { serviceDate: '2027-06-02' }, { serviceDate: '2027-07-02' }), ...post(other, `${B}/cmp-lodge/open-slots/cmp-link-open/apply`, { serviceDate: '2027-07-02' }), ...post(buyer, `${B}/cmp-guide-2/open-slots/cmp-link-bus/apply`, { serviceDate: '2027-06-02' }), ...post(buyer, `${B}/cmp-apply/open-slots/cmp-link-open/apply`, { serviceDate: '2027-06-02' }),
    ...get(buyer, `${B}/cmp-guide-2/open-slots`), ...get(seller, `${T}/open-slots`), ...post(buyer, `${T}/open-applications/{app}/select`, {}), ...post(seller, `${T}/open-applications/none/select`, {}), ...post(seller, '/api/v1/tours/cmp-flex/open-applications/{app}/select', {}), ...post(seller, `${T}/open-applications/{app}/select`, {}, {}), ...get(seller, `${T}/open-slots`),
    // Pulling out
    ...post(other, `${B}/cmp-lodge/requests/cmp-req-1/withdraw`, {}, { explanation: enough }), ...post(buyer, `${B}/cmp-lodge/requests/cmp-req-2/withdraw`, { explanation: 'x' }), ...post(other, `${B}/cmp-guide/requests/cmp-req-2/withdraw`, { explanation: 'x' }), ...post(other, `${B}/cmp-lodge/withdrawal-evidence`, {}, { explanation: enough }),
    ...post(other, `${B}/cmp-lodge/requests/cmp-req-2/withdraw`, { explanation: 'Too busy' }, { explanation: 'Too busy' }), ...get(other, `${B}/cmp-lodge/withdrawal-status`), ...post(other, `${B}/cmp-lodge/withdrawal-evidence`, { explanation: 'Sorry' }, { explanation: enough }), ...get(other, `${B}/cmp-lodge/withdrawal-status`), ...get(seller, `${T}/logistics-status`),
  ];
};
