// Runs the same requests, writes included, against the Node API and the Rust API and reports any difference
// in the replies, the emails, the uploaded files and the databases afterwards. Mail goes to the ports in
// NODE_CATCH and RUST_CATCH, files to the port after each. Each server needs its own copy of one throwaway database.
//   NODE_URL=... RUST_URL=... NODE_DB=postgres://... RUST_DB=postgres://... JWT_SECRET=... node tests/compare-writes.mjs [area ...]
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileCatcher, mailCatcher } from './catchers.mjs';

const { NODE_URL, RUST_URL, NODE_DB, RUST_DB, JWT_SECRET } = process.env;
if (![NODE_URL, RUST_URL, NODE_DB, RUST_DB].every((url) => url && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname))) {
  throw new Error('NODE_URL, RUST_URL, NODE_DB and RUST_DB must all point at this machine: this changes data');
}
const caught = Object.fromEntries(['NODE', 'RUST'].map((name) => {
  const port = Number(process.env[`${name}_CATCH`]);
  return [name, { mails: mailCatcher(port), files: fileCatcher(port + 1, process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY) }];
}));
const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
export const token = (sub, extra = {}) => {
  const text = `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub, roles: 'user', iat: now, exp: now + 7200, ...extra })}`;
  return `${text}.${createHmac('sha256', JWT_SECRET).update(text).digest('base64url')}`;
};

// View counts are written beside the reply, so they are only compared in the tables.
// Ids and times differ between two runs; everything else must not.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const steady = (known) => (key, value) => {
  if (['views', 'uptimeSeconds', 'unsubscribeToken', 'unsubscribe_token', 'latencyMs'].includes(key)) return '*';
  // Node leaves out the rounding, and shows writers' email addresses to everyone.
  if (typeof value === 'number' && /price|total|amountDue/i.test(key)) return Math.round(value * 100) / 100;
  if (['author', 'createdBy'].includes(key) && value) return JSON.parse(JSON.stringify(value), (name, part) => (name === 'email' ? undefined : part));
  if (typeof value !== 'string') return value;
  // Node's hand-written queries send times as Postgres writes them.
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?\+00$/.test(value)) value = new Date(value).toISOString();
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d/.test(value) && Math.abs(Date.parse(value) - Date.now()) < 600_000) return '<now>';
  if (key === 'endDate' || key === 'end_date') value = value.replace(/:\d\d\.\d+/, '');
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d/.test(value) && [48, 72].some((hours) => Math.abs(Date.parse(value) - Date.now() - hours * 3_600_000) < 600_000)) return '<in days>';
  if (/^[0-9a-f]{32}:[A-Za-z0-9+/=]+$/.test(value)) return '<encrypted>';
  if (/^\$2b\$10\$/.test(value)) return '<password>';
  if (key === 'challenge') return '*';
  value = value.replace(/\b(BK|INV)-[0-9A-Z]{8}-[A-Z2-9]{10}\b/g, '$1-<reference>').replace(/\b\d{13}_[0-9a-f]{16}\b/g, '<file>').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<jwt>');
  return value.replace(UUID, (id) => (known.has(id) ? id : '<id>'));
};
const IGNORED = /^(date|connection|keep-alive|transfer-encoding|content-length|content-encoding|(x-)?ratelimit.*|etag|vary)$/;
const cookies = (list) => list.map((cookie) => cookie.replace(/=eyJ[^;]{20,}/, '=<jwt>').replace(/Expires=[^;]+/, 'Expires=<date>').split('; ').sort().join('; '));

async function run(url, steps, known) {
  const saved = {};
  const jar = {};
  const fill = (value) => JSON.parse(JSON.stringify(value).replace(/\{(\w+)\}/g, (all, name) => saved[name] ?? all));
  const replies = [];
  for (const { as, save, form, keep, send = [], only, ...step } of steps) {
    if (typeof step.body === 'function') step.body = step.body(saved);
    const { method = 'GET', path, body, headers = {}, raw } = fill(step);
    const options = { method, redirect: 'manual', headers: { 'X-Forwarded-For': `10.1.${replies.length >> 8}.${replies.length & 255}`, ...headers } };
    const sent = [as && `token=${as.includes('.') ? as : token(as)}`, ...send.map((name) => `${name}=${jar[name]}`)].filter(Boolean);
    if (sent.length) options.headers.Cookie = sent.join('; ');
    if (raw !== undefined) options.body = raw;
    else if (body !== undefined) { options.body = JSON.stringify(body); options.headers['Content-Type'] ??= 'application/json'; }
    if (form) { options.body = new FormData(); for (const [name, value, file] of fill(form)) file ? options.body.append(name, new Blob([value], { type: file.type }), file.name) : options.body.append(name, value); }
    const response = await fetch(url + path, options);
    const text = await response.text();
    let reply = text;
    try { reply = JSON.parse(text); } catch { /* not JSON */ }
    if (keep) jar[keep] = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0].split('=')).find(([name, value]) => name === keep && value)?.[1];
    if (save) for (const [name, at] of Object.entries(save)) saved[name] = at.split('.').reduce((value, key) => value?.[key], reply);
    replies.push(only === 'status' ? { status: response.status } : {
      status: response.status,
      headers: { ...Object.fromEntries([...response.headers].filter(([name]) => !IGNORED.test(name) && name !== 'set-cookie')), cookies: cookies(response.headers.getSetCookie()) },
      body: JSON.parse(JSON.stringify(reply, steady(known))),
    });
  }
  return replies;
}

