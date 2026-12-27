// A passkey made of plain Node crypto stands in for the browser and the device.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';

const sha = (data) => createHash('sha256').update(data).digest();
const b64 = (data) => Buffer.from(data).toString('base64url');
const head = (major, length) => (length < 24 ? Buffer.from([major << 5 | length]) : length < 256 ? Buffer.from([major << 5 | 24, length]) : Buffer.from([major << 5 | 25, length >> 8, length & 255]));
const cbor = (value) => {
  if (typeof value === 'number') return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value === 'string') return Buffer.concat([head(3, value.length), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap((pair) => pair.map(cbor))]);
};
const part = (text) => Buffer.from(text, 'base64url');

function device(kind, name) {
  const { publicKey, privateKey } = kind === 'rsa' ? generateKeyPairSync('rsa', { modulusLength: 2048 }) : kind === 'ed' ? generateKeyPairSync('ed25519') : generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = kind === 'rsa' ? [[1, 3], [3, -257], [-1, part(jwk.n)], [-2, part(jwk.e)]] : kind === 'ed' ? [[1, 1], [3, -8], [-1, 6], [-2, part(jwk.x)]] : [[1, 2], [3, -7], [-1, 1], [-2, part(jwk.x)], [-3, part(jwk.y)]];
  const id = sha(name);
  const client = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const data = (flags, count, host = 'localhost') => { const tail = Buffer.alloc(5); tail[0] = flags; tail.writeUInt32BE(count, 1); return Buffer.concat([sha(host), tail]); };
  const reply = (response) => ({ id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response });
  return {
    make: ({ challenge, flags = 0x5d, origin = 'http://localhost:3000', host }) => reply({
      clientDataJSON: b64(client('webauthn.create', challenge, origin)), transports: ['internal'],
      attestationObject: b64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', Buffer.concat([data(flags, 0, host), Buffer.alloc(16), Buffer.from([0, id.length]), id, cbor(new Map(cose))])]]))),
    }),
    use: ({ challenge, count = 0, flags = 0x1d, origin = 'http://localhost:3000', host, spoil }) => {
      const [clientData, authData] = [client('webauthn.get', challenge, origin), data(flags, count, host)];
      const signature = sign(kind === 'ed' ? null : 'sha256', Buffer.concat([authData, sha(clientData)]), privateKey);
      if (spoil) signature[signature.length - 1] ^= 1;
      return reply({ clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(signature) });
    },
  };
}

export default () => {
  const at = '/api/v1/auth/passkeys';
  const [user, other] = ['cmp-user', 'cmp-other'];
  const devices = ['ec', 'rsa', 'ed'].map((kind) => [kind, device(kind, `cmp-${kind}`)]);
  const start = (path, as) => ({ as, method: 'POST', path: `${at}/${path}/options`, save: { challenge: 'data.challenge' }, keep: 'pk_challenge' });
  const finish = (path, as, response, extra) => ({ as, method: 'POST', path: `${at}/${path}/verify`, send: ['pk_challenge'], body: (saved) => ({ response: response(saved.challenge), ...extra }) });
  const [, ec] = devices[0];
  const bad = [{ origin: 'https://evil.test' }, { host: 'evil.test' }, { flags: 0x59 }, { flags: 0x5c }, { challenge: 'AAAA' }];
  return [
    { path: at }, { as: user, path: at }, { method: 'POST', path: `${at}/register/options` }, finish('register', user, () => ({})),
    ...bad.flatMap((change) => [start('register', user), { ...finish('register', user, (challenge) => ec.make({ challenge, ...change })), only: 'status' }]),
    start('register', user), finish('register', other, (challenge) => ec.make({ challenge })),
    ...devices.flatMap(([kind, key]) => [start('register', user), finish('register', user, (challenge) => key.make({ challenge }), { name: ` My ${kind} ` }), finish('register', user, (challenge) => key.make({ challenge }))]),
    start('register', user), { ...start('login'), as: undefined }, finish('register', user, (challenge) => ec.make({ challenge })),
    ...devices.flatMap(([, key]) => [start('login'), finish('login', undefined, (challenge) => key.use({ challenge, count: 5 }), { keepMeSignedIn: true }), finish('login', undefined, (challenge) => key.use({ challenge, count: 6 })), start('login'), finish('login', undefined, (challenge) => key.use({ challenge, count: 5 })), start('login'), finish('login', undefined, (challenge) => key.use({ challenge, count: 9, spoil: true }))]),
    ...[{ origin: 'https://evil.test' }, { host: 'evil.test' }, { flags: 0x19 }, { challenge: 'AAAA' }].flatMap((change) => [start('login'), finish('login', undefined, (challenge) => ec.use({ challenge, count: 9, ...change }))]),
    start('login'), finish('login', undefined, () => null), start('login'), finish('login', undefined, () => ({ id: 'nope' })),
    { as: user, path: at }, { as: other, path: at }, ...[undefined, other, user].flatMap((as) => [{ as, method: 'PATCH', path: `${at}/{id}`, body: { name: ' Phone ' } }, { as, method: 'PATCH', path: `${at}/{id}`, body: {} }]),
    { as: user, method: 'PATCH', path: `${at}/${b64(sha('cmp-ec'))}`, body: { name: ' Phone ' } }, ...[other, user, user].map((as) => ({ as, method: 'DELETE', path: `${at}/${b64(sha('cmp-ec'))}` })),
  ];
};
