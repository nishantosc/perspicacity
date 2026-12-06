// Settings block for the subscribable calendar feed (events.ics, rebuilt nightly by tools/events.mjs).
import { h, icon, toast } from './util.js';

export const feedUrl = () => new URL('events.ics', location.href.split('#')[0]).href;

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    // Fallback for browsers without clipboard access (e.g. a page not served over HTTPS).
    const ta = h('textarea', { readonly: true, style: { position: 'fixed', opacity: '0' } }, text);
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { }
    ta.remove(); return ok;
  }
}

export function calendarSettings() {
  const url = feedUrl();
  const field = h('input', { value: url, readonly: true, 'aria-label': 'Calendar feed address', style: { flex: '1', minWidth: '0' }, onfocus: e => e.target.select() });
  const copy = h('button', { class: 'btn small', onclick: async () => toast(await copyText(url) ? 'Calendar address copied' : 'Could not copy: select the address and copy it') }, icon('copy'), 'Copy');
  const steps = [
    ['Google Calendar', 'Other calendars → + → From URL, paste, Add calendar (on a computer; it then syncs to your phone).'],
    ['Apple Calendar', 'File → New Calendar Subscription, paste, Subscribe. On iPhone: Settings → Apps → Calendar → Calendar Accounts → Add Account → Other → Add Subscribed Calendar.'],
    ['Outlook', 'Add calendar → Subscribe from web, paste, Import.'],
  ];
  return h('section', { class: 'card stack settings' },
    h('h2', {}, 'Calendar feed'),
    h('p', { class: 'muted small' }, 'Rocket launches, eclipses, meteor showers and big chip and tech events for the year ahead, in your own calendar. Subscribe once and new dates appear by themselves; each event says what to watch for and links its source.'),
    h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Feed address'), h('div', { class: 'muted small' }, 'Updated every night.'))),
    h('div', { class: 'row', style: { gap: '.5rem', alignItems: 'center' } }, field, copy),
    h('div', { class: 'set-row' }, h('div', {},
      h('div', {}, 'How to subscribe'),
      h('ul', { class: 'muted small', style: { margin: '.35rem 0 0', paddingLeft: '1.1rem' } }, steps.map(([app, how]) => h('li', {}, h('strong', {}, app), ': ', how))),
      h('div', { class: 'muted small', style: { marginTop: '.35rem' } }, 'Google refreshes subscribed calendars only every several hours (sometimes up to a day), so a launch that slips may show its old time for a while. Apple and Outlook usually refresh sooner.'))));
}
