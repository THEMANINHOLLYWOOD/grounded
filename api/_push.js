// Web Push with nothing but node:crypto: the message is encrypted for one browser (RFC 8291, aes128gcm) and the request is signed
// with this site's own key pair (VAPID, RFC 8292). The key pair is made once and kept in the store; no outside service or account.
import crypto from 'node:crypto';
import { kv } from './_kv.js';

const b64 = (b) => Buffer.from(b).toString('base64url'), un = (s) => Buffer.from(String(s || ''), 'base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
// only the push services browsers really use: an "endpoint" is an address this server will post to, so it is never taken on trust
const HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9.-]+\.wns\.windows\.com)$/;
export function goodSub(s) {
  try {
    if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || !s.keys) return null;
    const u = new URL(s.endpoint); if (u.protocol !== 'https:' || u.port || u.username || !HOSTS.test(u.hostname)) return null;
    const p = un(s.keys.p256dh), a = un(s.keys.auth); if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return null;
    return { endpoint: u.href, keys: { p256dh: b64(p), auth: b64(a) } };
  } catch { return null; }
}
export const subId = (s) => crypto.createHash('sha256').update(s.endpoint).digest('base64url').slice(0, 22);

// the body of one push: salt, record size, the sender's public key, then the message sealed for the browser's key
export function encrypt(sub, payload, test) {
  const ua = un(sub.keys.p256dh), auth = un(sub.keys.auth), ecdh = crypto.createECDH('prime256v1');
  if (test && test.priv) ecdh.setPrivateKey(un(test.priv)); else ecdh.generateKeys();
  const as = ecdh.getPublicKey(), secret = ecdh.computeSecret(ua), salt = test && test.salt ? un(test.salt) : crypto.randomBytes(16);
  const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}
// ---- this site's key pair
let KEYS = null;
export async function vapid() {
  if (KEYS) return KEYS;
  let [raw] = await kv([['GET', 'g:vapid']]);
  if (!raw) { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const made = JSON.stringify({ pub: b64(e.getPublicKey()), priv: b64(e.getPrivateKey()) }); await kv([['SET', 'g:vapid', made, 'NX']]); [raw] = await kv([['GET', 'g:vapid']]); }
  const k = typeof raw === 'string' ? JSON.parse(raw) : raw; if (!k || !k.pub || !k.priv) throw new Error('no key');
  return (KEYS = k);
}
export function signer(k) {
  const pub = un(k.pub), key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: k.priv, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)) } });
  const seen = new Map(); // one signature per push service per run
  return (endpoint, about) => { const aud = new URL(endpoint).origin; if (!seen.has(aud)) { const body = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: about })); seen.set(aud, body + '.' + b64(crypto.sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }))); } return `vapid t=${seen.get(aud)}, k=${k.pub}`; };
}
// send one message; 'ok', 'gone' (the browser dropped the subscription: forget it) or 'fail'
export async function push(sub, msg, sign, about, ttl = 3600) {
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high', authorization: sign(sub.endpoint, about) }, body: encrypt(sub, JSON.stringify(msg)), signal: AbortSignal.timeout(8000) });
    return r.status >= 200 && r.status < 300 ? 'ok' : r.status === 404 || r.status === 410 ? 'gone' : 'fail';
  } catch { return 'fail'; }
}
