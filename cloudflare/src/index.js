// ChatZonic matchmaker — PeerJS-protocol-compatible signalling on Cloudflare Workers + one Durable Object.
//
// What it does: lets two browsers swap the tiny WebRTC "hello" notes (OFFER / ANSWER / CANDIDATE) they need to
// connect directly. Chat messages and files NEVER pass through here — they go browser-to-browser.
//
// Protocol (same as the open-source PeerJS server, so the stock `peerjs` client works unchanged):
//   client → wss://HOST/peerjs?key=KEY&id=ID&token=TOKEN
//   server → {"type":"OPEN"}                        connected
//   server → {"type":"ID-TAKEN", ...}  then close   someone else is online with that ID
//   client → {"type":"HEARTBEAT"}                   every ~5 s
//   client → {"type":"OFFER|ANSWER|CANDIDATE|LEAVE", "dst":ID, "payload":{…}}
//   server → {"type":…, "src":ID, "dst":ID, "payload":{…}}   relayed to dst
//   server → {"type":"EXPIRE", "src":ID}            dst is not online (sent to the sender)
//
// Cost control: the Durable Object uses WebSocket Hibernation and answers HEARTBEATs with an automatic
// response, so it sleeps between real signalling messages. SQLite storage keeps the roster, which makes the
// class eligible for Cloudflare's free plan.
import { DurableObject } from 'cloudflare:workers';

const HEARTBEAT = '{"type":"HEARTBEAT"}';
const MAX_FRAME = 64 * 1024;       // signalling frames are a few KB; anything bigger is abuse
const MAX_PEERS = 500;             // far above the 10–50 friends this is built for
const TAKEOVER_AFTER = 12_000;     // an existing socket silent this long (≈2 missed heartbeats) is considered dead
const STALE_AFTER = 45_000;        // …and is removed entirely by the sweeper after this long
const SWEEP_EVERY = 20_000;
const ID_RE = /^[A-Za-z0-9]+(?:[ _-][A-Za-z0-9]+)*$/;      // PeerJS' own ID rule
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;
const RELAYED = new Set(['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE']);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const text = (t, status = 200) => new Response(t, { status, headers: { 'content-type': 'text/plain;charset=utf-8', 'cache-control': 'no-store', ...CORS } });
const tagOf = (key, id) => `p:${key}:${id}`;

function originAllowed(request, env) {
  const list = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return true;
  const origin = request.headers.get('Origin');
  return !origin || list.includes(origin);        // non-browser clients send no Origin
}

