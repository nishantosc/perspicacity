// Floating mini-player: appears whenever something is being read aloud, on any page.
import { h, icon } from './util.js';
import { voiceChip } from './voicepick.js';
import { readerState, pauseReading, resumeReading, stopReading, setReadRate, sleepLeft, setSleep } from './listen.js';
import { toast } from './util.js';

const RATES = [0.8, 1, 1.15, 1.3, 1.5, 1.75];
const SLEEP = [0, 15, 30, 45, 60];

export function initReadBar() {
  if (document.querySelector('.rbar')) return;
  const label = h('span', { class: 'rbar-label small' });
  const toggle = h('button', { class: 'btn small primary', 'aria-label': 'Pause' }, icon('player-pause'));
  const speed = h('button', { class: 'btn small', 'aria-label': 'Reading speed' }, '1×');
  const stop = h('button', { class: 'btn small', 'aria-label': 'Stop reading' }, icon('player-stop'));
  const prev = h('button', { class: 'btn small rbar-skip', 'aria-label': 'Previous' }, icon('player-skip-back'));
  const next = h('button', { class: 'btn small rbar-skip', 'aria-label': 'Next' }, icon('player-skip-forward'));
  const sleep = h('button', { class: 'btn small rbar-sleep', 'aria-label': 'Sleep timer', title: 'Sleep timer: stop reading after a while' }, icon('moon'));
  const bar = h('div', { class: 'rbar', role: 'region', 'aria-label': 'Reading controls' }, icon('volume'), label, prev, toggle, next, speed, sleep, voiceChip({ cls: 'btn small', compact: true }), stop);
  const draw = () => {
    const s = readerState();
    bar.classList.toggle('on', s.active);
    if (!s.active) return;
    label.textContent = s.label;
    toggle.replaceChildren(icon(s.paused ? 'player-play' : 'player-pause'));
    toggle.setAttribute('aria-label', s.paused ? 'Resume' : 'Pause');
    speed.textContent = `${s.rate}×`;
    prev.hidden = !s.prev && !s.next; next.hidden = !s.prev && !s.next;
    prev.disabled = !s.prev; next.disabled = !s.next;
    const left = sleepLeft(); sleep.classList.toggle('on', !!left);
    sleep.replaceChildren(icon('moon'), left ? h('span', { class: 'rbar-sleep-n' }, `${left}m`) : '');
  };
  toggle.onclick = () => (readerState().paused ? resumeReading() : pauseReading());
  speed.onclick = () => setReadRate(RATES[(RATES.indexOf(readerState().rate) + 1) % RATES.length] || 1);
  stop.onclick = () => stopReading();
  prev.onclick = () => readerState().prev?.();
  next.onclick = () => readerState().next?.();
  sleep.onclick = () => {
    const left = sleepLeft(), cur = left ? (SLEEP.find(m => m >= left) || 60) : 0, n = SLEEP[(SLEEP.indexOf(cur) + 1) % SLEEP.length];
    setSleep(n); toast(n ? `Sleep timer: stops in ${n} min` : 'Sleep timer off');
  };
  window.addEventListener('sleepchange', draw);
  setInterval(() => { if (sleepLeft()) draw(); }, 30000);
  window.addEventListener('readstate', draw);
  document.body.append(bar);
  draw();
}
