import { store } from './store.js';
import { resolvedDark } from './fx.js';
const FORCE = { mono: 'dark', paper: 'light', ember: 'dark', ocean: 'dark' };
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
