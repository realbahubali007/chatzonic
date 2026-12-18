# ChatZonic — final report

All numbers below come from a **clean checkout** (no node_modules): `npm ci && npm run build`, then `npm run test:setup`,
then each suite. Raw output is in `reports/test-output/`, screenshots in `reports/screenshots/`.

| # | Requirement | Result |
|---|---|---|
| 1 | `npm ci && npm run build` | passes (≈2.6 s). Initial JS ≈250 KB (sign-in page no longer downloads PeerJS) |
| 2 | Unit + integration (crypto, protocol, storage, engine, UI, **real WebRTC**) | 17/17, **0 skipped** (missing tools now FAIL loudly) |
| 3 | Real WebRTC, 2 clients + real signalling server: 50 ordered messages, multi-MB byte-exact file, drop + reconnect | passes (`tests/real.test.js`; also 50 messages over a data channel through the Worker) |
| 4 | Real-browser e2e (headless Chromium, production bundle, headers parsed from `netlify.toml`), desktop **and** phone touch viewport | 61/61. Sign-up via UI → connect → request → accept → quoted reply → typing → read ticks → 20 rapid msgs (median 18 ms desktop / 29 ms phone, UI press-to-DOM) → image → 2.5 MB file (SHA-256 identical) → reload keeps session + history. **0 console errors/warnings/failed requests** |
| 5 | Offline queue | in browser: friend's tab closed, 5 messages written, friend signs in again → all 5 arrive in order, no duplicates, marked delivered |
| 6 | Load tests | 18/18: root, `/repo-name/` (dist and docs/), `file://` single-file (incl. creating an account and opening lazy Settings), source served (a) with `docs/` → auto-redirect in ~150 ms, (b) without → on-screen explanation in ~40 ms, not blank |
| 7 | Screenshots, visually checked | desktop sign-in/chat/settings, phone sign-in/chat/modal. Defects found by looking and fixed: flare over wordmark, tap toolbar left open over a bubble, time pill on file card, "free forever" copy |
| 8 | Cloudflare Worker in real workerd (`wrangler dev`) with the real PeerJS client | 10/10 (OPEN, ID-TAKEN, relay with real data channel, EXPIRE, same-token reconnect, zombie takeover, 20 s idle/hibernation, bad requests) |

## Bugs found and fixed (details: `00-audit.md`)
Safety code could never match across devices · read ticks never sent for messages read before accepting · message could
vanish from view if chat opened mid-save · queued file could be overtaken by later text · offline "delete for everyone"
lost · saved empty helper hid build-time helper · blocked storage crashed sign-in · startup guard missing at repo root
(and waited 9 s) · notification icon 404 under sub-path · WebP on Safari · two tabs on one account · off-screen
sidebar kept focusable on phones · full-screen blend layers and blurred blobs (performance) · no failover · no Worker.

## Not verified / limits of this evidence
* **Not deployed to a real Cloudflare, GitHub, Netlify or Render account.** The Worker runs in workerd locally; the
  workflow and `render.yaml` are written but never executed. Free-plan quotas were reasoned about, not measured.
* The sandbox has **no internet**: tests used a local PeerJS server / the Worker, not the public PeerJS cloud, public
  STUN/TURN, or real NAT. Strict-network behaviour is untested.
* Headless Chromium here has no GPU, so **60 fps was not measured**. Performance work (removed blend layers and blur
  filters, paused animations in hidden tabs, lazy chunks) is reasoned, not benchmarked. Latency numbers are on loopback.
* Only Chromium was tested. Safari/Firefox were not run; the WebP fallback was tested by simulating Safari's behaviour.
* One earlier run of my worker test showed out-of-order messages while a stale `wrangler` from an interrupted run was
  alive; two clean runs with unique IDs, and the clean-checkout run, passed. I believe it was cross-talk, not proven.
* The "no internet" WebSocket error to 0.peerjs.com in the `file://` test is ignored by one explicit filter.
* Received attachments are unencrypted in IndexedDB; the session key lives in `sessionStorage` (see README).
