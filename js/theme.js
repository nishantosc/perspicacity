import { store } from './store.js';
import { resolvedDark } from './fx.js';
// Looks that always use a light or dark base (index.html carries the same map to avoid a flash on load).
export const FORCED = { mono: 'dark', paper: 'light', ember: 'dark', ocean: 'dark', aurora: 'dark', forest: 'dark', terminal: 'dark', blueprint: 'dark', dune: 'light', obsidian: 'dark', neon: 'dark', nebula: 'dark', studio: 'light' };
const FORCE = FORCED;
export function applyTheme() {
  const st = store.get().settings, el = document.documentElement;
  let look = 'sky'; try { look = localStorage.getItem('pp.look') || 'sky'; } catch { }
  if (look === 'sky') delete el.dataset.look; else el.dataset.look = look;
  if (FORCE[look]) el.dataset.theme = FORCE[look];
  else if (st.theme === 'auto') delete el.dataset.theme; else el.dataset.theme = st.theme === 'time' ? (resolvedDark() ? 'dark' : 'light') : st.theme;
  el.dataset.ambience = st.ambience || 'full';
  el.dataset.text = st.textSize || 'normal';
  el.classList.toggle('reduce-motion', !!st.reduceMotion);
}
