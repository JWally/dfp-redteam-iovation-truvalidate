# iovation / TruValidate (TransUnion) — web sensor red-team

Authorized **public-asset analysis** of the TransUnion TruValidate (ex-iovation)
device-intel web stack. Primary target: the **public demo instance**
(`demo.iovation.com`, tenant key `8a150c2fa9ad45bcacc0fa4b4ebbff79`); live
deployments confirmed on the same infra (mpsnare.iesnare.com) incl.
classmates.com and TransUnion's own site. No customer/prod data touched —
demo + public pages only, normal loads.

## Sensor chain

```
demo.iovation.com/iojs/general5/static_wdp.js + mpsnare.iesnare.com/general5/wdp.js  (the "snare")
app.trustev.com/api/v2.0/session
app.trustev.com/api/v2.0/configuration/javascript
POST app.trustev.com/api/v2.0/device        (plaintext JSON, see below)
GET  app.trustev.com/api/v2.0/Session/<id>/detail
cookies: tsid-<tenantkey>=<sessionUUID> (Secure, SameSite=None), jsConfig-<key>
```

The snare (wdp.js) probes WebRTC/STUN (`stun.l.google.com:19302`,
`stun2.l.google.com`, …), collects device/browser signals, and seals a large
encrypted fingerprint blob (btoa'd ~2 KB) — the opaque device print. The
**Trustev `/device` call is the readable half**.

## What we proved (live, demo + live infra)

1. **🟢 Read payload** — `POST /api/v2.0/device` is **plaintext JSON**. Signal
   names are fixed UUID keys that map to attributes: `c6d1c702…`=platform,
   `c7d1c702…`=appName, `c8d1c702…`=UA, `cfd1c702…`=vendor, `d1d1c702…`=language,
   `0e96e122…`=screen width, `0f96e122…`=height, `d8406055…`=UA-CH, etc.
   Captured with the primitive sweep (`scripts/iovation-sweep.mjs` — hooks
   JSON.stringify/btoa/atob/unescape/TextEncoder/Uint8Array/XHR/fetch/cookie).
2. **🟡 Identity is server-issued** — `DeviceId`/`EvercookieId`/`SessionId` are
   a **Trustev session UUID** delivered via the `tsid-<key>` cookie and
   mirrored to evercookie. Forging the cookie/evercookie id does **not** stick:
   the server **reissues** its own UUID (unlike Accertify/CHEQ). This is the
   "server-anchored identity" design class — the honest result: the *signals*
   are readable/tamperable client-side, but the *device identity* is minted
   server-side per session.
3. **🔴 The snare blob stays sealed** — the ~2 KB btoa'd fingerprint shipped to
   the snare endpoint is encrypted/opaque (no client-readable plaintext inside
   it; that's the real device print).
4. **STUN/WebRTC probing observed** — `atob` hook caught the snare decoding
   STUN server lists (network-layer probe alongside the JS signal bag).

## Design class

Signals readable at the Trustev boundary, identity **server-issued** (session
UUID + evercookie mirror) — i.e. a **server-graph sensor** (ThreatMetrix-style
moat: device history/reputation behind the opaque print), not a
client-asserted-identity one. Closest index relatives: ThreatMetrix (private),
Fingerprint Pro (server-owned identity). Completes the bureau trio:
Equifax=Kount ✅ · Amex=InAuth ✅ · **TransUnion=iovation/TruValidate ✅**.

## Scripts (`scripts/`)

- `iovation-sweep.mjs <url> <tag>` — primitive sweep; captures `/device` JSON,
  snare btoa blobs, STUN atob decodes, cookies.
- `iovation-identity.mjs` — forge `tsid`/evercookie id, observe server reissue.

## Report

- `IOVATION_TRUVALIDATE_2026_12_01.md` — full chain, field map, proofs.

Requires `node` + `playwright` (+ chromium).