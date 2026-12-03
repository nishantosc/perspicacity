// Sync across devices through a private GitHub Gist. Each device only needs one token (with the "gist" permission).
// The first device creates the gist; the others find it by itself. The token is kept on the device and is never synced.
import { h, toast } from './util.js';
import { store } from './store.js';

const CFG = 'pp.sync', API = 'https://api.github.com', FILE = 'perspicacity.json', DESC = 'Perspicacity sync';
const cfg = () => JSON.parse(localStorage.getItem(CFG) || '{}');
const setCfg = o => localStorage.setItem(CFG, JSON.stringify({ ...cfg(), ...o }));
export const syncConnected = () => !!cfg().token;

async function gh(path, init = {}) {
  const r = await fetch(API + path, { ...init, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cfg().token, 'Content-Type': 'application/json' } });
  if (!r.ok) { throw new Error(r.status === 401 ? 'GitHub rejected the token. Create a new one with the gist permission.' : r.status === 404 ? 'GitHub could not find the gist. Check the token has the gist permission.' : `GitHub error ${r.status}`); }
  return r.json();
}

// Progress only grows, so merging is safe: numbers take the larger value, flags the OR, lists the union, dates the later one.
export function merge(a, b) {
  if (b === undefined || b === null) return a;
  if (a === undefined || a === null) return b;
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
  if (typeof a === 'string' && typeof b === 'string') return /^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(a) && /^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(b) && b > a ? b : a;
  if (Array.isArray(a) && Array.isArray(b)) {
    const key = x => (x && typeof x === 'object' ? (x.id ?? JSON.stringify(x)) : x);
    const seen = new Map(a.map(x => [key(x), x]));
    for (const x of b) { const k = key(x); seen.set(k, seen.has(k) ? merge(seen.get(k), x) : x); }
    return [...seen.values()];
  }
  if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out = { ...a }; for (const k of Object.keys(b)) out[k] = merge(a[k], b[k]); return out;
  }
  return a;
}
// answers and checks are lists where the position means the question number, so they merge position by position.
function positional(a = {}, b = {}, or) {
  const out = {};
  for (const owner of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[owner] || [], y = b[owner] || [], n = Math.max(x.length, y.length);
    out[owner] = Array.from({ length: n }, (_, i) => or ? !!(x[i] || y[i]) : (x[i] ?? y[i] ?? null));
  }
  return out;
}
export function mergeInto(state, remote) {
  for (const k of Object.keys(remote || {})) {
    if (k === 'settings' || k === 'v' || k === 'created') continue; // settings stay per device
    state[k] = k === 'answers' ? positional(state[k], remote[k], false) : k === 'checks' ? positional(state[k], remote[k], true) : merge(state[k], remote[k]);
  }
}
const payload = () => { const { settings, ...rest } = store.get(); return JSON.stringify(rest); };
const hash = s => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return String(x); };

let busy = false;
async function findGist() {
  if (cfg().gistId) return cfg().gistId;
  const list = await gh('/gists?per_page=100');
  return list.find(g => g.description === DESC && g.files?.[FILE])?.id || null;
}
export async function syncNow({ quiet } = {}) {
  if (!syncConnected() || busy) return;
  busy = true;
  try {
    let id = await findGist();
    if (id) {
      const g = await gh('/gists/' + id), f = g.files?.[FILE];
      const text = f ? (f.truncated ? await (await fetch(f.raw_url)).text() : f.content) : '';
      if (text) store.update(s => mergeInto(s, JSON.parse(text)));
    }
    const body = payload(), files = { [FILE]: { content: body } };
    if (id) await gh('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files }) });
    else id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files }) })).id;
    setCfg({ gistId: id, last: new Date().toISOString(), error: '', hash: hash(payload()) });
    if (!quiet) toast('Synced');
  } catch (e) { setCfg({ error: e.message }); if (!quiet) toast('Sync failed: ' + e.message); }
  finally { busy = false; window.dispatchEvent(new Event('syncstate')); }
}

// Pull and merge on open, push shortly after changes, and push when the tab is hidden.
export function initSync() {
  if (!syncConnected()) return;
  syncNow({ quiet: true });
  let timer = 0;
  store.onChange(() => { if (busy) return; clearTimeout(timer); timer = setTimeout(() => { if (hash(payload()) !== cfg().hash) syncNow({ quiet: true }); }, 30000); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && syncConnected() && hash(payload()) !== cfg().hash) syncNow({ quiet: true }); });
}

// The card shown in Settings.
export function syncSettings() {
  const box = h('section', { class: 'card stack settings' });
  const draw = () => {
    const c = cfg();
    if (!c.token) {
      const tok = h('input', { type: 'password', placeholder: 'Paste a GitHub token', autocomplete: 'off', 'aria-label': 'GitHub token' });
      box.replaceChildren(h('h2', {}, 'Sync across devices'),
        h('p', { class: 'muted small' }, 'Keeps progress, saved bits and your journal the same on your phone and laptop, using a private gist in your own GitHub account. Create a token at ',
          h('a', { href: 'https://github.com/settings/tokens/new?scopes=gist&description=Perspicacity%20sync', target: '_blank', rel: 'noopener' }, 'github.com/settings/tokens'),
          ' with only the gist permission, then paste it here on each device.'),
        h('div', { class: 'row' }, tok, h('button', { class: 'btn primary', onclick: async () => { if (!tok.value.trim()) return; setCfg({ token: tok.value.trim(), gistId: '', hash: '', error: '' }); await syncNow(); initSync(); draw(); } }, 'Connect')));
    } else {
      box.replaceChildren(h('h2', {}, 'Sync across devices'),
        h('p', { class: 'small ' + (c.error ? 'bad' : 'muted') }, c.error || (c.last ? `Connected. Last synced ${new Date(c.last).toLocaleString()}.` : 'Connected. Syncing…')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => syncNow() }, 'Sync now'),
          h('button', { class: 'btn ghost', onclick: () => { localStorage.removeItem(CFG); toast('Sync disconnected on this device'); draw(); } }, 'Disconnect')));
    }
  };
  window.addEventListener('syncstate', draw);
  draw();
  return box;
}
