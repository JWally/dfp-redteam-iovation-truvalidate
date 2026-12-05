# iovation / TruValidate (TransUnion) — web sensor red-team

The TruValidate (ex-iovation) web stack splits cleanly in two: a **plaintext JSON control plane** at `app.trustev.com/api/v2.0/device` that hands you every signal in the clear, and a **~2 KB btoa'd "snare" blob** from `mpsnare.iesnare.com` that carries the actual device print. The sharpest surprise is the identity model — forge the `tsid-<tenantKey>` cookie and the server just **reissues its own session UUID**, so unlike Accertify or CHEQ you cannot launder a forged identity into a trusted one. The second surprise: that "opaque" snare blob isn't opaque at all once you decode the artifact — it's a fully legible sensor engine with named tags, a three-layer anti-automation trap, and a behavioral-biometrics suite that the JSON leg never hints at.

## At a Glance

| | |
|---|---|
| **Read** | 🟢 `/api/v2.0/device` is plaintext JSON, UUID-keyed, fully readable; snare source decodes to named tags |
| **Tamper** | 🟡 JSON signals editable client-side; snare has `isTrusted` + cross-realm anti-hook; identity forgery **does not stick** |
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

**What the backend exposes vs. withholds.** The `/device` POST is the readable half — a flat bag of fixed-UUID keys mapping to plaintext attribute values. The paired `GET /api/v2.0/Session/<id>/detail` echoes the server-side record back, making the JSON leg an oracle for what the server actually persists (`DeviceId`, `SessionId`, `EvercookieId`, session timestamps). The durable device print lives inside the snare — but the snare's *wire* payload is b64 while its *sensor logic* is fully legible once decoded (see below). What genuinely stays server-side is the reputation/history graph, which needs a merchant's TruValidate API credentials to query.

## How We Took It Apart

- **Sensor enumeration** — pulled `static_wdp.js`, `dyn_wdp.js`, and the `general5/wdp.js` snare; diffed against the same three files as served on classmates.com and transunion.com (identical infra, tenant-specific `tsid` cookie).
- **JSON oracle** — `POST app.trustev.com/api/v2.0/device` returns UUID-keyed JSON the client can read; the paired `Session/<id>/detail` GET echoed the server-side record back, confirming which fields the server persists.
- **Cookie identity trace** — captured `tsid-<tenant>` issuance, evercookie mirror writes (`ie`/`ff`/`sf`/`c`), and observed the server **reissue a fresh session UUID** when the cookie value was hand-edited.
- **Snare decode** — captured the ~2 KB `btoa`'d snare payload, then decoded and deobfuscated the artifact (`results/wdp-snare-5.2.2.js`). The wire is base64-over-binary, but the source is a **readable sensor engine** with named signal tags — `JLANGS`, `JCOX`, `ADWDRV`, `BATL`, `CHUA`, `RTCSDP`, `RTCH`, `PTYP`, `CLIP`, `PMDIMS`, `PDDIMS`, `ADWCTFERR`, `AXEL`, `AXINT`. The "opaque blob" framing was wrong for the artifact we hold.

The chokepoint was the primitive sweep (`scripts/iovation-sweep.mjs`), which hooks `JSON.stringify`, `btoa`/`atob`, `unescape`/`encodeURIComponent`, `TextEncoder`, `Uint8Array`, `cookie`, and `XHR`/`fetch`. That single hook set caught both halves at once: the plaintext `/device` body and the btoa'd snare blob. What broke: the signal bag and the identity cookie. What stayed opaque: the server-side key that decrypts the snare's wire payload and the reputation graph behind it.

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
- **Snare engine** (readable source, b64 wire): the durable device print — named tags below.
- **Evercookie redundancy** (`ie`/`ff`/`sf`/`c`) as a persistence/restore tell; reissued-on-forgery is itself the strongest signal.
- **`serverTimings` in the beacon** — Server-Timing is collected as a side-channel, not just network noise.

**Inside the snare — the parts the JSON leg never shows:**

