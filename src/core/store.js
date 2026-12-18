// Tiny reactive store (no extra dependency)
import { useSyncExternalStore } from 'react';

let state = {
  booting: true,
  session: null,          // { username }
  profile: null,          // { name, bio, avatar, color }
  settings: null,
  contacts: {},           // username → contact
  messages: {},           // username → message[] (loaded chats only)
  transfers: {},          // messageId → { done, total }
  activeChat: null,
  net: { status: 'offline', error: '' },
  ui: { modal: null, settingsTab: 'appearance', info: false, lightbox: null },
  toasts: [],
};
const subs = new Set();

export const getState = () => state;
export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  subs.forEach((f) => f());
}
export const setUI = (p) => setState((s) => ({ ui: { ...s.ui, ...p } }));
export function useStore(sel) {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => sel(state)
  );
}
