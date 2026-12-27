// Newsletters, writing help without a provider, and what is outside /api/v1.
export default () => {
  const [seller, admin, buyer] = ['cmp-user', 'cmp-admin', 'cmp-buyer'];
  const post = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'POST', path: `/api/v1${path}`, body }));
  const letter = { subject: ' Spring news ', body: 'First line\n\nSecond <b>line</b>' };
  const allowed = { origin: 'http://localhost:3000' };
  return [
    ...[undefined, seller, admin].map((as) => ({ as, path: '/api/v1/newsletters' })), ...post(seller, '/newsletters', letter), ...post(admin, '/newsletters', {}, { subject: 'ab', body: letter.body }, { subject: 'x'.repeat(151), body: letter.body }, { subject: 'News', body: 'short' }, { ...letter, testEmail: 'nobody' }, { ...letter, testEmail: 'me@example.test' }, letter),
    ...post(undefined, '/ai/generate', {}), ...post(buyer, '/ai/generate', {}, { prompt: ' ' }, { prompt: 'x' }, { prompt: 'x', option: 'sing' }, { prompt: 'x', option: 'fix', command: 5 }, { prompt: 'x', option: 'zap' }, { prompt: 'x'.repeat(6001), option: 'fix' }, { prompt: 'Helo', option: 'fix' }, { prompt: 'Helo', option: 'zap', command: 'Rhyme' }),
    ...post(undefined, '/generate', {}), ...post(buyer, '/generate', { prompt: 'x', option: 'fix' }), { as: buyer, method: 'PATCH', path: '/api/v1/users/me/settings', body: { OPENAI_API_KEY: 'sk-1' } }, ...post(buyer, '/generate', { prompt: 'x', option: 'sing' }),
    { path: '/api/v1/monitoring/dashboard' }, { as: buyer, path: '/api/v1/monitoring/dashboard' },
    { path: '/' }, { path: '/nope' }, { path: '/api/v1/nope?x=1' }, { method: 'PATCH', path: '/api/v1/home', body: {} }, { method: 'DELETE', path: '/api/v1/tours/cmp-trip/route-map' }, { path: '/api/v1/faqs/' }, { path: '/api/v1/faqs', headers: allowed }, { method: 'OPTIONS', path: '/api/v1/ads', headers: { ...allowed, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } }, { method: 'OPTIONS', path: '/nope' },
    { path: '/api/v1/faqs', headers: { origin: 'https://evil.test' } },
  ];
};
