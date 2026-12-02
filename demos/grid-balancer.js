// Grid balancer: run a state-sized power grid through one day. Demand rises and falls,
// solar and wind come and go, and you set coal, gas and nuclear output (each with its own
// ramp speed). A battery reacts automatically to frequency, like real fast-response storage.
// Keep frequency near 50 Hz (India's grid frequency) or protection relays black out the grid.
export const meta = { id: 'grid-balancer', title: 'Keep the lights on: balance a power grid' };

const STEP_H = 5 / 60;            // each tick is 5 minutes of grid time
const TICKS = 288;                // one day
const CAP = { solar: 30, wind: 8, nuclear: 4, coal: 24, gas: 8, batP: 8, batE: 32 };   // GW and GWh
const RAMP = { nuclear: 0.05, coal: 0.4, gas: 1.5 };                                  // GW per tick
const COST = { solar: 2.5, wind: 3, nuclear: 3.2, coal: 3.5, gas: 8 };                // rupees per kWh, rough
const CO2 = { coal: 1.0, gas: 0.4 };                                                   // tonnes per MWh
const KD = 80;   // battery droop: GW per Hz of deviation (full power at 0.1 Hz)
const DAMP = 6;  // combined load damping and generator governors, GW per Hz
const BAND = [49.9, 50.05];       // India's normal operating band
const TRIP_LO = 49.2, TRIP_HI = 50.8;
const DEMAND_PTS = [[0, 31], [2, 28.5], [4, 27], [6, 28.5], [8, 32], [10, 34.5], [12, 35], [14, 35], [16, 35], [17, 35.5], [18, 37.5], [19, 40.5], [20, 42], [21, 41.5], [22, 38], [23, 34], [24, 31]];
const COLORS = { nuclear: '#8e6cd1', coal: '#6b5b4f', gas: '#e08a2e', wind: '#3fa7c9', solar: '#f2c230', battery: '#3cb371' };

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function interp(h) {
  for (let i = 1; i < DEMAND_PTS.length; i++) {
    const [h1, v1] = DEMAND_PTS[i - 1], [h2, v2] = DEMAND_PTS[i];
    if (h <= h2) { const u = (h - h1) / (h2 - h1); return v1 + (v2 - v1) * (0.5 - 0.5 * Math.cos(Math.PI * u)); }
  }
  return DEMAND_PTS[0][1];
}
const sunShape = h => Math.max(0, Math.sin(Math.PI * (h - 6.2) / 12.6)) ** 1.3 * 0.82;

// Build the day's weather and demand up front so the forecast you see is honest.
export function makeDay(seed) {
  const r = rng(seed);
  const demand = [], solar = [], wind = [];
  let dn = 0, wn = 0.32, cloud = 1, cloudLeft = 0;
  const lullAt = 228 + Math.floor(r() * 18);            // a wind lull between 19:00 and 20:30
  for (let i = 0; i <= TICKS; i++) {
    const h = i * STEP_H;
    dn = dn * 0.9 + (r() - 0.5) * 0.35;
    demand.push(interp(h) + dn);
    if (cloudLeft <= 0 && r() < 0.025) { cloud = 0.55 + r() * 0.3; cloudLeft = 2 + Math.floor(r() * 5); }
    if (cloudLeft > 0) cloudLeft--; else cloud = Math.min(1, cloud + 0.1);
    solar.push(CAP.solar * sunShape(h) * cloud);
    const evening = h > 17 || h < 3 ? 0.1 : 0;
    wn += (0.3 + evening - wn) * 0.05 + (r() - 0.5) * 0.04;
    let w = Math.min(0.6, Math.max(0.05, wn));
    if (i >= lullAt && i < lullAt + 18) w *= 0.35;
    wind.push(CAP.wind * w);
  }
  return { demand, solar, wind, lullAt, tripAt: 222 + Math.floor(r() * 24) };
}

