import { store } from './store.js';
import { resolvedDark } from './fx.js';
export function applyTheme() {
  const st = store.get().settings, el = document.documentElement;
  if (st.theme === 'auto') delete el.dataset.theme; else el.dataset.theme = st.theme === 'time' ? (resolvedDark() ? 'dark' : 'light') : st.theme;
  el.dataset.ambience = st.ambience || 'full';
  el.dataset.text = st.textSize || 'normal';
  el.classList.toggle('reduce-motion', !!st.reduceMotion);
}
