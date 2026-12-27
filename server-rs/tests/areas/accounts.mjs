const TOUR = '11111111-1111-4111-8111-111111111111';
export default ({ token }) => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const auth = '/api/v1/auth';
  const users = '/api/v1/users';
  const post = (path, body, extra) => ({ method: 'POST', path: auth + path, body, ...extra });
  const patch = (as, path, body, extra) => ({ as, method: 'PATCH', path: users + path, body, ...extra });
  const [verify, reset, wrong] = ['verify-email', 'reset-password', 'other'].map((purpose) => token('cmp-buyer', { purpose, email: 'compare-buyer@example.test' }));
  const card = { brand: 'visa', last4: '4242', expiryMonth: 5, expiryYear: 2030, cardholderName: ' Ann Lee ', id: 'card-12345' };
  const papers = [['companyName', 'Peak Co'], ['companyRegistrationNumber', 'R1'], ['sellerType', 'company'], ['website', ''], ['city', 'Pokhara'], ['bankName', 'NIC'], ['businessRegistration', 'pdf bytes', { name: 'Reg.PDF', type: 'application/pdf' }], ['idVerification', 'a', { name: 'a.png', type: 'image/png' }], ['idVerification', 'b', { name: 'b.jpg', type: 'image/jpeg' }]];
  return [
    ...[{}, { name: 'A', email: 'nope', password: '123' }, { name: 'A', email: 'a@b.co', password: 1234567 }, { name: 'Ann <b>', email: ' New@Example.test', password: 'Secret12' }, { name: 'Ann <b>"&', email: 'New@Example.test', password: 'Secret12', phone: '1' }, { name: 'Ann', email: 'new@example.test', password: 'Secret12' }].map((body) => post('/register', body)),
    ...[{}, { email: 'new@example.test', password: 'short' }, { email: 'none@example.test', password: 'Secret12' }, { email: 'new@example.test', password: 'Secret13' }, { email: 'NEW@example.test', password: 'Secret12' }, { email: 'new@example.test', password: 'Secret12', keepMeSignedIn: true }].flatMap((body) => [post('/login', body), { method: 'POST', path: `${users}/login`, body }]),
    { method: 'POST', path: `${users}/logout` }, post('/google', {}), post('/facebook', { accessToken: 'x' }),
    ...[undefined, '', 'junk', wrong, reset, verify, verify].map((value) => post('/verify-email', { token: value })),
    ...[{}, { email: 'none@example.test' }, { email: 'new@example.test' }].map((body) => post('/forgot-password', body)),
    ...[{}, { token: 'x', password: '123' }, { token: verify, password: 'Changed12' }, { token: reset, password: 'Changed12' }, { token: reset, password: 'Changed12' }].map((body) => post('/reset-password', body)),
    ...[undefined, seller, admin, buyer, token(seller, { keepMeSignedIn: true })].map((as) => ({ as, path: `${users}/me` })),
    patch(undefined, '/me', { name: 'x' }), patch(buyer, '/me', { name: 'Buyer <2>', phone: '99' }), patch(buyer, '/me', { email: 'NEW@example.test' }), patch(buyer, '/me', { email: 'Buyer2@example.test' }), patch(seller, '/me', { bankName: 'NIC', branchCode: '' }), patch(buyer, '/me', {}),
    ...[{}, { currentPassword: 'x', newPassword: '123' }, { currentPassword: 'x', newPassword: 'Another12' }, { currentPassword: 'Changed12', newPassword: 'Another12' }].map((body) => patch(buyer, '/me/password', body)),
    post('/login', { email: 'buyer2@example.test', password: 'Another12' }),
    ...[undefined, buyer].flatMap((as) => ['wishlist', 'reviews', 'comments', 'payment-methods', 'avatar', 'settings', 'settings/key?keyType=openai_api_key', 'settings/key'].map((path) => ({ as, path: `${users}/me/${path}` }))),
    { as: seller, path: `${users}/me/reviews` }, { as: seller, path: `${users}/me/comments` }, { as: other, path: `${users}/me/settings/key?keyType=openai_api_key` },
    ...[{}, { tourId: 'nope' }, { tourId: TOUR }, { tourId: TOUR }].map((body) => ({ as: buyer, method: 'POST', path: `${users}/me/wishlist`, body })), { as: buyer, path: `${users}/me/wishlist` }, { as: buyer, method: 'DELETE', path: `${users}/me/wishlist/${TOUR}` }, { as: buyer, path: `${users}/me/wishlist` },
    ...[{}, { cards: Array(6).fill(card) }, { cards: ['x'] }, ...[{ cvv: '1' }, { last4: '42' }, { brand: 'x' }, { expiryMonth: 13 }, { expiryYear: 2000 }, { cardholderName: 'x' }, { id: 'bad id' }, {}].map((change) => ({ cards: [{ ...card, ...change }] }))].map((body) => ({ as: buyer, method: 'PUT', path: `${users}/me/payment-methods`, body })), { as: buyer, path: `${users}/me/payment-methods` },
    { as: buyer, method: 'POST', path: `${users}/me/avatar` }, { as: buyer, method: 'POST', path: `${users}/me/avatar`, body: { avatarUrl: 'https://x.test/a.png' } }, { as: buyer, method: 'POST', path: `${users}/me/avatar`, form: [['avatar', 'gif bytes', { name: 'Me.GIF', type: 'image/gif' }]] }, { as: buyer, path: `${users}/me/avatar` },
    patch(buyer, '/me/settings', { OPENAI_API_KEY: 'sk-1' }), { as: buyer, path: `${users}/me/settings` }, { as: buyer, path: `${users}/me/settings/key?keyType=openai_api_key` }, patch(buyer, '/me/settings', {}), patch(buyer, '/me/settings', { OPENAI_API_KEY: '' }), { as: buyer, method: 'PATCH', path: `${users}/me/settings`, form: [['OPENAI_API_KEY', 'sk-2']] },
    ...[undefined, buyer, admin].flatMap((as) => ['', '?roles=seller', '?roles=x&limit=2', '?sellerStatus=pending', '?sellerStatus=approved', '?sellerStatus=rejected', '?q=cmp&sort=name', '?q=hotel&sort=email&order=desc&page=2&limit=1', '?sort=x', '/role-counts', '/directory', '/directory?q=cmp&limit=1', '/seller-applications', '/seller-applications?status=all&q=cmp', '/seller-applications?status=approved&limit=1', `/${buyer}`, '/nope'].map((path) => ({ as, path: users + path }))),
    { as: buyer, method: 'PATCH', path: `${users}/me`, form: papers }, { as: admin, path: `${users}/seller-applications?q=peak` }, { as: buyer, path: `${users}/me` },
    ...[buyer, admin].flatMap((as) => [patch(as, `/${buyer}/seller-status`, { status: 'x' }), patch(as, `/${buyer}/reject-seller`, { reason: 'Blurry' }), patch(as, `/${other}/approve-seller`, {}), patch(as, '/nope/approve-seller', {})]),
    { as: buyer, path: `${users}/me` }, { as: buyer, method: 'PATCH', path: `${users}/me`, form: papers.slice(0, 5) }, patch(admin, `/${buyer}/seller-status`, { status: 'approved' }), patch(admin, `/${buyer}/approve-seller`, {}), { as: buyer, path: `${users}/me` }, { as: buyer, method: 'PATCH', path: `${users}/me`, form: papers },
    patch(admin, `/${buyer}/seller-status`, { status: 'rejected' }), { as: admin, method: 'DELETE', path: `${users}/${buyer}/delete-seller` }, { as: admin, method: 'DELETE', path: `${users}/${buyer}/delete-seller` }, { as: buyer, method: 'DELETE', path: `${users}/${buyer}/delete-seller` },
    patch(undefined, `/${buyer}`, {}), patch(other, `/${buyer}`, { name: 'x' }), patch(buyer, `/${buyer}`, { email: 'x@y.co' }), patch(buyer, `/${buyer}`, { name: 'Self', roles: 'admin', password: 'Hacked12' }),
    patch(admin, `/${buyer}`, { roles: ['x', 'guide'], email: 'Moved@example.test', password: 'Reset123', avatarUrl: '', bankName: 'B', accountNumber: 5 }), patch(admin, `/${buyer}`, { avatarUrl: 'ftp://x' }), patch(admin, '/nope', {}), post('/login', { email: 'moved@example.test', password: 'Reset123' }),
    ...[{}, { role: 'x' }, { role: 'hotel' }].flatMap((body) => [buyer, admin].map((as) => patch(as, `/${buyer}/role`, body))), patch(admin, '/nope/role', { role: 'user' }),
    { as: other, method: 'DELETE', path: `${users}/${buyer}` }, { as: buyer, method: 'DELETE', path: `${users}/${buyer}` }, { as: buyer, path: `${users}/me` }, { as: admin, method: 'DELETE', path: `${users}/nope` },
  ];
};
