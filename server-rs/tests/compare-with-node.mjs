// Sends the same requests to the Node API and the Rust API and reports any difference in status, headers
// or body. Both must use the same throwaway database (tests/seed.sql) and Redis.
//   NODE_URL=http://127.0.0.1:8000 RUST_URL=http://127.0.0.1:8001 REDIS_URL=redis://127.0.0.1:6379 node tests/compare-with-node.mjs
// SELLER_COOKIE="..." also checks requests that need a login.
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

const { NODE_URL, RUST_URL, REDIS_URL, SELLER_COOKIE } = process.env;
if (![NODE_URL, RUST_URL, REDIS_URL].every((url) => url && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname))) {
  throw new Error('NODE_URL, RUST_URL and REDIS_URL must all point at this machine: the cache is cleared between requests');
}
const redis = (...args) => execFileSync('redis-cli', ['-u', REDIS_URL, ...args], { encoding: 'utf8' }).trim();
const clearCache = () => {
  const keys = ['route:*', 'tour:by-id:*', 'lock:*'].flatMap((pattern) => redis('--scan', '--pattern', pattern).split('\n')).filter(Boolean);
  if (keys.length) redis('del', ...keys);
};

const TOUR = '11111111-1111-4111-8111-111111111111';
const tours = '/api/v1/tours';
const find = '/api/v1/tour-search';
const cursor = Buffer.from(`2026-12-20T10:00:00.123Z|cmp-range`).toString('base64url');
const get = [
  '/api/v1/home', '/api/v1/home?x=1',
  ...['', '?limit=2', '?limit=2&page=2', '?page=999', '?page=-1&limit=0', '?limit=all', '?limit=500', '?page=abc', '?sort=price', '?sort=price&order=DESC',
    '?sort=title&order=desc', '?sort=evil', '?sort=', '?sortBy=views&sortOrder=asc', '?sortBy=evil', '?status=Draft', '?status=Archived', '?status=foo', '?status=Published',
    '?category=trek', '?category=none', '?destination=cmp-dest', '?cursor=', '?cursor=&limit=2', `?cursor=${cursor}`, '?cursor=garbage', '?cursor=&sort=price', '?status=a&status=b'].map((q) => tours + q),
  ...['', '?keyword=everest', '?keyword=100%25', '?keyword=base_camp', '?keyword=outline-only', "?keyword=o'neil", '?keyword=%F0%9F%98%80', '?keyword=a+b', '?keyword=nothing-here',
    '?minPrice=100', '?maxPrice=100', '?minPrice=100&maxPrice=1300', '?minPrice=abc', '?maxPrice=abc', '?minPrice=100usd', '?rating=4', '?category=cmp-cat', '?destination=cmp-dest&limit=1', '?limit=0', '?limit=-4', '?limit=all', '?page=0',
    '?startDate=2027-03-05', '?startDate=2027-03-11&endDate=2027-04-01', '?endDate=2027-02-01', '?startDate=2027-05-31&endDate=2027-06-30', '?startDate=2027-06-01', '?startDate=2026-13-45', '?startDate=2027-03-01T00:00:00Z',
    '?keyword=a&keyword=b', '?keyword[x]=1'].flatMap((q) => [find + q, `${tours}/search${q}`]),
  ...['?minPrice=-1&maxPrice=x&rating=9', '?minPrice=9&maxPrice=2', '?page=0', '?limit=101', '?limit=abc'].map((q) => `${tours}/search${q}`),
  ...['latest', 'by-rating', 'discounted', 'special-offers'].flatMap((name) => [`${tours}/${name}`, `${tours}/${name}?limit=2`]),
  `${find}/latest`, `${find}/latest?limit=3`,
  ...[TOUR, 'cmp-range', 'cmp-locked', 'cmp-draft', 'cmp-archived', 'nope', '%20', 'a%2Fb', '%C3%A9', `${TOUR}/`, `${TOUR}/rating`, `${TOUR}/reviews`, `${TOUR}/business`, `${TOUR}/nope`, 'me'].map((id) => `${tours}/${id}`),
  '/api/v1/health', '/', '/nope', '/api/v1/global/categories', '/api/v2/tours', '/api/v1/tours/',
].map((path) => ({ path }));

const seller = { Cookie: SELLER_COOKIE ?? '' };
const requests = [
  ...get,
  { path: tours, headers: { Origin: 'https://evil.test' } },
  { path: tours, headers: { Origin: process.env.FRONTEND_DOMAIN?.split(',')[0] ?? 'http://localhost:3000' } },
  { path: tours, method: 'OPTIONS', headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'PATCH' } },
  { path: tours, method: 'HEAD' },
  { path: tours, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"title":"x"}' },
  { path: `${tours}/${TOUR}`, method: 'DELETE' },
  { path: '/api/v1/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"a@example.test","password":"wrong"}' },
  { path: '/api/v1/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'not json' },
  ...(SELLER_COOKIE ? ['/api/v1/tours/me?limit=2', '/api/v1/users/me', '/api/v1/tours/cmp-draft'].map((path) => ({ path, headers: seller })) : []),
];

const IGNORED_HEADERS = /^(date|connection|keep-alive|transfer-encoding|content-length|content-encoding|ratelimit.*|retry-after|set-cookie|etag|vary)$/;
// Node also shows writers' email addresses to everyone.
const withoutEmails = (value) => JSON.parse(JSON.stringify(value), (key, field) => (key === 'email' ? undefined : field));
const withoutClock = (value) => JSON.parse(JSON.stringify(value, (key, field) => {
  if (key === 'timestamp' || key === 'uptimeSeconds') return '*';
  return field && ['author', 'createdBy'].includes(key) ? withoutEmails(field) : field;
}));
async function ask(base, { path, ...options }) {
  const response = await fetch(base + path, { redirect: 'manual', ...options });
  const text = await response.text();
  let body = text;
  try { body = withoutClock(JSON.parse(text)); } catch { /* not JSON */ }
  const headers = Object.fromEntries([...response.headers].filter(([name]) => !IGNORED_HEADERS.test(name)));
  return { status: response.status, headers, body, etag: response.headers.get('etag') };
}
function firstDifference(a, b, at = '') {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = firstDifference(a[key], b[key], `${at}.${key}`);
      if (found) return found;
    }
  }
  return `${at}: node ${JSON.stringify(a)?.slice(0, 160)} | rust ${JSON.stringify(b)?.slice(0, 160)}`;
}

let failed = 0;
for (const request of requests) {
  clearCache();
  const node = await ask(NODE_URL, request);
  const viaNodeCache = await ask(RUST_URL, request); // answered from what Node just cached
  clearCache();
  const rust = await ask(RUST_URL, request);
  const viaRustCache = await ask(NODE_URL, request); // Node reading what Rust just cached
  for (const [label, reply] of [['rust', rust], ['rust reading node cache', viaNodeCache], ['node reading rust cache', viaRustCache]]) {
    const { etag: _a, ...expected } = node;
    const { etag, ...actual } = reply;
    const difference = firstDifference(expected, actual) ?? (node.etag && !etag ? '.etag missing' : null);
    if (difference) {
      failed += 1;
      console.log(`DIFF ${request.method ?? 'GET'} ${request.path} [${label}] ${difference}`);
    }
  }
}
console.log(`${requests.length} requests compared, ${failed} differences`);
process.exitCode = failed ? 1 : 0;
