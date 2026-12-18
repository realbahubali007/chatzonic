// Network constants and helper selection. No PeerJS import here, so the sign-in page never has to download it.
export const PREFIX = 'chatzonic-';
export const CHUNK = 48 * 1024;          // file bytes per binary frame (a sealed frame stays well under 64 KB)
export const MAX_FRAME = 60000;          // refuse to send any text frame bigger than this

const OPEN_RELAY = ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'];
const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

export function buildIce(settings = {}) {
  const r = settings.relay || { mode: 'public' };
  const ice = [...STUN];
  if (r.mode === 'public') ice.push({ urls: OPEN_RELAY, username: 'openrelayproject', credential: 'openrelayproject' });
  else if (r.mode === 'custom' && r.url) ice.push({ urls: r.url.split(',').map((s) => s.trim()).filter(Boolean), username: r.user || undefined, credential: r.pass || undefined });
  return ice;
}

export const PUBLIC_HELPER = { host: '0.peerjs.com', port: 443, path: '/', secure: true, key: 'peerjs', label: 'public PeerJS cloud' };

// Ordered list of matchmakers to try: your own helper first, then the public PeerJS cloud (unless switched off).
export function helperList(settings = {}) {
  const s = settings.server || {};
  const list = [];
  const host = (s.host || '').trim();
  if (host) list.push({ host, port: Number(s.port) || 443, path: s.path || '/', secure: s.secure !== false, key: s.key || 'peerjs', label: host });
  if (!list.length || (s.fallback !== false && host !== PUBLIC_HELPER.host)) list.push(PUBLIC_HELPER);
  return list;
}

export const helperUrl = (h) => `${h.secure ? 'https' : 'http'}://${h.host}${(h.secure ? h.port === 443 : h.port === 80) ? '' : ':' + h.port}${h.path || '/'}`;
