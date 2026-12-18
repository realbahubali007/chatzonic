# Step 0 — Audit of the uploaded project (before any change)

Method: unzipped, read every source file, `npm ci`, `npm run build`, `vitest run`, then ran the existing
real-browser test (`tests/browser/run.mjs`) and the two WebRTC tests that were silently *skipped* because
`@roamhq/wrtc` / `peer` were not installed.

## Baseline (what already worked)
| Check | Result |
|---|---|
| `npm ci && npm run build` | OK (2.3 s) |
| `vitest run` (default) | 3 passed, **2 skipped** (the real-WebRTC tests skip silently when optional packages are missing) |
| Real WebRTC (wrtc + PeerServer) | passes once the packages are installed |
| Browser e2e, desktop, local PeerServer | passes, 0 console errors, median latency 11 ms |

## Bugs and risks found
Missing deliverables
1. **No Cloudflare matchmaker at all** (`cloudflare/` absent) — the brief's main hosting item.
2. **No failover** between a custom helper and the public PeerJS cloud (only a single host setting).
3. **Test tooling not declared**: puppeteer / chromium / peer / wrtc are `npm i --no-save` extras, so a clean
   `npm ci` cannot run the real tests, and two of them skip without telling you.
4. No tests for: offline queue in a real browser, phone viewport, sub-path / `file://` / source-served loads,
   throttled-save flush, ordering of timestamps, WebP fallback. No screenshots were ever produced.
5. No `cloudflare`/`server` test; no deploy docs for Cloudflare or Render.

Correctness bugs
6. **Safety code is wrong.** `fingerprint(theirPub)` shows each side the *other* person's key, so the two
   screens can never match — the "compare codes" instruction in the UI cannot succeed.
7. **Offline "delete for everyone" is lost.** The `del` frame is fire-and-forget; if the friend is offline the
   message stays on their device forever.
8. **File message can overtake later text.** `deliverFile` awaits IndexedDB *before* sending its header, so on
   reconnect a file queued first may arrive after text queued later (order not preserved).
9. **Saved helper setting shadows the build-time default.** A user whose stored settings contain
   `server.host = ''` never picks up `VITE_PEER_HOST` after you redeploy with one.
10. **Blocked storage crashes sign-in.** `AuthPage` reads `localStorage` inside a `useState` initialiser with no
    try/catch (Safari private mode / blocked cookies throws → blank screen).
11. **Notification icon uses an absolute `/favicon.svg`**, which 404s under a sub-path (GitHub project pages).
12. **Image format**: default `webp`; Safari cannot encode it and silently returns PNG (much larger).
13. **Two tabs, same account** only handled by the signalling server's ID-TAKEN, causing a retry storm.
14. **Startup guard is not shipped in the repo root.** Root `index.html` references `./boot-check.js`, but the file
    lives only in `public/`, so when GitHub Pages serves the *source* the guard script 404s and the user gets only
    a CSS hint after 6 s. The guard also waits 9 s even when it already knows a script failed to load.
15. Settings: `server` form has no failover switch; Lite mode exists only as a preset button.

Performance / quality risks
16. Two full-screen `mix-blend-mode: overlay` noise layers and `mix-blend-mode: screen` on the hero flare force
    per-frame blending; four 70 px `filter: blur` blobs are re-rastered. All cheap to replace.
17. `peerjs` (89 KB) is loaded before the sign-in page can render although it is only needed after login;
    Settings/Profile/Emoji code is in the main bundle.
18. Animations keep running in background tabs.

Accepted risks (documented, not changed)
- The signed-in session is kept in `sessionStorage` (tab-scoped) so a reload keeps you signed in; it holds the
  derived key seed. Anything running in the page could read it, which is inherent to "reload keeps session".
- Received attachments are stored unencrypted in IndexedDB (message text is encrypted at rest).
- Public TURN (openrelay) is best-effort.
