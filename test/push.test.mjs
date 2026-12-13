// RFC 8291, Appendix A: the worked example, byte for byte; then a round trip opened the way a browser opens it; then the VAPID signature
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { encrypt, signer, goodSub } from '../api/_push.js';
const un = (s) => Buffer.from(s, 'base64url');
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };
const out = encrypt(sub, 'When I grow up, I want to be a watermelon', { priv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
assert.equal(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
console.log('ok  RFC 8291 example matches');
// the receiving side, written separately
function open(body, uaPriv, uaPub, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], as = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen), e = crypto.createECDH('prime256v1'); e.setPrivateKey(uaPriv);
  const secret = e.computeSecret(as), hk = (s, i, info, n) => Buffer.from(crypto.hkdfSync('sha256', i, s, info, n));
  const ikm = hk(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, as]), 32), cek = hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16)); const p = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); assert.equal(p[p.length - 1], 2); return p.subarray(0, -1).toString();
}
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16), msg = JSON.stringify({ title: 'UA 1880 is in the air', body: 'é ✈ ' + 'x'.repeat(300) });
const s2 = goodSub({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }); assert.ok(s2);
assert.equal(open(encrypt(s2, msg), ua.getPrivateKey(), ua.getPublicKey(), auth), msg); console.log('ok  round trip');
// VAPID: a token the public key verifies
const k = crypto.createECDH('prime256v1'); k.generateKeys(); const keys = { pub: k.getPublicKey().toString('base64url'), priv: k.getPrivateKey().toString('base64url') };
const h = signer(keys)('https://fcm.googleapis.com/fcm/send/abc', 'https://grounded.inchipala.com'), t = h.match(/^vapid t=([^,]+), k=(.+)$/); assert.ok(t); assert.equal(t[2], keys.pub);
const [a, b, sig] = t[1].split('.'), pubKey = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: un(keys.pub).subarray(1, 33).toString('base64url'), y: un(keys.pub).subarray(33).toString('base64url') } });
assert.ok(crypto.verify('sha256', Buffer.from(a + '.' + b), { key: pubKey, dsaEncoding: 'ieee-p1363' }, un(sig))); const claims = JSON.parse(un(b)); assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.ok(claims.exp > Date.now() / 1000);
console.log('ok  VAPID token verifies');
// endpoints: only real push services
for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.io/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'https://user@fcm.googleapis.com/x']) assert.equal(goodSub({ endpoint: bad, keys: s2.keys }), null, bad);
for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) assert.ok(goodSub({ endpoint: good, keys: s2.keys }), good);
console.log('ok  endpoint checks');
