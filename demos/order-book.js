// Order book: run a tiny stock exchange. Simulated traders post and hit orders; you trade against them.
export const meta = { id: 'order-book', title: 'Run a stock exchange' };

const TICK = 0.05; // prices are stored as whole ticks to avoid rounding errors
const px = t => (t * TICK).toFixed(2);

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- matching engine (price-time priority) ----------
export function makeExchange(opts = {}) {
  const rand = rng(opts.seed || 1);
  const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const X = {
    bids: new Map(), asks: new Map(), nextId: 1, time: 0,
    fv: opts.start || 2025, anchor: opts.anchor ?? null, revert: opts.revert ?? 0.03, vol: opts.vol ?? 0.6,
    last: opts.start || 2025, trades: [], you: { pos: 0, cash: 0, bought: 0, boughtCost: 0, traded: 0 }, onFill: null,
  };
  const book = side => (side === 'buy' ? X.bids : X.asks);
  X.bestBid = () => { let b = -Infinity; for (const [t, q] of X.bids) if (q.length && t > b) b = t; return b; };
  X.bestAsk = () => { let a = Infinity; for (const [t, q] of X.asks) if (q.length && t < a) a = t; return a; };
  X.mid = () => { const b = X.bestBid(), a = X.bestAsk(); return isFinite(b) && isFinite(a) ? (a + b) / 2 : isFinite(b) ? b : isFinite(a) ? a : X.last; };
  X.depth = (side, t) => (book(side).get(t) || []).reduce((s, o) => s + o.qty, 0);
  X.levels = (side, n) => {
    const ts = [...book(side).keys()].filter(t => book(side).get(t).length).sort((a, b) => (side === 'buy' ? b - a : a - b));
    return ts.slice(0, n);
  };
  X.yourOrders = () => { const out = []; for (const m of [X.bids, X.asks]) for (const q of m.values()) for (const o of q) if (o.owner === 'you') out.push(o); return out.sort((a, b) => a.id - b.id); };

  function fill(taker, maker, qty, t) {
    const tr = { t, qty, aggressor: taker.side, you: taker.owner === 'you' || maker.owner === 'you', time: X.time };
    X.trades.push(tr); if (X.trades.length > 60) X.trades.shift();
    X.last = t;
    for (const o of [taker, maker]) {
      if (o.owner !== 'you') continue;
      const sgn = o.side === 'buy' ? 1 : -1;
      X.you.pos += sgn * qty; X.you.cash -= sgn * qty * t * TICK; X.you.traded += qty;
      if (o.side === 'buy') { X.you.bought += qty; X.you.boughtCost += qty * t * TICK; }
      if (X.onFill) X.onFill({ side: o.side, qty, t, maker: o === maker });
    }
  }
  // Match an incoming order against the opposite side. limit = null for market orders.
  function match(o) {
    const opp = o.side === 'buy' ? X.asks : X.bids;
    let filled = 0, cost = 0;
    while (o.qty > 0) {
      const best = o.side === 'buy' ? X.bestAsk() : X.bestBid();
      if (!isFinite(best)) break;
      if (o.tick != null && (o.side === 'buy' ? best > o.tick : best < o.tick)) break;
      const q = opp.get(best);
      const m = q[0];
      const n = Math.min(o.qty, m.qty);
      fill(o, m, n, best);
      o.qty -= n; m.qty -= n; filled += n; cost += n * best;
      if (!m.qty) q.shift();
      if (!q.length) opp.delete(best);
    }
    return { filled, avgTick: filled ? cost / filled : null };
  }
  X.limit = (side, tick, qty, owner = 'bot') => {
    const o = { id: X.nextId++, side, tick, qty, owner, born: X.time };
    const r = match(o);
    if (o.qty > 0) { const m = book(side); if (!m.has(tick)) m.set(tick, []); m.get(tick).push(o); }
    return { ...r, resting: o.qty, id: o.id };
  };
  X.market = (side, qty, owner = 'bot') => match({ id: X.nextId++, side, tick: null, qty, owner });
  X.cancel = id => {
    for (const m of [X.bids, X.asks]) for (const [t, q] of m) {
      const i = q.findIndex(o => o.id === id);
      if (i >= 0) { q.splice(i, 1); if (!q.length) m.delete(t); return true; }
    }
    return false;
  };

  // One "moment" of simulated traders.
  X.step = () => {
    X.time++;
    X.fv += gauss() * X.vol + (X.anchor != null ? X.revert * (X.anchor - X.fv) : 0);
    const fv = X.fv, mid = X.mid();
    const events = 1 + Math.floor(rand() * 3);
    for (let e = 0; e < events; e++) {
      const r = rand();
      if (r < 0.58) {
        const lean = Math.max(-0.3, Math.min(0.3, (fv - mid) / 8));
        const side = rand() < 0.5 + lean ? 'buy' : 'sell';
        const k = Math.floor(-Math.log(1 - rand()) * 2.2);
        const tick = side === 'buy' ? Math.floor(fv) - k : Math.ceil(fv) + k;
        X.limit(side, tick, 10 * (1 + Math.floor(rand() * 8)));
      } else if (r < 0.82) {
        const pBuy = 0.5 + Math.max(-0.35, Math.min(0.35, (fv - mid) / 5));
        const big = rand() < 0.06;
        X.market(rand() < pBuy ? 'buy' : 'sell', big ? 100 + 10 * Math.floor(rand() * 15) : 10 * (1 + Math.floor(rand() * 6)));
      } else {
        const all = [];
        for (const m of [X.bids, X.asks]) for (const q of m.values()) for (const o of q) if (o.owner === 'bot') all.push(o);
        if (all.length) X.cancel(all[Math.floor(rand() * all.length)].id);
      }
    }
    // keep the book healthy: refill thin sides, drop stale far-away bot orders
    for (const side of ['buy', 'sell']) {
      let guard = 0;
      while (X.levels(side, 8).length < 6 && guard++ < 10) {
        const k = 1 + Math.floor(rand() * 7);
        const ref = side === 'buy' ? Math.min(Math.floor(fv), X.bestAsk() - 1) : Math.max(Math.ceil(fv), X.bestBid() + 1);
        X.limit(side, side === 'buy' ? ref - k + 1 : ref + k - 1, 10 * (1 + Math.floor(rand() * 8)));
      }
    }
    for (const m of [X.bids, X.asks]) for (const [t, q] of m) {
      if (Math.abs(t - fv) > 16) { const keep = q.filter(o => o.owner === 'you'); if (keep.length) m.set(t, keep); else m.delete(t); }
    }
  };
  // warm up so the book looks lived-in
  for (let i = 0; i < 60; i++) X.step();
  X.trades.length = 0; X.time = 0;
  return X;
}

