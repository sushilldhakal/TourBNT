export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const notes = '/api/v1/notifications';
  const subs = '/api/v1/subscribers';
  const promos = '/api/v1/promo-codes';
  const TOUR = '11111111-1111-4111-8111-111111111111';
  const promo = { code: ' summer 10 ', discountType: 'percentage', discountValue: 10 };
  const bad = [
    {}, { ...promo, code: 'a' }, { ...promo, code: 'bad!code' }, { ...promo, discountType: 'x' }, { ...promo, discountValue: 0 }, { ...promo, discountValue: '' }, { ...promo, discountValue: 101 },
    { ...promo, maxUses: 1.5 }, { ...promo, maxUses: 'x' }, { ...promo, startsAt: 'soon' }, { ...promo, startsAt: '2027-02-01', expiresAt: '2027-01-01' }, { ...promo, tourIds: ['nope'] }, { ...promo, minBookingAmount: -1 },
  ];
  return [
    ...['', '?unreadOnly=true', '?limit=1', '?limit=1&page=2'].map((q) => ({ as: seller, path: notes + q })),
    { as: other, method: 'PATCH', path: `${notes}/cmp-note-1/read` }, { as: seller, method: 'PATCH', path: `${notes}/cmp-note-1/read` },
    { as: seller, path: `${notes}?unreadOnly=true` },
    { as: other, method: 'DELETE', path: `${notes}/cmp-note-2` }, { as: seller, method: 'DELETE', path: `${notes}/cmp-note-2` }, { as: seller, method: 'DELETE', path: `${notes}/cmp-note-2` },
    ...[{}, { email: 5 }, { email: 'a@b' }, { email: 'on@example.test' }, { email: ' LEFT@example.test ' }, { email: 'new@example.test' }, { email: 'new@example.test' }].map((body) => ({ method: 'POST', path: subs, body })),
    ...[undefined, seller, admin].map((as) => ({ as, path: `${subs}?limit=2` })),
    { method: 'POST', path: `${subs}/unsubscribe` }, { method: 'POST', path: `${subs}/unsubscribe?token=short` }, { method: 'POST', path: `${subs}/unsubscribe?token=cmp-token-unknown-unknown` },
    { method: 'POST', path: `${subs}/unsubscribe?token=cmp-token-aaaaaaaaaaaaaaaa` }, { method: 'POST', path: `${subs}/unsubscribe`, body: { token: 'cmp-token-aaaaaaaaaaaaaaaa' } },
    { as: seller, method: 'DELETE', path: `${subs}/new@example.test` }, ...['new@example.test', 'new@example.test', 'bad'].map((email) => ({ as: admin, method: 'DELETE', path: `${subs}/${email}` })),
    { as: buyer, path: promos },
    ...bad.map((body) => ({ as: seller, method: 'POST', path: promos, body })),
    { as: seller, method: 'POST', path: promos, body: promo, save: { id: 'data.id' } }, { as: other, method: 'POST', path: promos, body: promo },
    { as: other, method: 'POST', path: promos, body: { ...promo, code: 'OTHER', tourIds: [TOUR] } },
    { as: admin, method: 'POST', path: promos, body: { ...promo, code: 'ADMIN_1', discountType: 'fixed', discountValue: '500', tourIds: [TOUR, ''], startsAt: '2027-01-01', expiresAt: '2027-02-01T10:00:00+02:00', maxUses: '5', maxDiscountAmount: 50.5, minBookingAmount: 0, isActive: 'false', description: 'x'.repeat(400) }, save: { fixed: 'data.id' } },
    ...[{ discountType: 'percentage' }, { discountValue: 600 }, { expiresAt: '2026-01-01' }, { tourIds: [], description: '', maxUses: null }, {}, { code: 'SUMMER10' }].map((body) => ({ as: admin, method: 'PATCH', path: `${promos}/{fixed}`, body })),
    { as: other, method: 'PATCH', path: `${promos}/{id}`, body: { isActive: false } }, { as: seller, method: 'PATCH', path: `${promos}/{id}`, body: { isActive: false } }, { as: seller, method: 'PATCH', path: `${promos}/nope`, body: {} },
    ...[seller, admin].map((as) => ({ as, path: promos })),
    { as: other, method: 'DELETE', path: `${promos}/{id}` }, { as: seller, method: 'DELETE', path: `${promos}/{id}` },
  ];
};