export function mount(el, ctx) {
  const uid = 'gb' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  let alive = true, timer = 0, doneCalled = false, speed = 1, running = false;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  let st;

  root.innerHTML = `
  <style>
    .${uid} canvas{display:block;width:100%;max-width:640px;margin:0 auto;touch-action:manipulation;border-radius:var(--radius)}
    .${uid} .gb-top{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:.4rem}
    .${uid} .gb-stat{background:var(--surface-2);border-radius:var(--radius);padding:.4rem .55rem}
    .${uid} .gb-stat b{display:block;font-size:1.05rem}
    .${uid} .gb-ctl{display:grid;gap:.55rem}
    .${uid} .gb-ctl label{display:flex;justify-content:space-between;gap:.5rem;font-size:.88rem}
    .${uid} .gb-ctl input[type=range]{width:100%}
    .${uid} .gb-sw{display:inline-block;width:.8em;height:.8em;border-radius:2px;margin-right:.35em;vertical-align:-.05em}
    .${uid} .gb-good{color:var(--good)} .${uid} .gb-bad{color:var(--bad)} .${uid} .gb-warn{color:var(--warn)}
    .${uid} .gb-msg{min-height:2.8em;margin:0}
    .${uid} .gb-legend{display:flex;flex-wrap:wrap;gap:.3rem .8rem;font-size:.78rem}
    .${uid} .gb-end{border:2px solid var(--accent)}
    .${uid} [hidden]{display:none !important}
  </style>
  <p class="muted" style="margin:0">You run the grid of a big Indian state for one day. Supply must match demand every moment. When it does not, the frequency drifts from 50 Hz. Coal is slow to ramp, gas is fast but costly, nuclear is steady. The battery reacts by itself, until it is full or empty. <b>Goal:</b> survive the evening peak after sunset with low emissions.</p>
  <div class="gb-top">
    <div class="gb-stat"><span class="muted">Time</span><b class="mono" data-r="clock">06:00</b></div>
    <div class="gb-stat"><span class="muted">Frequency</span><b class="mono" data-r="freq">50.00 Hz</b></div>
    <div class="gb-stat"><span class="muted">Battery</span><b class="mono" data-r="bat"></b></div>
    <div class="gb-stat"><span class="muted">CO₂ per kWh</span><b class="mono" data-r="int"></b></div>
  </div>
  <canvas data-r="gauge" width="640" height="54" aria-label="Frequency gauge"></canvas>
  <canvas data-r="chart" width="640" height="260" aria-label="Demand and generation through the day"></canvas>
  <div class="gb-legend">
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.nuclear}"/></svg>Nuclear</span>
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.coal}"/></svg>Coal</span>
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.gas}"/></svg>Gas</span>
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.wind}"/></svg>Wind</span>
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.solar}"/></svg>Solar</span>
    <span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.battery}"/></svg>Battery out</span>
    <span class="muted">Line: demand (dashed ahead = forecast)</span>
  </div>
  <p class="gb-msg" data-r="msg"></p>
  <div class="row">
    <button class="btn primary" data-r="go">Start the day</button>
    <button class="btn" data-r="speed">Speed: 1×</button>
    <button class="btn" data-r="restart">New day</button>
  </div>
  <div class="gb-ctl card">
    <label><span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.coal}"/></svg>Coal target (slow: ${(RAMP.coal * 12).toFixed(1)} GW per hour)</span><span class="mono" data-r="coalv"></span></label>
    <input class="slider" type="range" min="0" max="${CAP.coal}" step="0.5" data-r="coal">
    <label><span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.gas}"/></svg>Gas target (fast, pricey)</span><span class="mono" data-r="gasv"></span></label>
    <input class="slider" type="range" min="0" max="${CAP.gas}" step="0.5" data-r="gas">
    <label><span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.nuclear}"/></svg>Nuclear target (very slow)</span><span class="mono" data-r="nucv"></span></label>
    <input class="slider" type="range" min="0" max="${CAP.nuclear}" step="0.5" data-r="nuc">
    <label><span><svg class="gb-sw" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${COLORS.solar}"/></svg>Accept solar and wind (curtail the rest)</span><span class="mono" data-r="accv"></span></label>
    <input class="slider" type="range" min="0" max="100" step="5" data-r="acc">
  </div>
  <div class="gb-top">
    <div class="gb-stat"><span class="muted">Cost so far</span><b class="mono" data-r="cost"></b></div>
    <div class="gb-stat"><span class="muted">CO₂ so far</span><b class="mono" data-r="co2"></b></div>
    <div class="gb-stat"><span class="muted">Time in band</span><b class="mono" data-r="band"></b></div>
    <div class="gb-stat"><span class="muted">Clean power wasted</span><b class="mono" data-r="waste"></b></div>
  </div>
  <div class="card stack gb-end" data-r="end" hidden></div>
  `;
  el.appendChild(root);
  const $ = r => root.querySelector(`[data-r="${r}"]`);
  const chart = $('chart'), gauge = $('gauge');
  const cc = chart.getContext('2d'), gc = gauge.getContext('2d');
  const css = n => getComputedStyle(el).getPropertyValue(n).trim() || '#888';

  function reset(seed) {
    const day = makeDay(seed);
    // Start at 06:00 with the overnight fleet already running.
    st = {
      day, i: 72, f: 50, batE: 18, gen: { nuclear: 4, coal: 18, gas: 1.5 },
      target: { nuclear: 4, coal: 18, gas: 1.5 }, accept: 100, capCoal: CAP.coal,
      hist: [], cost: 0, co2: 0, served: 0, inBand: 0, ticks: 0, wasted: 0,
      over: false, tripped: false, warnTicks: 0, events: [], lowFor: 0, highFor: 0,
    };
    running = false;
    $('go').textContent = 'Start the day';
    $('end').hidden = true;
    syncSliders();
    say('Morning. Demand is climbing and the sun is rising. Solar will soon cover a lot, so think about turning coal down to leave room, and charge the battery for tonight.');
    draw();
  }

  function syncSliders() {
    $('coal').value = st.target.coal; $('gas').value = st.target.gas; $('nuc').value = st.target.nuclear; $('acc').value = st.accept;
    $('coalv').textContent = `${st.gen.coal.toFixed(1)} → ${st.target.coal.toFixed(1)} GW`;
    $('gasv').textContent = `${st.gen.gas.toFixed(1)} → ${st.target.gas.toFixed(1)} GW`;
    $('nucv').textContent = `${st.gen.nuclear.toFixed(1)} → ${st.target.nuclear.toFixed(1)} GW`;
    $('accv').textContent = st.accept + '%';
  }
  const say = m => { $('msg').textContent = m; };
  const hhmm = i => { const m = Math.round(i * 5) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  function tick() {
    if (st.over) return;
    const i = st.i, d = st.day, k0 = i % TICKS;
    for (const k of ['nuclear', 'coal', 'gas']) {
      const cap = k === 'coal' ? st.capCoal : CAP[k];
      const tgt = Math.min(cap, st.target[k]);
      const diff = tgt - st.gen[k];
      st.gen[k] += Math.max(-RAMP[k], Math.min(RAMP[k], diff));
      st.gen[k] = Math.min(cap, Math.max(0, st.gen[k]));
    }
    if (i === d.tripAt) {
      st.capCoal = CAP.coal - 0.66;
      st.gen.coal = Math.min(st.gen.coal, st.capCoal);
      st.gen.coal = Math.max(0, st.gen.coal - 0.66);
      st.events.push(`${hhmm(i)}: a 660 MW coal unit tripped offline.`);
      say('Alarm: a 660 MW coal unit has tripped. The battery and governors catch the drop; you need to make it up.');
    }
    if (i === d.lullAt) say('The wind is dropping away just as demand peaks. Watch the battery.');
    const acc = st.accept / 100;
    const solar = d.solar[k0] * acc, wind = d.wind[k0] * acc;
    st.wasted += (d.solar[k0] + d.wind[k0]) * (1 - acc) * STEP_H;
    const demand = d.demand[k0];
    const fixed = solar + wind + st.gen.nuclear + st.gen.coal + st.gen.gas;
    // frequency and battery droop response, solved in small sub-steps
    let bat = 0;
    for (let k = 0; k < 12; k++) {
      const canOut = st.batE > 0.05 ? CAP.batP : 0, canIn = st.batE < CAP.batE - 0.05 ? CAP.batP : 0;
      bat = Math.max(-canIn, Math.min(canOut, KD * (50 - st.f)));
      const net = fixed + bat - demand + DAMP * (50 - st.f);
      st.f += 0.012 * net;
    }
    st.batE -= bat > 0 ? bat * STEP_H : bat * 0.9 * STEP_H;
    st.batE = Math.min(CAP.batE, Math.max(0, st.batE));
    // accounting (GWh x rupees/kWh x 1e6 kWh/GWh / 1e7 = crore)
    const e = x => x * STEP_H;
    st.cost += (e(solar) * COST.solar + e(wind) * COST.wind + e(st.gen.nuclear) * COST.nuclear + e(st.gen.coal) * COST.coal + e(st.gen.gas) * COST.gas) * 0.1;
    st.co2 += e(st.gen.coal) * CO2.coal + e(st.gen.gas) * CO2.gas;     // thousand tonnes
    st.served += e(demand);
    st.ticks++;
    if (st.f >= BAND[0] && st.f <= BAND[1]) st.inBand++;
    st.hist.push({ solar, wind, nuclear: st.gen.nuclear, coal: st.gen.coal, gas: st.gen.gas, bat, demand, f: st.f });
    st.lowFor = st.f < TRIP_LO ? st.lowFor + 1 : 0;
    st.highFor = st.f > TRIP_HI ? st.highFor + 1 : 0;
    if (st.lowFor >= 2 || st.highFor >= 2) return finish(true, st.f < 50);
    if (st.f < 49.6) say('Frequency is falling fast: not enough supply. Under-frequency relays will start cutting off whole areas below 49.2 Hz. Ramp up gas now.');
    else if (st.f > 50.4) say('Frequency is climbing: too much supply. Generators will trip to protect themselves above 50.8 Hz. Cut coal or curtail solar.');
    else if (st.batE < 2 && bat >= 0 && hhmm(i) > '17:00') say('The battery is almost empty. From here, every gap shows up straight in the frequency.');
    else if (st.batE > CAP.batE - 1 && solar > 10) say('Battery full. Extra solar has nowhere to go, so turn coal down or curtail solar.');
    st.i++;
    if (st.i >= TICKS + 72) finish(false);
  }

  function finish(tripped, low) {
    st.over = true; st.tripped = tripped; running = false;
    $('go').textContent = 'Day over';
    const end = $('end');
    end.hidden = false;
    const intensity = st.served ? (st.co2 * 1000) / st.served : 0;  // kg per MWh = g per kWh
    if (tripped) {
      end.innerHTML = `<strong class="gb-bad">Blackout at ${hhmm(st.i)}</strong>
        <p style="margin:0">${low ? 'Supply fell too far below demand. Frequency dropped under 49.2 Hz and automatic relays disconnected huge areas to save the rest, then generators tripped too.' : 'Supply ran far above demand. Frequency shot over 50.8 Hz and generators tripped off to protect their turbines.'} Real grids avoid this with reserves, planning a day ahead, and fast-acting storage.</p>
        <p class="muted" style="margin:0">Tip: watch the dashed forecast line. Coal needs hours of notice, so start ramping it well before sunset.</p>`;
      say('The grid has gone dark. Press New day to try again.');
      return;
    }
    const medal = intensity < 475 ? ['Gold', 'gb-good'] : intensity < 575 ? ['Silver', 'gb-warn'] : ['Bronze', 'muted'];
    end.innerHTML = `<strong>You kept the lights on for 24 hours. <span class="${medal[1]}">${medal[0]}</span></strong>
      <p style="margin:0">Emissions: <b class="mono">${intensity.toFixed(0)} g CO₂/kWh</b> (gold under 475, silver under 575; India's grid averages roughly 700). Cost: <b class="mono">₹${st.cost.toFixed(0)} crore</b>. Frequency in the normal band ${(100 * st.inBand / st.ticks).toFixed(0)}% of the time.</p>
      <p class="muted" style="margin:0">${intensity < 475 ? 'You leaned on solar, the battery and gas instead of coal. That is the shape of a cleaner grid, and also why it can cost more today: gas is expensive, and more batteries would be the cheaper fix.' : 'To cut emissions further: let coal fall to almost nothing at midday, fill the battery with solar, and use gas, not coal, to chase the evening peak.'}</p>`;
    say('Day complete. Press New day for a fresh weather pattern.');
    if (!doneCalled) { doneCalled = true; ctx.done?.(); }
  }

  function drawGauge() {
    const c = gc, W = gauge.width, H = gauge.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = css('--surface-2'); c.fillRect(0, 0, W, H);
    const x = f => 20 + ((f - 49) / 2) * (W - 40);
    c.fillStyle = 'rgba(220,60,60,0.35)'; c.fillRect(x(49), 14, x(TRIP_LO) - x(49), 16); c.fillRect(x(TRIP_HI), 14, x(51) - x(TRIP_HI), 16);
    c.fillStyle = 'rgba(230,160,40,0.3)'; c.fillRect(x(TRIP_LO), 14, x(BAND[0]) - x(TRIP_LO), 16); c.fillRect(x(BAND[1]), 14, x(TRIP_HI) - x(BAND[1]), 16);
    c.fillStyle = 'rgba(60,180,110,0.5)'; c.fillRect(x(BAND[0]), 14, x(BAND[1]) - x(BAND[0]), 16);
    c.fillStyle = css('--muted'); c.font = '11px system-ui, sans-serif'; c.textAlign = 'center';
    for (const f of [49, 49.2, 49.5, 50, 50.5, 50.8, 51]) c.fillText(f.toFixed(1), x(f), 44);
    const f = Math.min(51, Math.max(49, st.f));
    c.fillStyle = css('--text');
    c.beginPath(); c.moveTo(x(f), 32); c.lineTo(x(f) - 6, 6); c.lineTo(x(f) + 6, 6); c.closePath(); c.fill();
    c.textAlign = 'left';
  }

  function drawChart() {
    const c = cc, W = chart.width, H = chart.height, L = 30, B = 22, T = 8;
    c.clearRect(0, 0, W, H);
    c.fillStyle = css('--surface-2'); c.fillRect(0, 0, W, H);
    const maxY = 48;
    const X = i => L + ((i - 72) / TICKS) * (W - L - 6);
    const Y = v => H - B - (v / maxY) * (H - B - T);
    c.strokeStyle = css('--border'); c.lineWidth = 1; c.fillStyle = css('--muted'); c.font = '10px system-ui, sans-serif';
    for (let g = 0; g <= maxY; g += 12) { c.beginPath(); c.moveTo(L, Y(g)); c.lineTo(W - 6, Y(g)); c.stroke(); c.fillText(g + ' GW', 0, Y(g) + 3); }
    for (let hh = 6; hh <= 30; hh += 3) { const xi = X(hh * 12); c.fillText(String(hh % 24).padStart(2, '0') + ':00', xi - 12, H - 6); }
    // sunset marker
    const ss = X(18.7 * 12); c.setLineDash([2, 3]); c.beginPath(); c.moveTo(ss, T); c.lineTo(ss, H - B); c.stroke(); c.setLineDash([]); c.fillText('sunset', ss + 3, T + 10);
    // stacked generation history
    const order = ['nuclear', 'coal', 'gas', 'wind', 'solar', 'battery'];
    const n = st.hist.length;
    if (n > 1) {
      const base = new Array(n).fill(0);
      for (const k of order) {
        const top = st.hist.map((h, j) => base[j] + (k === 'battery' ? Math.max(0, h.bat) : h[k]));
        c.fillStyle = COLORS[k]; c.globalAlpha = 0.85; c.beginPath();
        for (let j = 0; j < n; j++) { const xx = X(72 + j); j ? c.lineTo(xx, Y(top[j])) : c.moveTo(xx, Y(top[j])); }
        for (let j = n - 1; j >= 0; j--) c.lineTo(X(72 + j), Y(base[j]));
        c.closePath(); c.fill(); c.globalAlpha = 1;
        for (let j = 0; j < n; j++) base[j] = top[j];
      }
    }
    // demand: solid for the past, dashed forecast ahead
    c.strokeStyle = css('--text'); c.lineWidth = 2;
    c.beginPath();
    for (let j = 72; j <= Math.min(st.i, TICKS + 71); j++) { const v = st.day.demand[j % TICKS]; j > 72 ? c.lineTo(X(j), Y(v)) : c.moveTo(X(j), Y(v)); }
    c.stroke();
    c.setLineDash([5, 4]); c.lineWidth = 1.5; c.beginPath();
    for (let j = st.i; j <= TICKS + 71; j++) { const v = st.day.demand[j % TICKS]; j > st.i ? c.lineTo(X(j), Y(v)) : c.moveTo(X(j), Y(v)); }
    c.stroke();
    // solar forecast ahead (faint)
    c.strokeStyle = COLORS.solar; c.beginPath();
    for (let j = st.i; j <= TICKS + 71; j++) { const v = st.day.solar[j % TICKS]; j > st.i ? c.lineTo(X(j), Y(v)) : c.moveTo(X(j), Y(v)); }
    c.stroke(); c.setLineDash([]);
    // now cursor
    c.strokeStyle = css('--accent'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(X(st.i), T); c.lineTo(X(st.i), H - B); c.stroke();
  }

  function draw() {
    const intensity = st.served ? (st.co2 * 1000) / st.served : 0;
    $('clock').textContent = hhmm(st.i);
    $('freq').textContent = st.f.toFixed(2) + ' Hz';
    $('freq').className = 'mono ' + (st.f >= BAND[0] && st.f <= BAND[1] ? 'gb-good' : st.f > 49.5 && st.f < 50.5 ? 'gb-warn' : 'gb-bad');
    $('bat').textContent = Math.round((100 * st.batE) / CAP.batE) + '%';
    $('bat').className = 'mono ' + (st.batE < 3 ? 'gb-bad' : st.batE < 8 ? 'gb-warn' : '');
    $('int').textContent = st.served ? intensity.toFixed(0) + ' g' : '–';
    $('cost').textContent = '₹' + st.cost.toFixed(0) + ' cr';
    $('co2').textContent = st.co2.toFixed(0) + ' kt';
    $('band').textContent = st.ticks ? Math.round((100 * st.inBand) / st.ticks) + '%' : '–';
    $('waste').textContent = st.wasted.toFixed(0) + ' GWh';
    syncSliders();
    drawGauge();
    drawChart();
  }

  function loop() {
    if (!alive || !running) return;
    tick(); draw();
    if (running && !st.over) timer = setTimeout(loop, speed === 1 ? 260 : 90);
  }

  on($('go'), 'click', () => {
    if (st.over) return;
    running = !running;
    $('go').textContent = running ? 'Pause' : 'Resume';
    if (running) loop(); else clearTimeout(timer);
  });
  on($('speed'), 'click', () => { speed = speed === 1 ? 3 : 1; $('speed').textContent = 'Speed: ' + speed + '×'; });
  on($('restart'), 'click', () => { clearTimeout(timer); reset((Math.random() * 1e9) | 0); });
  on($('coal'), 'input', e => { st.target.coal = +e.target.value; syncSliders(); });
  on($('gas'), 'input', e => { st.target.gas = +e.target.value; syncSliders(); });
  on($('nuc'), 'input', e => { st.target.nuclear = +e.target.value; syncSliders(); });
  on($('acc'), 'input', e => { st.accept = +e.target.value; syncSliders(); });

  reset(20210215);

  return () => {
    alive = false; running = false;
    clearTimeout(timer);
    listeners.forEach(([n, ev, fn]) => n.removeEventListener(ev, fn));
    root.remove();
  };
}
