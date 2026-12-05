# iovation / TruValidate (TransUnion) — live web-sensor assessment

**Date:** 2026-12-01
**Target:** TransUnion TruValidate (ex-iovation) web device-intel — primary
`demo.iovation.com` (public demo, tenant `8a150c2fa9ad45bcacc0fa4b4ebbff79`);
same infra (`mpsnare.iesnare.com`, `*.trustev.com`) seen live on classmates.com
and transunion.com.
**Question:** can a controlled client read the telemetry, tamper the signals,
and mint/persist device identity?
**Answer:** **signals yes (plaintext JSON), identity no (server-issued session
UUID + evercookie mirror — server reissues on forgery), the sealed snare blob
opaque.**

---

## 1. Sensor chain (live)

```
demo.iovation.com/iojs/general5/static_wdp.js        (snare bootstrap)
demo.iovation.com/iojs/5.14.0/dyn_wdp.js
mpsnare.iesnare.com/general5/wdp.js?loaderVer=5.2.2… (the snare; 5.0.0 on classmates)
mpsnare.iesnare.com/5.14.0/logo.js
app.trustev.com/api/v2.0/session
app.trustev.com/api/v2.0/configuration/javascript
POST app.trustev.com/api/v2.0/device
GET  app.trustev.com/api/v2.0/Session/<sessionId>/detail
cdn.trustev.com/trustevIFrame.html + trustevIFrame.js
```

Cookies: `tsid-<tenantKey>` (Secure, SameSite=None — the session/device UUID),
`jsConfig-<tenantKey>` (server config JSON). Evercookie is used for
persistence (`EvercookieId` in the payload, `EvercookieSource: "init"`).

## 2. The readable half — `/api/v2.0/device` (plaintext JSON)

Captured via `scripts/iovation-sweep.mjs` (hooks JSON.stringify, btoa/atob,
unescape/encodeURIComponent, TextEncoder, Uint8Array, cookie, XHR/fetch):

```json
POST app.trustev.com/api/v2.0/device
{
  "SessionId": "01a23464-…",
  "DeviceId":  "01a23464-…",
  "EvercookieId": "01a23464-…", "EvercookieSource": "init",
  "PublicKey": "8a150c2fa9ad45bcacc0fa4b4ebbff79",
  "c5d1c702-f8bb-e311-be87-089e010f73f9": "undefined",
  "c6d1c702-f8bb-e311-be87-089e010f73f9": "Linux x86_64",      // platform
  "c7d1c702-f8bb-e311-be87-089e010f73f9": "Mozilla",            // appName
  "c8d1c702-f8bb-e311-be87-089e010f73f9": "Mozilla/5.0 …Chrome/131", // UA
  "cfd1c702-f8bb-e311-be87-089e010f73f9": "Google Inc.",        // vendor
  "d1d1c702-f8bb-e311-be87-089e010f73f9": "en-US",              // language
  "d8406055-0ab1-e311-beb3-089e010f7621": "Mozilla/5.0 …",      // UA-CH echo
  "b886f45f-0ab1-e311-beb3-089e010f7621": "Netscape",
  "c5f0baba-92b6-e311-beb6-089e010f7621": "[]",
  "0e96e122-00bc-e311-be87-089e010f73f9": 1440,                // screen.width
  "0f96e122-00bc-e311-be87-089e010f73f9": 900,                 // screen.height
  … (many more UUID-keyed signals)
}
```

Field keys are fixed UUIDs (per tenant), values in the clear — a readable,
tamperable signal bag at the Trustev boundary.

## 3. Identity — server-issued (not client-mintable)

`DeviceId`/`SessionId`/`EvercookieId` are the same **server-issued session
UUID** (`01a23464-…`, delivered via `tsid-<key>` cookie, mirrored to
evercookie). `scripts/iovation-identity.mjs` pre-seeds a forged UUID; the
server **reissues its own** (`01a23466-…`) and the client ships the server's
value. So identity is **server-anchored per session** — opposite class from
Accertify (client `_cc`) and CHEQ (client `_cq_duid`): those accepted forged
identities, this one does not.

## 4. The sealed snare blob (opaque)

The snare (wdp.js) builds and sends a **~2 KB btoa'd blob** (caught by the
btoa hook — binary, not base64-of-utf8). This is the encrypted device print /
blackbox; no client-readable plaintext inside. The `atob` hook also shows the
snare decoding **STUN server lists** (`stun.l.google.com:19302`,
`stun2.l.google.com`, `stun3.l.google.com`, `stun.stunprotocol.org:3478`) —
WebRTC network probing is part of the collection.

## 5. Design class & honest boundary

- Class: **server-graph sensor** — readable client signals, server-issued
  identity, sealed device print (ThreatMetrix/Fingerprint-Pro-like moat:
  device history + reputation behind the opaque blob). Tampering the readable
  `/device` signals is possible client-side, but a *fresh trusted identity*
  is not client-mintable on this stack.
- Not tested: cross-session device history / reputation lookup (needs a
  merchant's TruValidate API credentials), the sealed-blob ciphertext
  (server-side key), and Tamper acceptance against a real merchant backend.
- Network layers (IP/ASN, TLS/JA3/JA4, HTTP/2) untouched, as always.

## 6. Deployment notes

- Demo (`demo.iovation.com`) is the cleanest controlled target; the same
  wdp.js snare (`mpsnare.iesnare.com/5.0.0/wdp.js`) loads on classmates.com
  (beacon target not captured on that property — the demo's Trustev API is the
  observable path). TransUnion runs it on its own site.
- The evercookie (`EvercookieId`) + `tsid` cookie pair is the persistence
  mechanism worth probing for replay across sessions (server-anchored per
  session, but the evercookie may allow a returning-device correlation).

## 7. Repro

```bash
node scripts/iovation-sweep.mjs https://demo.iovation.com/login demo   # capture /device JSON + snare blobs
node scripts/iovation-identity.mjs                                     # forge id -> observe server reissue
```

Requires `node` + `playwright` (Chromium). Artifacts: `results/demo-sweep.json`,
`results/demo-identity.json`, `results/wdp-snare-5.2.2.js`.

---

> **2026-12-05 Deep Static RE Addendum:** Follow-up full-bundle static unpacking and re-validation findings are documented in [DEEP_STATIC_RE_2026_12_05.md](DEEP_STATIC_RE_2026_12_05.md) and integrated into [README.md](README.md).
