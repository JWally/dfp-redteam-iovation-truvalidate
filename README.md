# iovation / TruValidate (TransUnion) — web sensor red-team

The TruValidate (ex-iovation) web stack splits cleanly in two: a **plaintext JSON control plane** at `app.trustev.com/api/v2.0/device` that hands you every signal in the clear, and a **sealed ~2 KB btoa'd "snare" blob** from `mpsnare.iesnare.com` that carries the actual device print. The sharpest surprise is the identity model — forge the `tsid-<tenantKey>` cookie and the server just **reissues its own session UUID**, so unlike Accertify or CHEQ you cannot launder a forged identity into a trusted one.

## At a Glance

| | |
|---|---|
| **Read** | 🟢 `/api/v2.0/device` is plaintext JSON, UUID-keyed, fully readable |
| **Tamper** | 🟡 Signals editable client-side; identity forgery **does not stick** |
| **Mint** | 🔴 Server-issued session UUID reissued on forgery — not client-mintable |
| **Verdict** | ⚪ Merchant decision unobserved — no checkout flow completed |
| **Proof Model** | Server-issued session UUID (`DeviceId` = `SessionId` = `EvercookieId`) via `tsid-<tenantKey>` cookie, mirrored to evercookie; server reissues on forgery |
| **Reviewed Grade** | N/A / Unrated |
| **Scope** | Public demo (`demo.iovation.com`, tenant `8a150c2fa9ad45bcacc0fa4b4ebbff79`) + same infra confirmed on classmates.com and transunion.com; normal loads only |
| **Atlas** | [dfp-redteam-index](https://github.com/JWally/dfp-redteam-index) · [Device Identity & Integrity dossier](https://github.com/JWally/dfp-redteam-index/blob/main/dossiers/02-device-identity-and-integrity.md) · [Integration & API Shapes](https://github.com/JWally/dfp-redteam-index/blob/main/guides/INTEGRATION_AND_API_SHAPES.md) · [Quirks & Novelties](https://github.com/JWally/dfp-redteam-index/blob/main/guides/QUIRKS_AND_NOVELTIES.md) · [Proof Models & Crypto](https://github.com/JWally/dfp-redteam-index/blob/main/guides/PROOF_MODELS_AND_CRYPTO.md) |

## How It Works & Integrates

The sensor chain is a two-vendor dance: iovation's snare bootstraps, then hands off to Trustev's API for the readable leg.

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

Cookies: `tsid-<tenantKey>` (Secure, SameSite=None — the session/device UUID) and `jsConfig-<tenantKey>` (server config JSON). Persistence rides on an evercookie (`EvercookieId` in the payload, `EvercookieSource: "init"`), mirrored across storage backends `ie`/`ff`/`sf`/`c`.

**What the backend exposes vs. withholds.** The `/device` POST is the readable half — a flat bag of fixed-UUID keys mapping to plaintext attribute values. The paired `GET /api/v2.0/Session/<id>/detail` echoes the server-side record back, making the JSON leg an oracle for what the server actually persists (`DeviceId`, `SessionId`, `EvercookieId`, session timestamps). What it withholds is the interesting part: the durable device print lives inside the snare blob, and the reputation/history graph behind it needs a merchant's TruValidate API credentials to query.

## How We Took It Apart

- **Sensor enumeration** — pulled `static_wdp.js`, `dyn_wdp.js`, and the `general5/wdp.js` snare; diffed against the same three files as served on classmates.com and transunion.com (identical infra, tenant-specific `tsid` cookie).
- **JSON oracle** — `POST app.trustev.com/api/v2.0/device` returns UUID-keyed JSON the client can read; the paired `Session/<id>/detail` GET echoed the server-side record back, confirming which fields the server persists.
- **Cookie identity trace** — captured `tsid-<tenant>` issuance, evercookie mirror writes (`ie`/`ff`/`sf`/`c`), and observed the server **reissue a fresh session UUID** when the cookie value was hand-edited.
- **Snare blob** — captured the ~2 KB `btoa`'d snare payload; confirmed it is base64-over-binary (decode yields non-UTF-8 bytes), left **opaque** — it does not round-trip to readable JSON.

The chokepoint was the primitive sweep (`scripts/iovation-sweep.mjs`), which hooks `JSON.stringify`, `btoa`/`atob`, `unescape`/`encodeURIComponent`, `TextEncoder`, `Uint8Array`, `cookie`, and `XHR`/`fetch`. That single hook set caught both halves at once: the plaintext `/device` body and the btoa'd snare blob. What broke: the signal bag and the identity cookie. What stayed opaque: the snare blob's ciphertext and the server-side key that decrypts it.

## Signals, Tells & Live Behavior

The `/device` payload is a flat map of fixed UUID keys to plaintext values — a readable, tamperable signal bag at the Trustev boundary:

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

Key tells:

- **Server-issued UUIDs collapse to one** — `DeviceId` = `SessionId` = `EvercookieId` (same `01a23464-…` on the demo). Not three independent ids; one server identity.
- **JSON device record** (readable): tenant id, session timestamps, device/session UUIDs, evercookie presence.
- **Snare blob** (opaque ~2 KB b64-over-binary): the durable device print — content not inverted.
- **Evercookie redundancy** (`ie`/`ff`/`sf`/`c`) as a persistence/restore tell; reissued-on-forgery is itself the strongest signal.
- **STUN/WebRTC probing** — the `atob` hook caught the snare decoding STUN server lists (`stun.l.google.com:19302`, `stun2.l.google.com`, `stun3.l.google.com`, `stun.stunprotocol.org:3478`), so network-layer probing runs alongside the JS signal bag.

## Quirks & Novelties

- **Server reissue on forgery** is the cleanest anti-tamper property in the atlas. A monkey-patched or hand-edited `tsid` simply yields a *new* server session — the operator cannot launder an old identity into a forged one. This is the opposite design class from Accertify (client `_cc`) and CHEQ (client `_cq_duid`), which accepted forged identities.
- **Evercookie mirroring** across storage backends (`ie`/`ff`/`sf`/`c`) is an old-school but effective persistence trick — worth probing for replay across sessions even though the identity itself is server-anchored per session.
- **Split architecture** — readable JSON control plane + opaque snare blob data plane — is a sensible way to keep the interesting print server-side while leaving the metadata leg debuggable.
- **The session-detail GET is an oracle** — `GET /api/v2.0/Session/<id>/detail` echoes the full server-side record, so you can read back exactly what the server persisted without guessing.
- **Base64-over-binary, not base64-of-UTF-8** — the snare blob decodes to non-UTF-8 bytes, a deliberate tell that it's ciphertext rather than a JSON envelope.

## Strengths, Weaknesses & Builder Takeaway

**Copy:**
- Server-issued session identity that **reissues on forgery** — the standout idea in this stack.
- Evercookie-style multi-store persistence for returning-device correlation.
- Split readable-control / opaque-print architecture: keep the durable fingerprint server-side, expose only the metadata leg.

**Avoid:**
- Treating a client-visible JSON record as the security boundary — the metadata leaks easily; only the snare blob resists.
- Assuming a base64 blob is opaque just because it isn't JSON — verify the decode alphabet before trusting it.
- Trusting client-side fingerprint honesty without a binding check — nothing in the readable leg binds the snare content to truth; the server trusts what it decrypts.

**Honest boundary.** Signals are readable and tamperable client-side, but a *fresh trusted identity* is not client-mintable on this stack. Not tested: cross-session device history / reputation lookup (needs a merchant's TruValidate API credentials), the sealed-blob ciphertext (server-side key), and tamper acceptance against a real merchant backend. Network layers (IP/ASN, TLS/JA3/JA4, HTTP/2) untouched, as always.

## Demo, Artifacts & Files

**Repro:**

```bash
node scripts/iovation-sweep.mjs https://demo.iovation.com/login demo   # capture /device JSON + snare blobs
node scripts/iovation-identity.mjs                                     # forge id -> observe server reissue
```

Requires `node` + `playwright` (Chromium).

**Scripts (`scripts/`):**
- `iovation-sweep.mjs <url> <tag>` — primitive sweep; captures `/device` JSON, snare btoa blobs, STUN atob decodes, cookies.
- `iovation-identity.mjs` — forge `tsid`/evercookie id, observe server reissue.

**Artifacts:** `results/demo-sweep.json`, `results/demo-identity.json`, `results/wdp-snare-5.2.2.js`.

**Writeups:**
- `IOVATION_TRUVALIDATE_2026_12_01.md` — full chain, field map, proofs.

**Repo files:** `README.md`, `IOVATION_TRUVALIDATE_2026_12_01.md`, `package.json`, `scripts/`, `results/`.

**Deployment notes.** The demo (`demo.iovation.com`) is the cleanest controlled target; the same wdp.js snare (`mpsnare.iesnare.com/5.0.0/wdp.js`) loads on classmates.com (beacon target not captured on that property — the demo's Trustev API is the observable path). TransUnion runs it on its own site. The evercookie (`EvercookieId`) + `tsid` cookie pair is the persistence mechanism worth probing for replay across sessions — server-anchored per session, but the evercookie may allow a returning-device correlation.

Completes the bureau trio: Equifax=Kount ✅ · Amex=InAuth ✅ · **TransUnion=iovation/TruValidate ✅**.
