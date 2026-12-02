// Phishing spotter: 15 fictional emails, texts and login pages. Swipe or tap: legit or phish? Then see the tells.
export const meta = { id: 'phishing-spotter', title: 'Phish or legit?' };

// All brands, people, numbers and domains below are made up for this game.
// Markup: {{key|text}} marks a tell (or a good sign) explained in `tells[key]`.
const ITEMS = [
  {
    kind: 'email', verdict: 'phish',
    from: 'PayLoop Support', addr: '{{domain|support@paylo0p-security.com}}',
    subject: 'Your account has been limited',
    body: ['{{greet|Dear Customer,}}', 'We noticed unusual activity on your PayLoop account. To protect you, some features are locked.', 'If you do not confirm your identity, your account will be {{urgent|permanently suspended within 24 hours}}.'],
    link: { text: 'Restore access', href: 'http://paylo0p-security.com.verify-id.top/login', tell: 'link' },
    tells: {
      domain: 'Lookalike sender: "paylo0p" uses a zero instead of the letter o, plus an extra "-security".',
      greet: 'Generic greeting. A service you use knows your name.',
      urgent: 'Manufactured urgency: a countdown is there to stop you thinking.',
      link: 'The button really goes to verify-id.top. Read a web address from the right: the part just before the first single slash is the owner.',
    },
  },
  {
    kind: 'email', verdict: 'legit',
    from: 'Northwind Bank', addr: '{{domain|noreply@northwindbank.com}}',
    subject: 'Your November statement is ready',
    body: ['{{name|Hi Sam,}}', 'Your statement for the account {{last4|ending 4821}} is ready.', 'To view it, {{nolink|open the Northwind app, or type northwindbank.com into your browser yourself}}. We will never ask for your password by email.'],
    tells: {
      domain: 'The sender domain is the bank\'s real one (in this game: northwindbank.com).',
      name: 'Uses your actual name.',
      last4: 'Shows only the last four digits, which proves they know your account without exposing it.',
      nolink: 'No link to click: it tells you to go to the app or type the address yourself. That is exactly the safe habit.',
    },
  },
  {
    kind: 'sms', verdict: 'phish',
    from: '+1 555 0143',
    body: ['Parcelly: your parcel is on hold at our depot due to an {{fee|unpaid 1.99 shipping fee}}. Pay {{urgent|today}} or it will be returned: {{domain|parcelly-redelivery.info/pay}}'],
    context: 'You are not expecting a parcel.',
    tells: {
      fee: 'A tiny fee is the hook. The real prize is your card number, typed into their page.',
      urgent: 'Deadline pressure again.',
      domain: 'Not Parcelly\'s domain: anyone can register "parcelly-redelivery.info".',
    },
  },
  {
    kind: 'sms', verdict: 'legit',
    from: 'HexaMobile',
    body: ['Your Hexa Mobile sign-in code is 482 913. {{never|Do not share this code with anyone. Hexa staff will never ask for it.}}'],
    context: '{{ctx|You just tapped "Send me a code" in the Hexa app.}}',
    tells: {
      ctx: 'You asked for it seconds ago. Expected messages are far safer than surprise ones.',
      never: 'It warns you not to share the code and contains no link. (If you get a code you did not ask for, someone may be trying your password: never pass it on.)',
    },
  },
  {
    kind: 'login', verdict: 'phish',
    url: 'https://{{domain|cloudnest.com-secure-login.app}}/signin',
    brand: 'Cloudnest',
    body: ['Your session expired. Sign in to view the file shared with you: {{bait|Salary_review_2025.xlsx}}'],
    context: 'You opened a link from an email titled "Document shared with you".',
    tells: {
      domain: 'The real site is "com-secure-login.app". Everything to the left (cloudnest.com) is just a label the attacker chose.',
      bait: 'Juicy bait. A salary file is designed to make you curious enough to type your password.',
      lock: 'The padlock only means the connection is encrypted. Scam sites get padlocks too.',
    },
    lockTell: 'lock',
  },
  {
    kind: 'login', verdict: 'legit',
    url: 'https://accounts.{{domain|streamly.com}}/login',
    brand: 'Streamly',
    body: ['Sign in to keep watching.'],
    context: '{{ctx|You typed streamly.com into the address bar yourself and tapped Sign in.}}',
    tells: {
      domain: 'The address ends in streamly.com, then a single slash. "accounts." in front is a normal subdomain the owner controls.',
      ctx: 'You navigated there yourself instead of following a link.',
    },
  },
  {
    kind: 'email', verdict: 'phish',
    from: 'IT Service Desk', addr: '{{domain|it-support@larkspur-co.net}}',
    subject: 'Mailbox quota exceeded (99%)',
    body: ['Your mailbox is 99% full. {{threat|New incoming mail will be deleted}} unless you validate your account today.'],
    link: { text: 'Validate my mailbox', href: 'https://larkspur-co.net/owa/validate', tell: 'link' },
    context: 'You work at Larkspur Ltd. Its real email domain is larkspur.co.',
    tells: {
      domain: 'Lookalike of your own company: larkspur-co.net is not larkspur.co.',
      threat: 'A threat to make you act fast.',
      link: 'Asks you to "validate" by typing your work password on an outside site.',
    },
  },
  {
    kind: 'email', verdict: 'phish',
    from: 'Dana Ruiz (CEO)', addr: '{{domain|dana.ruiz.office@mailbox-free.com}}',
    subject: 'Quick favour',
    body: ['Are you at your desk? I need you to {{task|buy six 100-dollar gift cards}} for a client. I will pay you back today.', '{{secret|Please keep this between us}}, it is a surprise. I am in meetings all day so {{urgent|just email me the codes asap}}.'],
    context: 'Dana really is your CEO.',
    tells: {
      domain: 'Your CEO would not use a free personal mailbox for company business.',
      task: 'Gift cards are untraceable cash. Nobody legitimate pays clients with them.',
      secret: 'Secrecy stops you from checking with anyone.',
      urgent: 'Urgent and unreachable: "in meetings all day" means you cannot call to check. (Note: no link at all. Phishing does not always need one.)',
    },
  },
  {
    kind: 'email', verdict: 'legit',
    from: 'Westbrook University Timetabling', addr: '{{domain|timetabling@westbrook.ac.uk}}',
    subject: 'Your timetable for next term',
    body: ['Hi Sam,', 'Your timetable for spring term is now published. {{calm|Nothing to do right now}}: check it before teaching starts on 12 January.'],
    link: { text: 'View timetable', href: 'https://portal.westbrook.ac.uk/timetable', tell: 'link' },
    context: 'You are a student at Westbrook. Its domain is westbrook.ac.uk.',
    tells: {
      domain: 'Sender matches your university\'s real domain.',
      calm: 'No pressure, no threat, a sensible date.',
      link: 'The link goes to portal.westbrook.ac.uk, the same organisation that sent it.',
    },
  },
  {
    kind: 'sms', verdict: 'phish',
    from: '+1 555 0199',
    body: ['NORTHWIND BANK: a payment of {{scare|849.00 to ELECTRO-WORLD}} was attempted on your card. If this was NOT you, call our fraud team now on {{number|+1 555 0177}}.'],
    tells: {
      scare: 'A scary charge to make you panic.',
      number: 'Callback phishing: the number is the scammer\'s. Always call the number printed on the back of your card, never one from the message.',
    },
  },
  {
    kind: 'email', verdict: 'phish',
    from: 'Streamly', addr: 'billing@streamly.com',
    subject: 'Payment declined: update your details',
    body: ['{{greet|Dear Valued Member,}}', 'We could not process your last payment. Update your billing details to avoid interruption.'],
    link: { text: 'Update payment', href: 'http://streamly-billing-update.co/acc', tell: 'link' },
    tells: {
      greet: 'Generic greeting.',
      link: 'The sender address looks perfect, but sender names and addresses can be faked. The link is the giveaway: streamly-billing-update.co is not streamly.com.',
    },
  },
  {
    kind: 'email', verdict: 'legit',
    from: 'PayLoop', addr: '{{domain|service@payloop.com}}',
    subject: 'You sent 25.00 to Alex Chen',
    body: ['Hi Sam, you sent 25.00 to Alex Chen.', 'Transaction ID 7HQ2-91KD. {{nolink|If you do not recognise this, open the PayLoop app}} and tap Help.'],
    context: '{{ctx|You paid Alex for concert tickets yesterday.}}',
    tells: {
      domain: 'Real PayLoop domain (in this game: payloop.com).',
      nolink: 'Sends you to the app, not to a link.',
      ctx: 'It matches something you actually did.',
    },
  },
  {
    kind: 'login', verdict: 'phish',
    url: 'https://{{domain|northwindbаnk.com}}/secure',
    brand: 'Northwind Bank',
    body: ['Your card has been temporarily frozen. Sign in to unfreeze it.'],
    context: '{{ctx|You arrived here by tapping a link in an email that said your card was frozen.}}',
    tells: {
      domain: 'A homograph: the "a" in "bank" is a Cyrillic letter that looks identical. Behind the scenes the browser sees PUNY. Almost nobody can spot this by eye; a password manager will refuse to autofill here.',
      ctx: 'The real lesson: you got here from an alarming email. Open your bank\'s app yourself instead.',
    },
  },
  {
    kind: 'sms', verdict: 'legit',
    from: 'Parcelly',
    body: ['Parcelly: your parcel from Lumen Books arrives today between 13:00 and 15:00. Track it: {{domain|parcelly.com/t/8KD2QX}}'],
    context: '{{ctx|You ordered a book from Lumen Books on Monday.}}',
    tells: {
      ctx: 'Expected: it matches an order you placed.',
      domain: 'The link is on Parcelly\'s own domain and asks for nothing: no payment, no password.',
    },
  },
  {
    kind: 'email', verdict: 'phish',
    from: 'National Revenue Service', addr: '{{domain|refunds@nrs-gov-refund.com}}',
    subject: 'You are owed a tax refund of 412.60',
    body: ['Our records show you overpaid tax last year. {{good|You are owed 412.60.}}', 'Claim your refund {{urgent|within 48 hours}} or it will be cancelled.'],
    link: { text: 'Claim refund', href: 'https://nrs-gov-refund.com/claim', tell: 'domain' },
    tells: {
      domain: 'A ".com" pretending to be government. Tax offices do not hand out refunds through email links.',
      good: 'Free money is the bait.',
      urgent: 'A deadline on free money: the oldest trick there is.',
    },
  },
];

