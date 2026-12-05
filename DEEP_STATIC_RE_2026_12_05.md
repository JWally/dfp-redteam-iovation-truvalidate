# Deep Static Bundle Teardown (2026-12-05)

> Companion static-RE pass over the local production JS/WASM bundles captured in this repository. Back to [README.md](README.md) · [Field Atlas](https://github.com/JWally/dfp-redteam-index/blob/main/guides/DEEP_BUNDLE_TEARDOWNS.md).

# Deep Static RE Teardown — `wdp-snare-5.2.2.js`

## 1. Headline Discovery

The 71,327-byte `wdp-snare-5.2.2.js` bundle is not a thin device-fingerprint shim — it's a **full behavioral telemetry engine** with 129 uppercase signal tags, a WebRTC ICE/STUN probe, an `OfflineAudioContext` audio fingerprint, a sandboxed `iframe`+`MessageChannel` cross-document probe, and a custom base64 codec (`P.encode`/`P.decode`) wrapping SDP and ICE credentials. The vendor (call it **Snare**) is harvesting *interaction physics* — pointer pressure, tangential pressure, acceleration, clipboard timing — not just static attributes.

## 2. Exact Unpacked Mechanics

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

## 3. Killer Quirks & Novelties

- **`/time.mp3` as a resource tripwire** — `atrip_resource_name` is a canary URL; if it fails to load, the environment is suspect.
- **`isTrusted` is a first-class signal** — every event handler stamps `(d.isTrusted||"undefined").toString()` into the tag. Synthetic replay dies here.
- **`ADWCTFERR` = `"null-or-blank-doc"`** — the iframe probe explicitly detects `about:blank` / null `contentDocument.URL`, i.e. it's hunting for *blocked* iframes (CSP, sandbox, extension interference).
- **`CHUA` self-erase** — if the client-hint UA (`CHJUA`) matches the classic UA (`CHUA`), the redundant tag is *removed* before send. Bandwidth-aware dedup.
- **`bb_max_len:1E4`** — beacon body hard-capped at 10 KB; `bb_callback` is a pluggable exfil hook.
- **`enable_iframe:!1` by default** — the cross-doc probe is opt-in, but the code ships fully wired.
- **`P.decode` on ICE credentials** — STUN/TURN creds are base64-obfuscated in config, decoded at runtime, then re-encoded into `RTCSDP`. Two-layer encoding.

## 4. Builder Takeaway (Copy vs. Avoid)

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
