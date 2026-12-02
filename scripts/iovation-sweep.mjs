#!/usr/bin/env node
/**
 * iovation-sweep.mjs <url> <tag> — hyper-liberal primitive sweep on a live
 * iovation/TruValidate (TransUnion) deployment. Hooks JSON.stringify, btoa/
 * atob, unescape/encodeURIComponent, TextEncoder/TextDecoder, Uint8Array,
 * cookie/storage, XHR/fetch/beacon — captures the snare (mpsnare.iesnare.com/
 * general5/wdp.js) and Trustev (app.trustev.com) telemetry with bodies.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
const tag = process.argv[3] || 'iov';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__sw = window.__sw || { json: [], btoa: [], atob: [], unesc: [], enc: [], u8: [], te: [], td: [], cookie: [], storage: [], xhr: [], fetch: [], beacon: [] };
  const push = (k, v) => { try { window.__sw[k].push(v); } catch (e) {} };
  const RS = JSON.stringify;
  JSON.stringify = function (v, r, sp) {
    try {
      if (v && typeof v === 'object') {
        const keys = Object.keys(v);
        if (keys.length > 4 || /snare|iov|trustev|device|finger|ios|_abck|ua|canvas|webgl|screen/i.test(JSON.stringify(keys))) {
          push('json', { ts: Date.now(), keys: keys.slice(0, 60), full: RS(v, r, sp).slice(0, 200000) });
        }
      }
    } catch (e) {}
    return RS.call(this, v, r, sp);
  };
  const RB = window.btoa;
  window.btoa = function (s) { try { if (s && s.length > 30) push('btoa', { ts: Date.now(), s: s.slice(0, 200000) }); } catch (e) {} return RB.call(this, s); };
  const RA = window.atob;
  window.atob = function (s) { try { if (s && s.length > 30) push('atob', { ts: Date.now(), s: s.slice(0, 200000) }); } catch (e) {} return RA.call(this, s); };
  const RU = window.unescape;
  window.unescape = function (s) { try { push('unesc', { ts: Date.now(), s: String(s).slice(0, 200000) }); } catch (e) {} return RU.call(this, s); };
  const RENC = window.encodeURIComponent;
  window.encodeURIComponent = function (s) { try { if (String(s).length > 150) push('enc', { ts: Date.now(), s: String(s).slice(0, 200000) }); } catch (e) {} return RENC.call(this, s); };
  const RU8 = window.Uint8Array;
  window.Uint8Array = new Proxy(RU8, {
    construct(t, a) { try { const o = new t(...a); push('u8', { ts: Date.now(), len: (a[0] && a[0].length) || (typeof a[0] === 'number' ? a[0] : 0), head: Array.from(o.slice(0, 24)) }); return o; } catch (e) { return Reflect.construct(t, a); } },
  });
  const RTE = window.TextEncoder;
  if (RTE) window.TextEncoder = new Proxy(RTE, {
    construct(t, a) { const o = new t(...a); const en = o.encode.bind(o); o.encode = function (s) { try { const b = en(s); if (b && b.length > 20) push('te', { ts: Date.now(), len: b.length, head: Array.from(b.slice(0, 24)) }); return b; } catch (e) {} return en(s); }; return o; },
  });
  const RTD = window.TextDecoder;
  if (RTD) window.TextDecoder = new Proxy(RTD, {
    construct(t, a) { const o = new t(...a); const de = o.decode.bind(o); o.decode = function (b) { try { const s = de(b); if (b && b.length > 20) push('td', { ts: Date.now(), len: b.length, s: s.slice(0, 4000) }); return s; } catch (e) {} return de(b); }; return o; },
  });
  try {
    const dc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    const set = dc.set;
    dc.set = function (v) { try { push('cookie', { ts: Date.now(), set: String(v).slice(0, 3000) }); } catch (e) {} return set.call(this, v); };
    Object.defineProperty(Document.prototype, 'cookie', dc);
  } catch (e) {}
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /iesnare|trustev|iovation|demo\.iovation/i.test(this._url)) {
        let b = body;
        if (body && typeof body.entries === 'function') { b = {}; for (const [k, v] of body.entries()) b[k] = typeof v === 'string' ? v.slice(0, 50000) : (v instanceof Blob ? 'Blob(' + v.size + ')' : String(v)); }
        push('xhr', { ts: Date.now(), url: this._url, body: typeof b === 'string' ? b.slice(0, 200000) : b });
      }
    } catch (e) {}
    return origSend.call(this, body);
  };
  const RF = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /iesnare|trustev|iovation|demo\.iovation/i.test(u)) {
        let body = null;
        try { const b = init && init.body; if (typeof b === 'string') body = b.slice(0, 200000); else if (b && typeof b.entries === 'function') { body = {}; for (const [k, v] of b.entries()) body[k] = typeof v === 'string' ? v.slice(0, 50000) : 'Blob'; } } catch (e) {}
        push('fetch', { ts: Date.now(), url: u, m: init && init.method, body });
      }
    } catch (e) {}
    return RF.call(this, input, init);
  };
})();`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US', viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
page.on('request', r => { if (/iesnare|trustev|iovation/.test(r.url())) sink.reqs.push({ u: r.url(), m: r.method(), t: r.resourceType() }); });
page.on('response', async r => {
  const u = r.url();
  if (/iesnare|trustev|iovation/.test(u) && !/\.js(\?|$)/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 160), body: b.slice(0, 6000) });
    console.log('RESP', r.status(), u.slice(0, 130), '|', b.slice(0, 180).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(8000);
try { await page.mouse.move(350, 300); await page.waitForTimeout(300); await page.mouse.move(650, 420); await page.waitForTimeout(300); await page.mouse.wheel(0, 500); await page.waitForTimeout(500); } catch (e) {}
await page.waitForTimeout(10000);
const cap = await page.evaluate(() => window.__sw).catch(() => null);
mkdirSync('/tmp/opencode/iovation', { recursive: true });
const out = `/tmp/opencode/iovation/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
const c = cap || {};
console.log('captures: json', c.json?.length, '| btoa', c.btoa?.length, '| atob', c.atob?.length, '| unesc', c.unesc?.length, '| enc', c.enc?.length, '| u8', c.u8?.length, '| te', c.te?.length, '| td', c.td?.length, '| cookie', c.cookie?.length, '| xhr', c.xhr?.length, '| fetch', c.fetch?.length);
console.log('--- cookies set ---');
for (const ck of (c.cookie || []).slice(0, 20)) console.log('  set:', ck.set.slice(0, 160));
console.log('--- XHR/fetch to snare/trustev ---');
for (const x of [...(c.xhr || []), ...(c.fetch || [])]) {
  console.log(' ', x.url.slice(0, 150));
  const b = x.body;
  console.log('    body:', typeof b === 'string' ? b.slice(0, 500) : JSON.stringify(b || null).slice(0, 500));
}
console.log('--- interesting JSON.stringify ---');
for (const j of (c.json || []).slice(0, 8)) console.log('  keys:', (j.keys || []).join(', ').slice(0, 200));
console.log('wrote', out);
await browser.close();
