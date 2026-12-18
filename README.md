# ChatZonic

A free, private, peer-to-peer chat site for small circles of friends (10–50 people).

* Messages and files travel **directly between browsers** (WebRTC), end-to-end encrypted (X25519 + XSalsa20-Poly1305 via TweetNaCl, on top of WebRTC's own DTLS).
* **No server stores messages, files or user data.** Chats live only in each person's browser (IndexedDB). Clearing site data erases the history. An account is just *username + password*; your keys are derived from them (PBKDF2, 250 000 rounds) on your device.
* A tiny **matchmaker** (WebRTC signalling) introduces two browsers to each other. It carries **no** messages or files.
* Static front end (React + Vite). Hosting: GitHub Pages and/or Netlify. Matchmaker: Cloudflare Worker (free), with Render and the public PeerJS cloud as fallbacks.

> **Read "Honest limits" at the bottom before you tell friends it is perfect.**

---

## 1. Put the site online

You do not need to build anything on your computer. Pick **one** option.

### A. GitHub Pages — automatic (recommended)
1. Create a repository on GitHub and push **the folder that contains `package.json`** to the `main` branch (the `.github/workflows/deploy.yml` file must be included).
2. Repo → **Settings → Pages → Build and deployment → Source: _GitHub Actions_**.
3. Repo → **Actions** tab → wait for **Deploy to GitHub Pages** to turn green (about a minute). The workflow runs the unit tests, then builds and publishes.
4. Open `https://YOUR-NAME.github.io/REPO-NAME/`. Every later push redeploys.

### B. GitHub Pages — no Actions (`/docs` folder, already built)
1. Push the folder. It already contains a ready-built `docs/`.
2. Repo → **Settings → Pages → Source: Deploy from a branch → Branch `main`, folder `/docs` → Save.**
3. After you change code: `npm ci && npm run build:pages`, commit `docs/`, push.

### C. GitHub Pages — "Deploy from a branch / (root)" by mistake
A browser cannot run source code, so this normally gives a blank page. ChatZonic ships a startup guard (`boot-check.js`, also at the repo root) that detects this and **automatically sends visitors to `./docs/`**; if there is no `docs/`, it shows a plain-language explanation. (Tested.)

### D. Netlify
1. Push the repo to GitHub (as above).
2. [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub** → pick the repo. Build settings come from `netlify.toml` (`npm run build`, publish `dist`, security headers included). Click **Deploy**.
3. Or drag the pre-built `dist/` folder onto <https://app.netlify.com/drop>.

### E. No hosting at all
Double-click **`offline/ChatZonic.html`** — one self-contained file that works from `file://`. Friends still need the matchmaker to find each other over the internet.

HTTPS is required for encryption and WebRTC. GitHub Pages and Netlify provide it.

---

## 2. The matchmaker (connection helper)

Out of the box ChatZonic uses the free **public PeerJS cloud** (`0.peerjs.com`). It works but is best-effort and shared. For something you control, run your own — it is free and takes ~5 minutes.

**Failover order (automatic):** your own helper → public PeerJS cloud. If your helper is unreachable twice in a row the app switches to the next one, and checks every minute whether your helper is back so everybody ends up on the same one again. Turn the fallback off in *Settings → Network → "Fall back to the public PeerJS cloud"*.

> Friends only find each other if they use the **same** helper. Set it once at build time (below) so everybody gets it automatically.

### Option 1 (recommended): Cloudflare Worker + Durable Object — `cloudflare/`
Implements the PeerJS signalling protocol (OPEN, ID-TAKEN, OFFER, ANSWER, CANDIDATE, LEAVE, EXPIRE, HEARTBEAT). WebSocket Hibernation + SQLite-backed Durable Object, which is what the Cloudflare **free** plan supports. It forwards only the tiny connection "hello" notes.

**With wrangler (command line):**
1. Install Node 20+. Make a free account at <https://dash.cloudflare.com/sign-up>.
2. ```bash
   cd cloudflare
   npm install
   npx wrangler login        # opens the browser once
   npx wrangler deploy
   ```
3. Wrangler prints your URL, e.g. `https://chatzonic-matchmaker.YOUR-SUBDOMAIN.workers.dev`. Check it: opening it shows `{"name":"ChatZonic matchmaker",…"ok":true}`.
4. Optional lock-down: in `cloudflare/wrangler.toml` set `ALLOWED_ORIGINS = "https://YOUR-NAME.github.io"` (comma-separate several) and run `npx wrangler deploy` again.

**With the Cloudflare dashboard (no command line):** *Workers & Pages → Create → Import a repository* → choose your GitHub repo → set **Root directory** to `cloudflare` → deploy command `npx wrangler deploy`. (Durable Objects need the migration in `wrangler.toml`, which is why the code-editor "Quick edit" route is not suitable.)

**Tell the site to use it** (host only — no `https://`, no path):

| Where | What to set |
|---|---|
| GitHub Actions | Repo → **Settings → Secrets and variables → Actions → Variables → New repository variable**: `VITE_PEER_HOST` = `chatzonic-matchmaker.YOUR-SUBDOMAIN.workers.dev`, `VITE_PEER_PORT` = `443`, `VITE_PEER_SECURE` = `true`. Re-run the workflow. |
| Netlify | **Site configuration → Environment variables** → same three names → trigger a new deploy. |
| Local build | `VITE_PEER_HOST=… VITE_PEER_PORT=443 VITE_PEER_SECURE=true npm run build` |
| One person, in the app | **Settings → Network → Connection helper** (host, port 443, Secure on) → Apply. |

### Option 2 (fallback): Render — `server/` + `render.yaml`
1. Push the repo to GitHub. Render → **New → Blueprint** → pick the repo (it reads `render.yaml`), or **New → Web Service** with root directory `server`, build `npm install`, start `npm start`.
2. Use `your-service.onrender.com`, port `443`, Secure on, exactly as in the table above.
3. Free Render services sleep when idle (first connection can take ~30 s). That is why Cloudflare is recommended.

### Option 3: the public PeerJS cloud
Nothing to do. It is the automatic last resort.

---

## 3. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Blank page on GitHub | Pages is serving source files. Settings → Pages → Source = **GitHub Actions** (or branch + `/docs`). The guard will usually redirect you to `/docs` or explain on screen. |
| "A secure connection is needed" | Open the `https://` address (or `localhost`). |
| "Browser storage is blocked" | Leave private/incognito mode and allow site data. |
| "…is already open in another tab" | One account = one live tab per browser. Close the other tab; this one connects automatically. |
| "already online in another tab or device" (after a few retries) | The account is open on another device, or a crashed tab is still held by the helper. Wait ~15 s. |
| Friend shows offline but is online | Both must be signed in on the **same helper** (Settings → Network shows which). Use *Reconnect*. |
| "Connection helper unreachable" | The app retries, then falls back to the public cloud. Check your Worker URL opens in a browser. |
| Messages stay on the clock icon | The friend is offline. They are sent automatically, in order, when you are both online. |
| Works on Wi-Fi, not on mobile data | Strict carrier NAT. Keep **Relay = Public**, or add your own TURN server in Settings → Network. |
| Sign-in says "first time this device has seen @user" | Normal on a new device: same username + password recreates the same identity, but history does not move (use Backup/Restore). |
| Forgot password | Cannot be recovered — nothing anywhere could reset it. |
| Old version after a redeploy | Hard-refresh (Ctrl/Cmd+Shift+R). |

Settings → Network → **Run self-check** tests HTTPS, crypto, WebRTC, storage, every matchmaker in the failover list, STUN and TURN, and tells you what to fix.

---

## 4. Run the tests

```bash
npm ci                     # app + unit tests
npm run test:setup         # one time: installs the heavy test tools (Chromium, WebRTC, wrangler)
npm run test:unit          # crypto, protocol, storage, engine, UI smoke, real WebRTC (no skips)
npm run test:worker        # Cloudflare Worker in the real workerd runtime + real PeerJS client
npm run test:browser       # two real Chromium sessions: desktop and phone, production bundle, Netlify headers
npm run test:loads         # root, /repo-name/, docs/, file:// offline build, source-served
npm run test:all           # everything
```
Test reports and screenshots are in `reports/`.

## 5. Develop
```bash
npm ci
npm run dev                # http://localhost:5173
npm run build              # → dist/
npm run build:all          # dist/ + offline/ChatZonic.html + docs/
```
Layout: `src/core` (logic, no UI), `src/components` (UI), `src/styles` (plain CSS in separate files; `vivid.css` is the colour layer, `premium.css` the glass/flare layer), `cloudflare/` (matchmaker Worker), `server/` (Node fallback), `tests/`, `docs/` (pre-built for Pages), `dist/`, `offline/`.

---

## Honest limits
* **Both people must be online at the same time**, at least briefly, for a message to be delivered. There is no server to hold it. Until then it waits (with a clock icon) on your device and is sent automatically, in order, without duplicates.
* **No provider can promise "free forever".** Cloudflare, GitHub, Netlify, Render and PeerJS can change or end free plans. The design keeps the cost of switching low: the site is static and the matchmaker is ~200 lines.
* **TURN may be needed on strict networks** (some mobile carriers, offices, schools). The default public relay is free and best-effort; for guaranteed reach add your own TURN server.
* Forgotten passwords cannot be recovered. Clearing site data deletes the history (use encrypted Backup/Restore; attachments are not included in backups).
* Received attachments are stored unencrypted in the browser's IndexedDB (message text is encrypted at rest).
* The signed-in session key is kept in `sessionStorage` so a reload keeps you signed in; code running in the page could read it.
* Usernames are claimed first-come on the helper while online. Public keys are pinned on first contact and a changed key blocks the chat with a warning; compare **safety codes** (identical on both phones) to be sure.
* Image format: WebP is used where the browser can encode it; Safari falls back to JPEG automatically. Profile photos are always JPEG.