- **Three-layer anti-automation.** `ADWDRV` exfils `navigator.webdriver` (`N.webdriver!==null&&typeof N.webdriver!=="undefined"&&f.add("ADWDRV",N.webdriver.toString())`); every behavioral event is tagged `isTrusted` (`f.add(b,(d.isTrusted||"undefined").toString())`), so Playwright/CDP-dispatched events are flagged; and a **same-origin `MessageChannel` + `iframe` re-execution trap** (`new MessageChannel`, `URL.createObjectURL(new Blob(['<!DOCTYPE html>…<script>('+(qb.toString()+")…`), `postMessage({source:"wdp-msg-01"},…)`, `ADWCTFERR` on failure) re-runs probes in a fresh realm to defeat monkey-patching.
- **Behavioral biometrics as a first-class subsystem.** `pointerType` → `PTYP`; `pressure`/`tangentialPressure` → `PMDIMS`/`PDDIMS` arrays; `touchstart`/`touchend` → `TOUCH`; `mousedown`/`mouseup` → `CLICK`; key → `KEY`; `clipboard` → `CLIP` with `(timestamp;isTrusted;count)` capped at 50; `devicemotion` → `AXEL`/`AXINT`.
- **Hardware FP surface.** `getBattery` → `BATL` (headless tell); `OfflineAudioContext` audio FP under `io_au`; `WEBGL_debug_renderer_info` `UNMASKED_VENDOR_WEBGL`/`UNMASKED_RENDERER_WEBGL` as `Sc`/`Rc`; UA-CH `getHighEntropyValues("platform platformVersion architecture model fullVersionList bitness wow64")` with **`CHUA` removed on mismatch** — a self-consistency check, not just an echo.
- **WebRTC is a real IP-leak channel.** `iceServers:[{}]`, `b=a.split("@")`, `P.decode(b[0])` (base64-decoded `user:pass@host` STUN/TURN creds), `createDataChannel("")`, `createOffer`, SDP truncated to 2 KB → `RTCSDP` + `RTCH`. Not just hostname enumeration.
- **Storage-capability map** enumerates `serviceWorker` (`{…localStorage:"6",serviceWorker:"7",…}`) as a fingerprint dimension.

## Quirks & Novelties

- **Server reissue on forgery** is the cleanest anti-tamper property in the atlas. A monkey-patched or hand-edited `tsid` simply yields a *new* server session — the operator cannot launder an old identity into a forged one. This is the opposite design class from Accertify (client `_cc`) and CHEQ (client `_cq_duid`), which accepted forged identities.
- **The snare is a readable sensor engine, not a black box.** `wdp-snare-5.2.2.js` decodes to named tags — `ADWDRV`, `JLANGS`, `JCOX`, `BATL`, `CHUA`, `RTCSDP`, `PTYP`, `CLIP`, `PMDIMS` — so the "opaque blob" framing is retired: the wire is b64, the logic is legible.
- **Cross-realm re-execution is the sharpest anti-hook trick in this stack.** The `wdp-msg-01` iframe realm re-runs probes outside the main world, so a page-level monkey-patch on `navigator`, `WebGL`, or `AudioContext` doesn't survive into the probe realm.
- **Evercookie mirroring** across storage backends (`ie`/`ff`/`sf`/`c`) is an old-school but effective persistence trick — worth probing for replay across sessions even though the identity itself is server-anchored per session.
- **Split architecture** — readable JSON control plane + b64-wire snare data plane — keeps the interesting print server-side while leaving the metadata leg debuggable.
- **The session-detail GET is an oracle** — `GET /api/v2.0/Session/<id>/detail` echoes the full server-side record, so you can read back exactly what the server persisted without guessing.
- **Base64-over-binary, not base64-of-UTF-8** — the snare wire payload decodes to non-UTF-8 bytes, a deliberate tell that it's ciphertext rather than a JSON envelope. The *source* artifact is a separate, fully-readable layer.
- **Host-page noise, not vendor sensors.** `ns.adobe.com` (Flash-detect) and `static.cloudflareinsights.com` (Cloudflare beacon) appear in the domain set but belong to the host page — exclude from vendor claims.

## Strengths, Weaknesses & Builder Takeaway

**Copy:**
- Server-issued session identity that **reissues on forgery** — the standout idea in this stack.
- Three-layer anti-automation: `navigator.webdriver` (`ADWDRV`) + `isTrusted` gating on every event + a same-origin `MessageChannel`/`iframe` re-execution trap (`wdp-msg-01`, `ADWCTFERR`).
- Full behavioral biometrics + hardware FP: pointer `pressure`/`tangentialPressure` (`PMDIMS`/`PDDIMS`), `pointerType` (`PTYP`), clipboard (`CLIP`), `devicemotion` (`AXEL`/`AXINT`), `getBattery` (`BATL`), `OfflineAudioContext` (`io_au`), `WEBGL_debug_renderer_info`, and UA-CH high-entropy with `CHUA` self-consistency removal.
- WebRTC as a real IP-leak channel: base64-decoded STUN/TURN credentials (`P.decode`), `createDataChannel("")`, `createOffer`, and **SDP exfil (`RTCSDP`, 2 KB cap)**.
- Evercookie-style multi-store persistence for returning-device correlation.

