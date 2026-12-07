// Floating mini-player: appears whenever something is being read aloud, on any page.
import { h, icon } from './util.js';
import { voiceChip } from './voicepick.js';
import { readerState, pauseReading, resumeReading, stopReading, setReadRate } from './listen.js';

const RATES = [0.8, 1, 1.15, 1.3, 1.5, 1.75];

export function initReadBar() {
  if (document.querySelector('.rbar')) return;
  const label = h('span', { class: 'rbar-label small' });
  const toggle = h('button', { class: 'btn small primary', 'aria-label': 'Pause' }, icon('player-pause'));
  const speed = h('button', { class: 'btn small', 'aria-label': 'Reading speed' }, '1×');
  const stop = h('button', { class: 'btn small', 'aria-label': 'Stop reading' }, icon('player-stop'));
  const bar = h('div', { class: 'rbar', role: 'region', 'aria-label': 'Reading controls' }, icon('volume'), label, toggle, speed, voiceChip({ cls: 'btn small', compact: true }), stop);
  const draw = () => {
    const s = readerState();
    bar.classList.toggle('on', s.active);
    if (!s.active) return;
    label.textContent = s.label;
    toggle.replaceChildren(icon(s.paused ? 'player-play' : 'player-pause'));
    toggle.setAttribute('aria-label', s.paused ? 'Resume' : 'Pause');
    speed.textContent = `${s.rate}×`;
  };
  toggle.onclick = () => (readerState().paused ? resumeReading() : pauseReading());
  speed.onclick = () => setReadRate(RATES[(RATES.indexOf(readerState().rate) + 1) % RATES.length] || 1);
  stop.onclick = () => stopReading();
  window.addEventListener('readstate', draw);
  document.body.append(bar);
  draw();
}
