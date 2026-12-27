// A mail server and a file store that only remember what they were sent.
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import net from 'node:net';

const quoted = (text) => Buffer.from(text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, code) => String.fromCharCode(parseInt(code, 16))), 'latin1');
const words = (text) => text.replace(/\r?\n[ \t]+/g, ' ').replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([bq])\?(.*?)\?=/gi, (_, kind, part) => `\0${(kind.toLowerCase() === 'b' ? Buffer.from(part, 'base64') : quoted(part.replace(/_/g, ' '))).toString('latin1')}\0`).split('\0').map((part, i) => (i % 2 ? Buffer.from(part, 'latin1').toString() : part)).join('');
function parse(raw) {
  const at = raw.indexOf('\r\n\r\n');
  const headers = Object.fromEntries(raw.slice(0, at).replace(/\r\n[ \t]+/g, ' ').split('\r\n').map((line) => [line.slice(0, line.indexOf(':')).toLowerCase(), words(line.slice(line.indexOf(':') + 1).trim())]));
  const body = raw.slice(at + 4);
  const boundary = /boundary="?([^";]+)/.exec(headers['content-type'])?.[1];
  if (boundary) return { headers, parts: body.split(`--${boundary}`).slice(1, -1).map((part) => parse(part.replace(/^\r\n/, '').replace(/\r\n$/, ''))) };
  const encoding = headers['content-transfer-encoding']?.toLowerCase();
  const bytes = encoding === 'base64' ? Buffer.from(body, 'base64') : encoding === 'quoted-printable' ? quoted(body) : Buffer.from(body, 'latin1');
  return { headers, text: bytes.toString().replace(/\r\n/g, '\n').trimEnd() };
}

export function mailCatcher(port) {
  const mails = [];
  net.createServer((socket) => {
    let data = '';
    let reading = false;
    socket.on('error', () => {});
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      data += chunk.toString('latin1');
      for (;;) {
        const end = reading ? data.indexOf('\r\n.\r\n') : data.indexOf('\r\n');
        if (end < 0) return;
        const line = data.slice(0, end);
        data = data.slice(end + (reading ? 5 : 2));
        if (reading) {
          const { headers, parts } = parse(line.replace(/\r\n\.\./g, '\r\n.'));
          const { from, to, subject, 'reply-to': replyTo, 'list-unsubscribe': list, 'list-unsubscribe-post': post } = headers;
          const people = (text) => (text ?? '').replace(/["<>]/g, '');
          mails.push({ from: people(from), to: people(to), subject, replyTo: people(replyTo), list, post, text: parts[0].text, html: parts[1].text });
          reading = false;
          socket.write('250 ok\r\n');
        } else if (/^EHLO/i.test(line)) socket.write('250-test\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH/i.test(line)) socket.write('235 ok\r\n');
        else if (/^DATA/i.test(line)) { reading = true; socket.write('354 go\r\n'); } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  }).listen(port, '127.0.0.1').unref();
  return mails;
}

// Answers 403 unless the request is signed properly, as the real store does.
export function fileCatcher(port, secret) {
  const calls = [];
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const mac = (key, text) => createHmac('sha256', key).update(text).digest();
  createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const [, day, region, names, signature] = /Credential=[^/]+\/(\d+)\/(\w+)\/.*SignedHeaders=([^,]+), ?Signature=(\w+)/.exec(request.headers.authorization) ?? [];
    const url = new URL(request.url, 'http://x');
    const query = [...url.searchParams].sort().map((pair) => pair.map(encodeURIComponent).join('=')).join('&');
    const hash = request.headers['x-amz-content-sha256'];
    const canonical = [request.method, url.pathname, query, ...names.split(';').map((name) => `${name}:${request.headers[name].trim()}`), '', names, hash].join('\n');
    const scope = `${day}/${region}/s3/aws4_request`;
    const key = [day, region, 's3', 'aws4_request'].reduce(mac, `AWS4${secret}`);
    const good = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', request.headers['x-amz-date'], scope, sha(canonical)].join('\n')).digest('hex') === signature && (hash === sha(body) || /UNSIGNED/.test(hash));
    calls.push({ method: request.method, path: url.pathname, type: request.method === 'PUT' ? request.headers['content-type'] : undefined, bytes: body.length, good });
    response.writeHead(good ? 200 : 403).end();
  }).listen(port, '127.0.0.1').unref();
  return calls;
}