// ---------- missions ----------
const MISSIONS = {
  bargain: { title: 'Bargain hunter', short: 'Buy 100 shares at an average price below 101.00', anchor: 2022, revert: 0.03, vol: 0.6 },
  maker: { title: 'Market maker', short: 'For 60 seconds, trade at least 300 shares and finish with profit of 0 or more', anchor: null, revert: 0.01, vol: 0.45 },
  free: { title: 'Free play', short: 'Trade however you like. Try a big market order and watch it eat through the book.', anchor: 2025, revert: 0.01, vol: 0.6 },
};

const CSS = `
.ob{font-variant-numeric:tabular-nums}
.ob .ob-goal{border:2px solid var(--accent);border-radius:var(--radius);padding:.6rem .8rem;background:var(--accent-soft)}
.ob .ob-goal.win{border-color:var(--good);background:color-mix(in srgb,var(--good) 14%,var(--surface));animation:ob-pop .5s}
.ob .ob-goal.lose{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 10%,var(--surface))}
.ob .ob-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:.35rem}
.ob .ob-stat{background:var(--surface-2);border-radius:10px;padding:.35rem .4rem;text-align:center}
.ob .ob-stat small{display:block;color:var(--muted);font-size:.7rem}
.ob .ob-stat b{font-size:1rem}
.ob .ob-stat.flash-good{animation:ob-good .6s}.ob .ob-stat.flash-bad{animation:ob-bad .6s}
.ob .ob-main{display:grid;grid-template-columns:1fr;gap:.75rem}
@media(min-width:620px){.ob .ob-main{grid-template-columns:1.1fr 1fr}}
.ob .ob-ladder{display:flex;flex-direction:column;gap:2px;font-family:var(--mono);font-size:.85rem}
.ob .ob-head{display:grid;grid-template-columns:3.2rem 4.2rem 1fr;gap:.4rem;font-size:.7rem;color:var(--muted);padding:0 .4rem}
.ob .ob-lvl{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:3.2rem 4.2rem 1fr;gap:.4rem;align-items:center;padding:.2rem .4rem;border-radius:6px;position:relative;min-height:28px}
.ob .ob-lvl:hover{background:var(--surface-2)}
.ob .ob-lvl:focus-visible{outline:2px solid var(--accent)}
.ob .ob-lvl .p{font-weight:600}
.ob .ob-lvl.ask .p{color:var(--bad)}.ob .ob-lvl.bid .p{color:var(--good)}
.ob .ob-lvl .bar{position:relative;height:18px}
.ob .ob-lvl .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;transition:width .25s}
.ob .ob-lvl.ask .bar i{background:color-mix(in srgb,var(--bad) 28%,transparent)}
.ob .ob-lvl.bid .bar i{background:color-mix(in srgb,var(--good) 28%,transparent)}
.ob .ob-lvl .bar span{position:relative;padding-left:.3rem;line-height:18px}
.ob .ob-lvl .me{font-size:.72rem;color:var(--accent);font-weight:700}
.ob .ob-lvl.sel{box-shadow:inset 0 0 0 2px var(--accent)}
.ob .ob-lvl.hit{animation:ob-hit .5s}
.ob .ob-spread{display:flex;justify-content:space-between;padding:.25rem .5rem;font-size:.75rem;color:var(--muted);border-top:1px dashed var(--border);border-bottom:1px dashed var(--border);margin:2px 0}
.ob .ob-seg{display:grid;grid-template-columns:1fr 1fr;gap:.35rem}
.ob .ob-seg3{display:grid;grid-template-columns:repeat(3,1fr);gap:.35rem}
.ob .btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.ob .btn.buy.on{background:color-mix(in srgb,var(--good) 16%,var(--surface));border-color:var(--good);color:var(--good)}
.ob .btn.sell.on{background:color-mix(in srgb,var(--bad) 14%,var(--surface));border-color:var(--bad);color:var(--bad)}
.ob .ob-price{display:grid;grid-template-columns:48px 1fr 48px;gap:.35rem;align-items:center}
.ob .ob-price output{text-align:center;font-family:var(--mono);font-size:1.15rem;font-weight:700}
.ob .ob-go{min-height:52px;font-weight:700;font-size:1rem}
.ob .ob-go.sell{background:var(--bad);border-color:var(--bad)}
.ob .ob-go.buy{background:var(--good);border-color:var(--good)}
.ob .ob-tape{font-family:var(--mono);font-size:.78rem;display:flex;flex-direction:column;gap:1px;max-height:9.5rem;overflow:hidden}
.ob .ob-tape div{display:flex;justify-content:space-between;padding:.05rem .35rem;border-radius:4px}
.ob .ob-tape .you{background:var(--accent-soft);color:var(--accent);font-weight:700}
.ob .ob-tape .new{animation:ob-in .35s}
.ob .ob-mine{display:flex;flex-direction:column;gap:.25rem}
.ob .ob-mine .row{justify-content:space-between;font-family:var(--mono);font-size:.82rem;background:var(--surface-2);border-radius:8px;padding:.15rem .2rem .15rem .55rem}
.ob .ob-toast{font-size:.85rem;min-height:1.4rem}
.ob .ob-timer{font-weight:700}
@keyframes ob-pop{0%{transform:scale(.95)}60%{transform:scale(1.03)}100%{transform:none}}
@keyframes ob-hit{0%{background:var(--accent-soft)}100%{background:transparent}}
@keyframes ob-good{0%{background:color-mix(in srgb,var(--good) 40%,var(--surface-2))}100%{background:var(--surface-2)}}
@keyframes ob-bad{0%{background:color-mix(in srgb,var(--bad) 40%,var(--surface-2))}100%{background:var(--surface-2)}}
@keyframes ob-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
`;

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'ob stack';
  root.innerHTML = `<style>${CSS}</style>
    <div class="ob-seg3" data-k="missions"></div>
    <div class="ob-goal" data-k="goal"></div>
    <div class="ob-stats">
      <div class="ob-stat" data-k="s-pos"><small>position</small><b>0</b></div>
      <div class="ob-stat" data-k="s-avg"><small>avg buy</small><b>-</b></div>
      <div class="ob-stat" data-k="s-pnl"><small>profit</small><b>0.00</b></div>
      <div class="ob-stat" data-k="s-spr"><small>spread</small><b>-</b></div>
    </div>
    <div class="ob-main">
      <div class="stack" style="gap:.4rem">
        <div class="ob-head"><span>you</span><span>price</span><span>shares waiting</span></div>
        <div class="ob-ladder" data-k="ladder"></div>
        <p class="muted small" style="margin:0">Red = sellers' asking prices. Green = buyers' bids. Tap a row to use its price.</p>
      </div>
      <div class="stack" style="gap:.5rem">
        <div class="ob-seg"><button class="btn buy" data-side="buy">Buy</button><button class="btn sell" data-side="sell">Sell</button></div>
        <div class="ob-seg"><button class="btn small" data-type="limit">Limit</button><button class="btn small" data-type="market">Market</button></div>
        <div class="ob-seg3"><button class="btn small" data-qty="10">10</button><button class="btn small" data-qty="50">50</button><button class="btn small" data-qty="100">100</button></div>
        <div class="ob-price" data-k="pricebox"><button class="btn" data-step="-1" aria-label="Lower price">-</button><output data-k="price">-</output><button class="btn" data-step="1" aria-label="Raise price">+</button></div>
        <button class="btn primary ob-go" data-k="go">Place</button>
        <div class="ob-toast" data-k="toast" aria-live="polite"></div>
        <div class="ob-mine" data-k="mine"></div>
        <div class="row" style="justify-content:space-between"><strong class="small">Trades</strong><button class="btn small ghost" data-k="pause">Pause market</button></div>
        <div class="ob-tape" data-k="tape"></div>
      </div>
    </div>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let alive = true, timer = 0, paused = false, finished = false;
  let mission = 'bargain', X = null, side = 'buy', type = 'limit', qty = 100, priceT = null, startT = 0, missionState = 'live', elapsed = 0;
  let lastPnl = 0, seenTrades = 0, toastT = 0;

  function startMission(id) {
    mission = id;
    const M = MISSIONS[id];
    X = makeExchange({ seed: (Math.random() * 1e9) | 0, start: M.anchor || 2025, anchor: M.anchor ?? 2025, revert: M.anchor == null ? 0 : M.revert, vol: M.vol });
    if (id === 'maker') { X.anchor = X.fv; X.revert = M.revert; }
    X.onFill = f => {
      const msg = `${f.maker ? 'Your resting order was hit:' : 'Filled:'} ${f.side === 'buy' ? 'bought' : 'sold'} ${f.qty} @ ${px(f.t)}`;
      toast(msg, f.side === 'buy' ? 'var(--good)' : 'var(--bad)');
    };
    priceT = null; missionState = 'live'; elapsed = 0; lastPnl = 0; seenTrades = 0;
    side = 'buy'; type = 'limit'; qty = 100;
    render();
  }
  function toast(msg, color) {
    const t = $('toast'); t.textContent = msg; t.style.color = color || 'var(--text)';
    clearTimeout(toastT); toastT = setTimeout(() => { if (alive) t.textContent = ''; }, 3500);
  }
  const pnl = () => X.you.cash + X.you.pos * X.mid() * TICK;

  function goalHTML() {
    const M = MISSIONS[mission], y = X.you;
    if (mission === 'bargain') {
      const avg = y.bought ? y.boughtCost / y.bought : 0;
      if (missionState === 'won') return `<strong>Bargain bagged!</strong> You bought ${y.bought} shares at an average of ${avg.toFixed(3)} in ${Math.round(elapsed)} s. Patient limit orders let the price come to you, while a market order pays whatever sellers ask.`;
      if (missionState === 'lost') return `<strong>Too pricey:</strong> your average buy was ${avg.toFixed(3)}. Market orders and high bids pay up. Restart and post a bid below 101.00 (say 100.95), then wait for a seller to hit it.`;
      return `<strong>${M.title}:</strong> ${M.short}. Bought so far: <strong>${y.bought}</strong>/100${y.bought ? ` at avg ${avg.toFixed(3)}` : ''}. <span class="muted">Hint: the market trades around 101.15. A limit bid below 101.00 waits in the book until a seller comes down to it.</span>`;
    }
    if (mission === 'maker') {
      const left = Math.max(0, 60 - elapsed);
      if (missionState === 'won') return `<strong>You were the market!</strong> Traded ${y.traded} shares and finished with profit ${pnl().toFixed(2)}. Market makers earn the spread: buy on the bid, sell on the ask, over and over, without holding too much stock.`;
      if (missionState === 'lost') return `<strong>Time.</strong> Traded ${y.traded} shares, profit ${pnl().toFixed(2)}. ${y.traded < 300 ? 'You need more trades: quote close to the best prices so other traders hit you.' : 'You lost money: probably the price moved while you held a big position. Keep your position small by quoting both sides.'} Try again.`;
      return `<strong>${M.title}:</strong> ${M.short}. <span class="ob-timer">${Math.ceil(left)} s</span> left, traded <strong>${y.traded}</strong>/300. <span class="muted">Hint: post a buy on the best bid and a sell on the best ask. Each buy-low, sell-high round trip earns the spread. If your position grows, lean the other way.</span>`;
    }
    return `<strong>${M.title}:</strong> ${M.short}`;
  }

  function render() {
    if (!alive || !X) return;
    root.querySelector('[data-k="missions"]').innerHTML = Object.entries(MISSIONS).map(([id, m]) => `<button class="btn small ${id === mission ? 'on' : ''}" data-mission="${id}">${m.title}</button>`).join('');
    const g = $('goal'); g.innerHTML = goalHTML() + (missionState !== 'live' ? ' <button class="btn small" data-mission="' + mission + '" style="margin-left:.3rem">Restart</button>' : '');
    g.className = 'ob-goal' + (missionState === 'won' ? ' win' : missionState === 'lost' ? ' lose' : '');
    const bb = X.bestBid(), ba = X.bestAsk();
    if (priceT == null) priceT = side === 'buy' ? (isFinite(bb) ? bb : 2020) : (isFinite(ba) ? ba : 2030);
    // stats
    const y = X.you, p = pnl();
    $('s-pos').querySelector('b').textContent = y.pos;
    $('s-avg').querySelector('b').textContent = y.bought ? (y.boughtCost / y.bought).toFixed(2) : '-';
    const pe = $('s-pnl'); pe.querySelector('b').textContent = (p >= 0 ? '+' : '') + p.toFixed(2);
    pe.querySelector('b').style.color = p > 0.004 ? 'var(--good)' : p < -0.004 ? 'var(--bad)' : '';
    if (!rm() && Math.abs(p - lastPnl) > 0.3) { pe.classList.remove('flash-good', 'flash-bad'); void pe.offsetWidth; pe.classList.add(p > lastPnl ? 'flash-good' : 'flash-bad'); lastPnl = p; }
    $('s-spr').querySelector('b').textContent = isFinite(bb) && isFinite(ba) ? (ba - bb) * TICK >= 0 ? ((ba - bb) * TICK).toFixed(2) : '-' : '-';
    // ladder
    const mine = X.yourOrders();
    const myAt = (s, t) => mine.filter(o => o.side === s && o.tick === t).reduce((a, o) => a + o.qty, 0);
    const nLv = root.clientWidth && root.clientWidth < 560 ? 5 : 7;
    const asks = X.levels('sell', nLv).reverse(), bids = X.levels('buy', nLv);
    const maxD = Math.max(50, ...asks.map(t => X.depth('sell', t)), ...bids.map(t => X.depth('buy', t)));
    const recent = new Set(X.trades.filter(tr => tr.time >= X.time - 1).map(tr => tr.t));
    const row = (s, t) => {
      const d = X.depth(s, t), me = myAt(s, t);
      return `<button class="ob-lvl ${s === 'sell' ? 'ask' : 'bid'} ${t === priceT && type === 'limit' ? 'sel' : ''} ${recent.has(t) && !rm() ? 'hit' : ''}" data-lvl="${t}"><span class="me">${me ? me + ' &#9664;' : ''}</span><span class="p">${px(t)}</span><span class="bar"><i style="width:${Math.min(100, d / maxD * 100)}%"></i><span>${d}</span></span></button>`;
    };
    $('ladder').innerHTML = asks.map(t => row('sell', t)).join('') +
      `<div class="ob-spread"><span>spread ${isFinite(bb) && isFinite(ba) ? ((ba - bb) * TICK).toFixed(2) : '-'}</span><span>last ${px(X.last)}</span></div>` +
      bids.map(t => row('buy', t)).join('');
    // ticket
    root.querySelectorAll('[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === side));
    root.querySelectorAll('[data-type]').forEach(b => b.classList.toggle('on', b.dataset.type === type));
    root.querySelectorAll('[data-qty]').forEach(b => b.classList.toggle('on', +b.dataset.qty === qty));
    $('pricebox').style.display = type === 'limit' ? '' : 'none';
    $('price').textContent = px(priceT);
    const go = $('go');
    go.className = `btn primary ob-go ${side}`;
    go.textContent = type === 'limit' ? `${side === 'buy' ? 'Buy' : 'Sell'} ${qty} @ ${px(priceT)}` : `${side === 'buy' ? 'Buy' : 'Sell'} ${qty} at market`;
    go.disabled = missionState !== 'live' && mission !== 'free';
    $('mine').innerHTML = mine.length ? `<strong class="small">Your waiting orders</strong>` + mine.map(o => `<div class="row"><span style="color:${o.side === 'buy' ? 'var(--good)' : 'var(--bad)'}">${o.side} ${o.qty} @ ${px(o.tick)}</span><button class="btn small ghost" data-cancel="${o.id}" aria-label="Cancel order">Cancel</button></div>`).join('') : '';
    // tape
    const tr = X.trades.slice(-8).reverse();
    const fresh = X.trades.length - seenTrades; seenTrades = X.trades.length;
    $('tape').innerHTML = tr.length ? tr.map((t, i) => `<div class="${t.you ? 'you' : ''} ${i < fresh && !rm() ? 'new' : ''}"><span style="color:${t.you ? '' : t.aggressor === 'buy' ? 'var(--good)' : 'var(--bad)'}">${t.aggressor === 'buy' ? 'buy' : 'sell'}${t.you ? ' (you)' : ''}</span><span>${t.qty}</span><span>${px(t.t)}</span></div>`).join('') : '<div class="muted">waiting for trades...</div>';
    $('pause').textContent = paused ? 'Resume market' : 'Pause market';
  }

  function checkMission() {
    if (missionState !== 'live') return;
    const y = X.you;
    if (mission === 'bargain' && y.bought >= 100) {
      const avg = y.boughtCost / y.bought;
      missionState = avg < 101 - 1e-9 ? 'won' : 'lost';
      if (missionState === 'won') win();
      for (const o of X.yourOrders()) X.cancel(o.id);
    }
    if (mission === 'maker' && elapsed >= 60) {
      missionState = y.traded >= 300 && pnl() >= -1e-9 ? 'won' : 'lost';
      for (const o of X.yourOrders()) X.cancel(o.id);
      if (missionState === 'won') win();
    }
  }
  function win() { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } }

  function tick() {
    timer = 0;
    if (!alive) return;
    if (!paused && !document.hidden && X) {
      X.step();
      if (missionState === 'live') elapsed += 0.4;
      checkMission();
      render();
    }
    timer = setTimeout(tick, 400);
  }

  function place() {
    if (missionState !== 'live' && mission !== 'free') return;
    const bb = X.bestBid(), ba = X.bestAsk();
    if (type === 'market') {
      const ref = side === 'buy' ? ba : bb;
      const r = X.market(side, qty, 'you');
      if (!r.filled) toast('Nobody to trade with right now.', 'var(--warn)');
      else {
        const avg = r.avgTick * TICK, slip = Math.abs(avg - ref * TICK);
        toast(`Market ${side}: ${r.filled} @ avg ${avg.toFixed(3)}${slip > 0.001 ? ` (slippage ${slip.toFixed(3)} past the best price)` : ''}`, side === 'buy' ? 'var(--good)' : 'var(--bad)');
      }
    } else {
      const r = X.limit(side, priceT, qty, 'you');
      if (r.resting && !r.filled) toast(`Order waiting in the book: ${side} ${qty} @ ${px(priceT)}`, 'var(--accent)');
      else if (r.resting) toast(`Partly filled ${r.filled}, ${r.resting} waiting @ ${px(priceT)}`, 'var(--accent)');
    }
    checkMission();
    render();
  }

  const onClick = e => {
    const t = e.target;
    const m = t.closest('[data-mission]'); if (m) { startMission(m.dataset.mission); return; }
    const s = t.closest('[data-side]'); if (s) { side = s.dataset.side; priceT = null; render(); return; }
    const ty = t.closest('[data-type]'); if (ty) { type = ty.dataset.type; render(); return; }
    const q = t.closest('[data-qty]'); if (q) { qty = +q.dataset.qty; render(); return; }
    const st = t.closest('[data-step]'); if (st) { priceT += +st.dataset.step; render(); return; }
    const lv = t.closest('[data-lvl]'); if (lv) { priceT = +lv.dataset.lvl; type = 'limit'; render(); return; }
    const c = t.closest('[data-cancel]'); if (c) { X.cancel(+c.dataset.cancel); toast('Order cancelled.', 'var(--muted)'); render(); return; }
    if (t.closest('[data-k="go"]')) { place(); return; }
    if (t.closest('[data-k="pause"]')) { paused = !paused; render(); }
  };
  root.addEventListener('click', onClick);

  startMission('bargain');
  timer = setTimeout(tick, 400);

  return () => {
    alive = false;
    clearTimeout(timer); clearTimeout(toastT);
    root.removeEventListener('click', onClick);
    if (X) X.onFill = null;
    root.remove();
  };
}