const RANKS = [
  [15, 'Human firewall', 'Perfect. Scammers should give up on you.'],
  [13, 'Sharp eye', 'You catch nearly everything.'],
  [10, 'Careful clicker', 'Good instincts, a few slipped past.'],
  [7, 'Getting there', 'Replay and hunt for the tells first.'],
  [0, 'Bait magnet', 'Everyone starts here. Play again: you will improve fast.'],
];

const CSS = `
.ps .ps-top{display:flex;justify-content:space-between;align-items:center;gap:.5rem;font-variant-numeric:tabular-nums}
.ps .ps-score{font-size:1.4rem;font-weight:700}
.ps .ps-streak{font-weight:600;color:var(--warn)}
.ps .ps-streak.pulse{animation:ps-pulse .5s}
.ps .ps-prog{height:6px;background:var(--surface-2);border-radius:99px;overflow:hidden}
.ps .ps-prog>div{height:100%;background:var(--accent);transition:width .3s}
.ps .ps-stage{position:relative;touch-action:pan-y}
.ps .ps-card{position:relative;background:var(--surface);border:2px solid var(--border);border-radius:var(--radius);padding:.85rem;user-select:none;-webkit-user-select:none;transition:transform .25s,border-color .2s;will-change:transform;box-shadow:0 2px 10px rgba(0,0,0,.06)}
.ps .ps-card.drag{transition:none}
.ps .ps-card[data-lean=legit]{border-color:var(--good)}.ps .ps-card[data-lean=phish]{border-color:var(--bad)}
.ps .ps-card.enter{animation:ps-in .3s ease}
.ps .ps-stamp{position:absolute;bottom:.6rem;right:.6rem;z-index:2;font-weight:800;letter-spacing:.06em;padding:.1rem .5rem;border:3px solid;border-radius:8px;transform:rotate(8deg);opacity:0;transition:opacity .15s;pointer-events:none;background:var(--surface)}
.ps .ps-stamp.legit{color:var(--good);left:.6rem;right:auto;transform:rotate(-8deg)}.ps .ps-stamp.phish{color:var(--bad)}
.ps .ps-meta{font-size:.82rem;line-height:1.45;border-bottom:1px solid var(--border);padding-bottom:.5rem;margin-bottom:.55rem;word-break:break-word}
.ps .ps-meta b{font-weight:600}
.ps .ps-body p{margin:0 0 .5rem;font-size:.95rem}
.ps .ps-link{all:unset;cursor:pointer;display:inline-block;background:var(--accent);color:#fff;padding:.5rem 1rem;border-radius:8px;font-weight:600;font-size:.9rem;min-height:24px}
.ps .ps-sms{background:var(--surface-2);border-radius:16px 16px 16px 4px;padding:.6rem .8rem;max-width:92%;font-size:.95rem}
.ps .ps-bar{display:flex;align-items:center;gap:.4rem;background:var(--surface-2);border-radius:999px;padding:.35rem .7rem;font-family:var(--mono);font-size:.78rem;word-break:break-all;margin-bottom:.7rem}
.ps .ps-lock{flex:none}
.ps .ps-brand{font-size:1.3rem;font-weight:700;text-align:center;margin:.2rem 0 .5rem}
.ps .ps-field{border:1px solid var(--border);border-radius:8px;padding:.5rem .6rem;color:var(--muted);font-size:.85rem;margin:.35rem 0}
.ps .ps-fake{background:var(--accent);color:#fff;text-align:center;border-radius:8px;padding:.5rem;font-weight:600;margin-top:.5rem;opacity:.85}
.ps .ps-ctx{font-size:.85rem;color:var(--muted);font-style:italic;margin:0}
.ps .ps-status{font-family:var(--mono);font-size:.78rem;background:var(--text);color:var(--bg);border-radius:8px;padding:.35rem .6rem;word-break:break-all;animation:ps-in .2s}
.ps .ps-t{border-radius:4px;transition:background .3s,box-shadow .3s}
.ps .ps-t.on{background:color-mix(in srgb,var(--bad) 22%,transparent);box-shadow:0 0 0 2px color-mix(in srgb,var(--bad) 55%,transparent)}
.ps .ps-t.on.good{background:color-mix(in srgb,var(--good) 22%,transparent);box-shadow:0 0 0 2px color-mix(in srgb,var(--good) 55%,transparent)}
.ps .ps-n{display:inline-grid;place-items:center;width:1.15rem;height:1.15rem;border-radius:50%;background:var(--bad);color:#fff;font-size:.68rem;font-weight:700;font-style:normal;margin:0 .15rem;vertical-align:.1em}
.ps .good .ps-n,.ps .ps-n.good{background:var(--good)}
.ps .ps-n[hidden]{display:none}
.ps .ps-act{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}
.ps .ps-act .btn{min-height:56px;font-size:1.05rem;font-weight:700}
.ps .ps-act .legit{border:2px solid var(--good);color:var(--good)}
.ps .ps-act .phish{border:2px solid var(--bad);color:var(--bad)}
.ps .ps-fb{border-radius:var(--radius);padding:.75rem .9rem;border:2px solid var(--border);animation:ps-in .3s}
.ps .ps-fb.ok{border-color:var(--good);background:color-mix(in srgb,var(--good) 10%,var(--surface))}
.ps .ps-fb.no{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 10%,var(--surface))}
.ps .ps-fb ol{margin:.4rem 0 0;padding-left:1.2rem}.ps .ps-fb li{margin:.2rem 0;font-size:.9rem}
.ps .ps-big{font-size:2rem;font-weight:800;text-align:center;animation:ps-pulse .6s}
.ps .ps-float{position:absolute;left:50%;top:30%;transform:translateX(-50%);font-weight:800;font-size:1.3rem;pointer-events:none;animation:ps-float 1s ease forwards}
@keyframes ps-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes ps-pulse{0%{transform:scale(1)}40%{transform:scale(1.25)}100%{transform:scale(1)}}
@keyframes ps-float{0%{opacity:0;transform:translate(-50%,10px)}20%{opacity:1}100%{opacity:0;transform:translate(-50%,-40px)}}
`;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function punycodeHost(host) { try { return new URL('https://' + host).hostname; } catch (e) { return host; } }

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'ps stack';
  root.innerHTML = `<style>${CSS}</style><div data-k="view" class="stack"></div>`;
  el.appendChild(root);
  const view = root.querySelector('[data-k="view"]');
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let alive = true, deck = [], idx = 0, score = 0, streak = 0, bestStreak = 0, correct = 0, answered = false, finished = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); };

  function mark(str, item) {
    // Replace {{key|text}} with numbered tell spans.
    const keys = Object.keys(item.tells);
    return esc(str).replace(/\{\{(\w+)\|(.+?)\}\}/g, (_, k, t) => {
      const n = keys.indexOf(k) + 1;
      return `<span class="ps-t" data-t="${k}">${t}<i class="ps-n" data-n hidden>${n}</i></span>`;
    });
  }
  function para(s, item) { return mark(s, item).replace('PUNY', esc(punycodeHost('northwindbаnk.com'))); }

  function cardHTML(item) {
    let inner = '';
    if (item.kind === 'email') {
      inner = `<div class="ps-meta"><div><b>From:</b> ${esc(item.from)} &lt;${mark(item.addr, item)}&gt;</div><div><b>Subject:</b> ${esc(item.subject)}</div></div>
        <div class="ps-body">${item.body.map(p => `<p>${mark(p, item)}</p>`).join('')}
        ${item.link ? `<p><button class="ps-link" data-link>${esc(item.link.text)}</button>${item.link.tell ? `<span class="ps-t" data-t="${item.link.tell}" data-linktell><i class="ps-n" data-n hidden>${Object.keys(item.tells).indexOf(item.link.tell) + 1}</i></span>` : ''}</p><p class="muted small" style="margin:0">Tip: tap a link to preview where it really goes (nothing opens).</p>` : ''}</div>`;
    } else if (item.kind === 'sms') {
      inner = `<div class="ps-meta"><b>Text message from</b> ${esc(item.from)}</div><div class="ps-sms">${item.body.map(p => mark(p, item)).join('<br>')}</div>`;
    } else {
      const lockN = item.lockTell ? Object.keys(item.tells).indexOf(item.lockTell) + 1 : 0;
      inner = `<div class="ps-bar"><span class="ps-lock ${item.lockTell ? 'ps-t' : ''}" ${item.lockTell ? `data-t="${item.lockTell}"` : ''}><svg width="12" height="14" viewBox="0 0 12 14" aria-label="padlock"><rect x="1" y="6" width="10" height="7.5" rx="1.5" fill="currentColor"/><path d="M3 6V4a3 3 0 0 1 6 0v2" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>${lockN ? `<i class="ps-n" data-n hidden>${lockN}</i>` : ''}</span><span>${mark(item.url, item)}</span></div>
        <div class="ps-brand">${esc(item.brand)}</div>
        <div class="ps-body">${item.body.map(p => `<p>${mark(p, item)}</p>`).join('')}</div>
        <div class="ps-field">Email address</div><div class="ps-field">Password</div><div class="ps-fake">Sign in</div>`;
    }
    return `<div class="ps-card enter" data-k="card"><span class="ps-stamp legit" data-k="sl">LEGIT</span><span class="ps-stamp phish" data-k="sp">PHISH</span>${inner}</div>`;
  }

  function renderItem() {
    answered = false;
    const item = deck[idx];
    view.innerHTML = `
      <div class="ps-top"><div><div class="muted small">score</div><div class="ps-score" data-k="score">${score}</div></div>
        <div class="center"><div class="muted small">card</div><strong>${idx + 1} / ${deck.length}</strong></div>
        <div style="text-align:right"><div class="muted small">streak</div><div class="ps-streak" data-k="streak">${streak ? 'x' + streak : '-'}</div></div></div>
      <div class="ps-prog"><div style="width:${idx / deck.length * 100}%"></div></div>
      ${item.context ? `<p class="ps-ctx">${para(item.context, item)}</p>` : ''}
      <div class="ps-stage" data-k="stage">${cardHTML(item)}</div>
      <div data-k="status"></div>
      <div class="ps-act" data-k="act"><button class="btn legit" data-ans="legit">&larr; Legit</button><button class="btn phish" data-ans="phish">Phish &rarr;</button></div>
      <p class="muted small center" style="margin:0" data-k="swipehint">Swipe the card left for legit, right for phish.</p>
      <div data-k="fb"></div>`;
    // replace PUNY placeholder inside card text too
    view.querySelectorAll('.ps-t').forEach(s => { if (s.innerHTML.includes('PUNY')) s.innerHTML = s.innerHTML.replace('PUNY', esc(punycodeHost('northwindbаnk.com'))); });
    bindCard();
  }

  function answer(choice) {
    if (answered) return;
    answered = true;
    const item = deck[idx], ok = choice === item.verdict;
    const card = view.querySelector('[data-k="card"]');
    let gain = 0;
    if (ok) { correct++; streak++; bestStreak = Math.max(bestStreak, streak); gain = 100 + 25 * (streak - 1); score += gain; } else streak = 0;
    if (card) {
      card.style.transform = ''; card.dataset.lean = item.verdict;
      const st = view.querySelector(`[data-k="${item.verdict === 'legit' ? 'sl' : 'sp'}"]`); if (st) st.style.opacity = 1;
    }
    // highlight tells
    const isGood = item.verdict === 'legit';
    view.querySelectorAll('.ps-t').forEach(s => { s.classList.add('on'); if (isGood) s.classList.add('good'); });
    view.querySelectorAll('[data-n]').forEach(n => { n.hidden = false; if (isGood) n.classList.add('good'); });
    const sEl = view.querySelector('[data-k="score"]'); sEl.textContent = score;
    const stEl = view.querySelector('[data-k="streak"]'); stEl.textContent = streak ? 'x' + streak : '-';
    if (ok && !rm()) { stEl.classList.remove('pulse'); void stEl.offsetWidth; stEl.classList.add('pulse'); }
    const stage = view.querySelector('[data-k="stage"]');
    if (stage && !rm()) { const f = document.createElement('div'); f.className = 'ps-float'; f.style.color = ok ? 'var(--good)' : 'var(--bad)'; f.textContent = ok ? `+${gain}` : 'Missed'; stage.appendChild(f); later(() => f.remove(), 1000); }
    view.querySelector('[data-k="act"]').remove();
    view.querySelector('[data-k="swipehint"]').remove();
    const keys = Object.keys(item.tells);
    const head = ok ? (isGood ? 'Correct: this one is legit.' : 'Correct: phish caught!') : (isGood ? 'Actually legit.' : 'That was a phish.');
    const lead = isGood ? 'Good signs:' : 'The tells:';
    const fb = view.querySelector('[data-k="fb"]');
    fb.innerHTML = `<div class="ps-fb ${ok ? 'ok' : 'no'}"><strong>${head}</strong> <span class="muted">${lead}</span>
      <ol>${keys.map(k => `<li>${para(item.tells[k], item)}</li>`).join('')}</ol>
      <div class="row" style="margin-top:.6rem"><button class="btn primary" data-next>${idx + 1 < deck.length ? 'Next' : 'See my rank'}</button></div></div>`;
    const nb = fb.querySelector('[data-next]');
    if (nb) { try { nb.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  function renderEnd() {
    const r = RANKS.find(([min]) => correct >= min);
    view.innerHTML = `<div class="card stack center" style="text-align:center">
      <div class="muted">You spotted</div><div class="ps-big">${correct} / ${deck.length}</div>
      <h2 style="margin:0">${r[1]}</h2><p class="muted" style="margin:0">${r[2]}</p>
      <div class="row center"><span class="chip">score ${score}</span><span class="chip">best streak ${bestStreak}</span></div>
      <p style="margin:0;text-align:left" class="small"><strong>The three habits that beat almost every phish:</strong> read the real domain from the right; be suspicious of urgency, secrecy and surprise; and when in doubt, go to the app or type the address yourself instead of using the message.</p>
      <div class="row center"><button class="btn primary" data-again>Play again</button></div></div>`;
    if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }

  function start() { deck = shuffle(ITEMS); idx = 0; score = 0; streak = 0; bestStreak = 0; correct = 0; renderItem(); }

  // swipe handling
  let drag = null;
  function bindCard() {
    const card = view.querySelector('[data-k="card"]');
    if (!card) return;
    card.addEventListener('pointerdown', e => {
      if (answered || e.target.closest('[data-link]')) return;
      drag = { x0: e.clientX, y0: e.clientY, dx: 0, id: e.pointerId, card, moved: false };
    });
  }
  const onMove = e => {
    if (!drag || drag.id !== e.pointerId) return;
    drag.dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(drag.dx) > 10 && Math.abs(drag.dx) > Math.abs(dy)) { drag.moved = true; drag.card.classList.add('drag'); try { drag.card.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
    if (!drag.moved) return;
    const dx = drag.dx;
    drag.card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    const lean = dx < -40 ? 'legit' : dx > 40 ? 'phish' : '';
    if (lean) drag.card.dataset.lean = lean; else delete drag.card.dataset.lean;
    const sl = view.querySelector('[data-k="sl"]'), sp = view.querySelector('[data-k="sp"]');
    if (sl) sl.style.opacity = Math.max(0, Math.min(1, -dx / 90));
    if (sp) sp.style.opacity = Math.max(0, Math.min(1, dx / 90));
  };
  const onUp = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    d.card.classList.remove('drag');
    if (d.moved && Math.abs(d.dx) > 80) answer(d.dx < 0 ? 'legit' : 'phish');
    else if (d.moved) {
      d.card.style.transform = ''; delete d.card.dataset.lean;
      view.querySelectorAll('.ps-stamp').forEach(s => { s.style.opacity = 0; });
    }
  };
  const onClick = e => {
    const a = e.target.closest('[data-ans]');
    if (a) { answer(a.dataset.ans); return; }
    if (e.target.closest('[data-link]')) {
      const item = deck[idx];
      const st = view.querySelector('[data-k="status"]');
      st.innerHTML = `<div class="ps-status">Link goes to: ${esc(item.link.href)}</div>`;
      return;
    }
    if (e.target.closest('[data-next]')) { idx++; if (idx < deck.length) renderItem(); else renderEnd(); return; }
    if (e.target.closest('[data-again]')) start();
  };
  const onKey = e => {
    if (!root.isConnected || answered || !deck.length || idx >= deck.length) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') answer('legit');
    else if (e.key === 'ArrowRight') answer('phish');
  };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);

  start();

  return () => {
    alive = false;
    timers.forEach(clearTimeout); timers.clear();
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    root.remove();
  };
}
