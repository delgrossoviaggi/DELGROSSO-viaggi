// Web Push senza librerie esterne: cifratura aes128gcm (RFC 8291) e firma VAPID (RFC 8292) con WebCrypto.
// Funziona uguale in Deno (Edge Functions) e in Node 20+ (per le prove).
const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();

export const b64u = (bytes) => { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const unb64u = (str) => { const s = String(str).replace(/-/g, "+").replace(/_/g, "/"); const p = s + "===".slice((s.length + 3) % 4); const bin = atob(p); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const concat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function hmac(key, data) { const k = await subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return new Uint8Array(await subtle.sign("HMAC", k, data)); }

/* chiavi VAPID nuove: pubblica (65 byte, base64url) e privata (JWK in JSON) */
export async function newVapidKeys() {
  const kp = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await subtle.exportKey("raw", kp.publicKey));
  const jwk = await subtle.exportKey("jwk", kp.privateKey);
  return { publicKey: b64u(pub), privateJwk: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) };
}

/* intestazione Authorization VAPID per il servizio push dell'endpoint */
export async function vapidHeader(endpoint, publicKey, privateJwk, subject, now = Math.floor(Date.now() / 1000)) {
  const aud = new URL(endpoint).origin;
  const head = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(te.encode(JSON.stringify({ aud, exp: now + 12 * 3600, sub: subject })));
  const key = await subtle.importKey("jwk", { ...JSON.parse(privateJwk), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(head + "." + body)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${publicKey}`;
}

/* cifra il messaggio per un abbonamento (p256dh e auth del browser) */
export async function encrypt(payload, p256dh, authSecret, opts = {}) {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  const as = opts.asKeys || await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await subtle.exportKey("raw", as.publicKey));
  const uaKey = await subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, ecdh);
  const ikm = await hmac(prkKey, concat(te.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const salt = opts.salt || globalThis.crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const plain = concat(typeof payload === "string" ? te.encode(payload) : payload, new Uint8Array([2]));
  const k = await subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, k, plain));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

/* manda un avviso: restituisce lo stato HTTP del servizio push (201 = consegnato) */
export async function sendPush(sub, payload, vapid, opts = {}) {
  const body = await encrypt(payload, sub.p256dh, sub.auth);
  const res = await (opts.fetch || fetch)(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, vapid.publicKey, vapid.privateJwk, vapid.subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(opts.ttl || 6 * 3600),
      Urgency: opts.urgency || "high",
    },
    body,
  });
  let text = "";
  try { text = await res.text(); } catch { /* niente */ }
  return { status: res.status, text: text.slice(0, 200) };
}