**Avoid:**
- Treating a client-visible JSON record as the security boundary — the metadata leaks easily; only the snare resists.
- Assuming a base64 blob is opaque just because it isn't JSON — decode the artifact before trusting the "black box" framing.
- Trusting client-side fingerprint honesty without a binding check — nothing in the readable leg binds the snare content to truth; the server trusts what it decrypts.

**Honest boundary.** JSON signals are readable and tamperable client-side, but a *fresh trusted identity* is not client-mintable on this stack, and the snare's anti-hook design is materially stronger than the JSON leg implies. Not tested: cross-session device history / reputation lookup (needs a merchant's TruValidate API credentials), the server-side key that decrypts the snare wire payload, and tamper acceptance against a real merchant backend. Network layers (IP/ASN, TLS/JA3/JA4, HTTP/2) untouched, as always.

---

## Deep Static Bundle Teardown — 129 Telemetry Tags & `wdp-msg-01` Iframe Re-Execution

### 1. Headline Discovery

The 71,327-byte `wdp-snare-5.2.2.js` bundle is not a thin device-fingerprint shim — it's a **full behavioral telemetry engine** with 129 uppercase signal tags, a WebRTC ICE/STUN probe, an `OfflineAudioContext` audio fingerprint, a sandboxed `iframe`+`MessageChannel` cross-document probe, and a custom base64 codec (`P.encode`/`P.decode`) wrapping SDP and ICE credentials. The vendor (call it **Snare**) is harvesting *interaction physics* — pointer pressure, tangential pressure, acceleration, clipboard timing — not just static attributes.

### 2. Exact Unpacked Mechanics

| Layer | Evidence (verbatim) |
|---|---|
| **Signal namespace** | 129 tags incl. `AXEL`, `AXINT`, `PTYP`, `PMDIMS`, `PDDIMS`, `PMPRES`, `PDPRES`, `CLIP`, `CLIPBTWN`, `BATL`, `KBDLAY`, `KBDLAYD`, `KBDLAYERR`, `TOUCH`, `MOVE`, `MOV`, `DOWN`, `LOST`, `OFFLN`, `POLLING` |
| **WebRTC probe** | `d.createDataChannel("")`, `createOffer`, `setLocalDescription`; SDP truncated `g.substring(0,2E3)` then `P.encode(...)` → `f.add("RTCSDP",g)`, `f.add("RTCH",l)` |
| **ICE config** | `{iceServers:[{}]}`; credential split on `"@"`, `P.decode(b[0])` → `d.username`/`d.credential`, `d.urls=b[1]`; random pick from comma-split list |
| **Audio FP** | `label:"io_au"`, `new OfflineAudioContext(1, 2E5, 95E3)`, `createOscillator()` `type="sawtooth"` `frequency.value=3E3`, `createDynamicsCompressor()` |
| **Cross-doc probe** | `new MessageChannel`, `T.createElement("iframe")`, `URL.createObjectURL(new Blob([...]))`, `port1.onmessage`; handshake `g.data.source==="wdp-msg-01"`; phases `"sync"`/`"async"`; tags `ADWCTF`, `ADWCKF`, `ADPNF`, `ADP*` |
| **Pointer physics** | `pointermove`→`PMPRES`/`PMDIMS`, `pointerdown`→`PDPRES`/`PDDIMS`; `a.pressure`, `a.tangentialPressure` pushed to arrays, `kb(h,...,2)` |
| **Motion** | `devicemotion` → `AXEL` = `x;y;z` rounded to 4dp from `accelerationIncludingGravity`; `AXINT` = `interval` rounded 2dp |
| **Clipboard** | `cut`/`copy` → `CLIP` = `(now-first)+";"+isTrusted+";"+count`, capped at 50 samples; `CLIPBTWN` = `Pa(c.Ka,2)` |
| **Battery** | `navigator.getBattery()` → `BATL`; fallback `navigator.h||navigator.m||navigator.i` |
| **Codec** | `P.encode`/`P.decode` — `btoa`/`atob` fast path with manual 3-byte base64 fallback (`P.U.charAt`) |
| **Config flags** | `enable_static_token`, `enable_rdd`, `enable_events`, `enable_devtools`, `enable_iframe` (default `!1`), `atrip_resource_name:"/time.mp3"`, `bb_max_len:1E4`, `secure_websockets:!0` |
| **WebSocket** | `secure_websockets?"wss:":"ws:"`, path `+"/star"`, `setTimeout(ba,5E3)` |
| **WebGL** | `getExtension("WEBGL_debug_renderer_info")` → `UNMASKED_VENDOR_WEBGL`/`UNMASKED_RENDERER_WEBGL`; `getSupportedExtensions()` joined, `Bb(c,20)` |
| **UA-CH** | `navigator.userAgentData.getHighEntropyValues("platform platformVersion architecture model fullVersionList bitness wow64")` |
| **Anti-tamper** | `webdriver` → `ADWDRV`; `CHUA` removed if `CHJUA` matches (case-insensitive) |

