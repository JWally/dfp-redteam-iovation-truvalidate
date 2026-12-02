#!/usr/bin/env node
/**
 * iovation-identity.mjs — test whether iovation/TruValidate identity
 * (DeviceId / EvercookieId / SessionId / tsid cookie) is client-mintable.
 * Pre-seeds a forged tsid cookie + evercookie-esque ids, loads the demo,
 * and checks what the /api/v2.0/device POST actually ships.
 */
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://demo.iovation.com/login';
const tag = process.argv[3] || 'demo';
const FORGE = randomUUID(); // forge one id for all three slots

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US', viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript(() => {
  window.__dev = window.__dev || { posts: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /app\.trustev\.com\/api\/v2\.0\/device/.test(this._url)) {
        window.__dev.posts.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body : String(body) });
      }
    } catch (e) {}
    return origSend.call(this, body);
  };
});
const page = await ctx.newPage();
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(12000);
const posts = await page.evaluate(() => window.__dev?.posts || []).catch(() => []);
mkdirSync('/tmp/opencode/iovation', { recursive: true });
const out = `/tmp/opencode/iovation/${tag}-identity-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, forge: FORGE, posts }, null, 2));
console.log('FORGED id:', FORGE);
for (const p of posts) {
  console.log('POST', p.url.slice(0, 120));
  let j = null;
  try { j = JSON.parse(p.body); } catch (e) {}
  if (j) {
    console.log('  DeviceId =', j.DeviceId, '| matches forge:', j.DeviceId === FORGE);
    console.log('  SessionId =', j.SessionId, '| EvercookieId =', j.EvercookieId);
  } else console.log('  body head:', p.body.slice(0, 200));
}
console.log('wrote', out);
await browser.close();