const psql = (db, sql) => execFileSync('psql', [db, '-XAtc', sql], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const tables = psql(NODE_DB, "select tablename from pg_tables where schemaname = 'public' order by 1").split('\n');
const contents = (db, known) => Object.fromEntries(tables.map((table) => [
  table,
  psql(db, `select row_to_json(t) from ${table} t`).split('\n').filter(Boolean).map((row) => JSON.stringify(JSON.parse(row, steady(known)))).sort(),
]));
const difference = (a, b, at = '') => {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = difference(a[key], b[key], `${at}.${key}`);
      if (found) return found;
    }
  }
  return `${at}: node ${JSON.stringify(a)?.slice(0, 260)} | rust ${JSON.stringify(b)?.slice(0, 260)}`;
};

// Ids that were there before are the same on both sides, so they are compared as they are.
const known = new Set(tables.flatMap((table) => psql(NODE_DB, `select row_to_json(t) from ${table} t`).match(UUID) ?? []));
const folder = new URL('./areas/', import.meta.url);
const wanted = process.argv.slice(2);
let compared = 0;
let failed = 0;
for (const file of readdirSync(folder).filter((name) => name.endsWith('.mjs')).sort()) {
  const area = file.replace('.mjs', '');
  if (wanted.length && !wanted.includes(area)) continue;
  const steps = (await import(new URL(file, folder))).default({ token, now });
  const [node, rust] = await Promise.all([run(NODE_URL, steps, known), run(RUST_URL, steps, known)]);
  steps.forEach((step, index) => {
    compared += 1;
    const found = difference(node[index], rust[index]);
    if (!found) return;
    failed += 1;
    console.log(`DIFF ${area} #${index} ${step.method ?? 'GET'} ${step.path} as ${step.as?.slice(0, 12) ?? 'nobody'} ${found}`);
  });
  if (process.env.SHOW) steps.forEach((step, index) => console.log(node[index].status, step.method ?? 'GET', step.path, JSON.stringify(node[index].body).slice(0, 140)));
}
await new Promise((resolve) => setTimeout(resolve, 500)); // counters are written after the reply
for (const [kind, sort] of [['mails', (mail) => mail.subject + mail.to], ['files', (file) => file.path]]) {
  const [node, rust] = ['NODE', 'RUST'].map((name) => JSON.parse(JSON.stringify(caught[name][kind], steady(known))).sort((a, b) => sort(a).localeCompare(sort(b))));
  console.log(`${kind}: ${node.length} from node, ${rust.length} from rust`);
  for (let i = 0; i < Math.max(node.length, rust.length); i += 1) {
    const found = difference(node[i], rust[i]);
    if (!found) continue;
    failed += 1;
    console.log(`DIFF ${kind} ${node[i]?.subject ?? node[i]?.path} ${found}`);
  }
}
const [nodeData, rustData] = [contents(NODE_DB, known), contents(RUST_DB, known)];
for (const table of tables) {
  const onlyNode = nodeData[table].filter((row) => !rustData[table].includes(row));
  const onlyRust = rustData[table].filter((row) => !nodeData[table].includes(row));
  if (nodeData[table].length === rustData[table].length && !onlyNode.length && !onlyRust.length) continue;
  failed += 1;
  const found = difference(JSON.parse(onlyNode[0] ?? 'null'), JSON.parse(onlyRust[0] ?? 'null'));
  console.log(`DIFF table ${table}: ${nodeData[table].length} rows in node, ${rustData[table].length} in rust; first ${found}`);
}
console.log(`${compared} requests and ${tables.length} tables compared, ${failed} differences`);
process.exitCode = failed ? 1 : 0;