### 3. Killer Quirks & Novelties

- **`/time.mp3` as a resource tripwire** — `atrip_resource_name` is a canary URL; if it fails to load, the environment is suspect.
- **`isTrusted` is a first-class signal** — every event handler stamps `(d.isTrusted||"undefined").toString()` into the tag. Synthetic replay dies here.
- **`ADWCTFERR` = `"null-or-blank-doc"`** — the iframe probe explicitly detects `about:blank` / null `contentDocument.URL`, i.e. it's hunting for *blocked* iframes (CSP, sandbox, extension interference).
- **`CHUA` self-erase** — if the client-hint UA (`CHJUA`) matches the classic UA (`CHUA`), the redundant tag is *removed* before send. Bandwidth-aware dedup.
- **`bb_max_len:1E4`** — beacon body hard-capped at 10 KB; `bb_callback` is a pluggable exfil hook.
- **`enable_iframe:!1` by default** — the cross-doc probe is opt-in, but the code ships fully wired.
- **`P.decode` on ICE credentials** — STUN/TURN creds are base64-obfuscated in config, decoded at runtime, then re-encoded into `RTCSDP`. Two-layer encoding.

### 4. Builder Takeaway (Copy vs. Avoid)

**Copy:**
- Tag-per-signal with a fixed uppercase namespace — trivially greppable, diffable across versions.
- `isTrusted` stamping on every event — cheap, high-signal bot filter.
- `OfflineAudioContext` sawtooth+compressor combo — deterministic, fast, no user gesture.
- `MessageChannel` + blob-iframe handshake with `source:"wdp-msg-01"` — clean cross-context sync/async split.
- `bb_max_len` + `bb_callback` — decouple collection from transport.

**Avoid:**
- `navigator.h||navigator.m||navigator.i` battery fallback — dead legacy aliases, noise.
- `P.encode`/`P.decode` hand-rolled base64 — `btoa`/`atob` exist; the fallback is dead weight in modern targets.
- `ADWDRV` from `navigator.webdriver` alone — trivially spoofed; pair with `isTrusted` and iframe probe.
- `CHUA`/`CHJUA` dedup logic — fragile string compare, case-folded; a single UA-CH change breaks it silently.
- `atrip_resource_name:"/time.mp3"` — a hardcoded canary path is a fingerprint for *you*, not the client.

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

**Artifacts:** `results/demo-sweep.json`, `results/demo-identity.json`, `results/wdp-snare-5.2.2.js` (decoded sensor engine — named tags `ADWDRV`, `JLANGS`, `JCOX`, `BATL`, `CHUA`, `RTCSDP`, `PTYP`, `CLIP`, `PMDIMS`, `PDDIMS`, `ADWCTFERR`, `AXEL`, `AXINT`).

**Writeups:**
- `IOVATION_TRUVALIDATE_2026_12_01.md` — full chain, field map, proofs.

**Repo files:** `README.md`, `IOVATION_TRUVALIDATE_2026_12_01.md`, `package.json`, `scripts/`, `results/`.

**Deployment notes.** The demo (`demo.iovation.com`) is the cleanest controlled target; the same wdp.js snare (`mpsnare.iesnare.com/5.0.0/wdp.js`) loads on classmates.com (beacon target not captured on that property — the demo's Trustev API is the observable path). TransUnion runs it on its own site. The evercookie (`EvercookieId`) + `tsid` cookie pair is the persistence mechanism worth probing for replay across sessions — server-anchored per session, but the evercookie may allow a returning-device correlation.

Completes the bureau trio: Equifax=Kount ✅ · Amex=InAuth ✅ · **TransUnion=iovation/TruValidate ✅**.
- **Deep static RE companion (2026-12-05):** [`DEEP_STATIC_RE_2026_12_05.md`](DEEP_STATIC_RE_2026_12_05.md)