function randomId() {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!originAllowed(request, env)) return text('This website is not allowed to use this matchmaker.', 403);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const hub = () => env.HUB.get(env.HUB.idFromName('hub'));

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      if (!path.endsWith('/peerjs')) return text('Not found', 404);
      return hub().fetch(request);
    }
    if (path === '' || path === '/peerjs') {
      return json({ name: 'ChatZonic matchmaker', description: 'PeerJS-compatible signalling. Carries no messages or files.', ok: true });
    }
    if (path.endsWith('/peerjs/id')) return text(randomId());            // PeerJS asks this when no ID is chosen
    if (path.endsWith('/peerjs/peers')) return json([]);                  // discovery is deliberately disabled
    if (path === '/stats') return hub().fetch(request);                   // anonymous head-count only
    return text('Not found', 404);
  },
};

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Heartbeats are answered by the runtime without waking this object, so it can hibernate.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT, HEARTBEAT));
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS peers (key TEXT NOT NULL, id TEXT NOT NULL, token TEXT NOT NULL, connected_at INTEGER NOT NULL, PRIMARY KEY (key, id))'
    );
  }

  /* ---------- helpers ---------- */
  live(tag) {
    return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === 1 && !ws.deserializeAttachment()?.closed);
  }
  lastBeat(ws) {
    const a = ws.deserializeAttachment() || {};
    const auto = this.ctx.getWebSocketAutoResponseTimestamp(ws);
    return Math.max(a.openedAt || 0, a.beat || 0, auto ? auto.getTime() : 0);
  }
  retire(ws, code, reason) {
    const a = ws.deserializeAttachment();
    if (a) ws.serializeAttachment({ ...a, closed: true });
    try { ws.close(code, reason); } catch { /* already closed */ }
  }
  forget(a) {
    if (!a?.key) return;
    if (this.live(tagOf(a.key, a.id)).length === 0) {
      this.ctx.storage.sql.exec('DELETE FROM peers WHERE key = ? AND id = ?', a.key, a.id);
    }
  }
  async armSweeper() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY);
  }

  /* ---------- connection ---------- */
  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return json({ online: this.ctx.getWebSockets().filter((w) => w.readyState === 1).length });
    }
    const key = url.searchParams.get('key') || '';
    const id = url.searchParams.get('id') || '';
    const token = url.searchParams.get('token') || '';

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const reject = (type, payload) => {
      this.ctx.acceptWebSocket(server, ['rejected']);
      server.send(JSON.stringify(payload ? { type, payload } : { type }));
      server.close(1008, type);
      return new Response(null, { status: 101, webSocket: client });
    };

    if (!KEY_RE.test(key)) return reject('INVALID-KEY');
    if (!ID_RE.test(id) || id.length > 64 || !TOKEN_RE.test(token)) return reject('ERROR', { msg: 'Invalid ID or token' });

    const tag = tagOf(key, id);
    const now = Date.now();
    const existing = this.live(tag);
    // Same token = the same browser tab reconnecting. Silent for ≥12 s = a dead (zombie) socket. Both may be replaced.
    const blocker = existing.find((ws) => (ws.deserializeAttachment()?.token !== token) && now - this.lastBeat(ws) <= TAKEOVER_AFTER);
    if (blocker) return reject('ID-TAKEN', { msg: 'ID is taken' });
    if (!existing.length && this.ctx.getWebSockets().length >= MAX_PEERS) return reject('ERROR', { msg: 'Matchmaker is full' });
    for (const ws of existing) this.retire(ws, 4000, 'replaced');

    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment({ key, id, token, openedAt: now });
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO peers (key, id, token, connected_at) VALUES (?, ?, ?, ?)', key, id, token, now);
    server.send(JSON.stringify({ type: 'OPEN' }));
    await this.armSweeper();
    return new Response(null, { status: 101, webSocket: client });
  }

  /* ---------- messages ---------- */
  webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment();
    if (!a || a.closed) return;
    if (typeof message !== 'string' || message.length > MAX_FRAME) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'HEARTBEAT') {                 // normally answered automatically; this is the fallback path
      ws.serializeAttachment({ ...a, beat: Date.now() });
      return;
    }
    if (!RELAYED.has(msg.type) || typeof msg.dst !== 'string' || !ID_RE.test(msg.dst)) return;

    const target = this.live(tagOf(a.key, msg.dst))[0];
    if (target) {
      try { target.send(JSON.stringify({ type: msg.type, src: a.id, dst: msg.dst, payload: msg.payload })); return; } catch { /* fall through to EXPIRE */ }
    }
    if (msg.type !== 'LEAVE') ws.send(JSON.stringify({ type: 'EXPIRE', src: msg.dst }));
  }

  webSocketClose(ws, code, reason) {
    const a = ws.deserializeAttachment();
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch { /* already closed */ }
    this.forget(a);
  }
  webSocketError(ws) {
    const a = ws.deserializeAttachment();
    try { ws.close(1011, 'error'); } catch { /* already closed */ }
    this.forget(a);
  }

  /* ---------- sweeper: removes sockets that died without a close frame ---------- */
  async alarm() {
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a?.key) continue;
      if (ws.readyState !== 1 || now - this.lastBeat(ws) > STALE_AFTER) { this.retire(ws, 4001, 'stale'); this.forget(a); }
    }
    if (this.ctx.getWebSockets().some((w) => w.readyState === 1)) await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY);
  }
}
